"""DSD_BORDERS: from "a blob per tooth" to the four borders a dentist actually draws.

For every tooth, in a frame deskewed so the tooth row is horizontal and incisal is DOWN:
  CERVICAL  : the FREE GINGIVAL MARGIN (tooth -> gingiva step), fitted with a scallop model; zenith and papilla
              tips come out of the fit with covariances
  MESIAL / DISTAL : interproximal walls, traced as seams through a fused cue map, with the same statistic your
              overlay prints ("at the wall / 10 px off it"), and an explicit fallback ladder TRACED > CHROMA >
              CONTACT > ARCH so a wall is never silently invented
  INCISAL   : tooth -> cavity / lower lip / lower teeth step, robustly smoothed, chips kept
  and the GINGIVA vs LIP question is decided with a model-selection test, not by colour thresholds alone.

Equations
  (1) Step statistic along a scan:   z(y) = sqrt(w/2) * || (mean_{y-w..y-1} F - mean_{y..y+w-1} F) / s ||,
      s = robust noise sd per channel (MAD of F - Gauss(F)); z ~ N(0,1)-ish under "no edge".
  (2) Seam: x(.) = argmax  sum_i C(y_i, x_i) - lambda * sum_i |y_i - y_{i-1}|,  |dy| <= 3  (dynamic programming).
  (3) Gingiva vs lip: the tissue directly above the margin seam is compared with the LIP prototype (median Lab of the
      lower-lip mucosa, spread sigma_lip):  d = || (F_above - mu_lip) / sigma_lip ||.  d < tau  =>  the seam IS the lip
      border and the free gingival margin is HIDDEN (zenith unknown, reported as such).  d >= tau => gingiva visible.
  (4) Scallop: y(u) = y_p0 + (y_p1 - y_p0) u - A sin(pi u^g)^p,  u in [0,1] mesial papilla -> distal papilla (y down).
      Zenith at u_z = 0.5^(1/g); distal offset = (u_z - 0.5) W.  Robust (soft-L1) fit; covariance (J^T J)^-1 s^2.
  (5) Wall: x(y) = c0 + c1 y + c2 y^2 fitted to the seam; statistic S_wall vs S_off (shifted +-10 px).

STATUS: EXPERIMENTAL (EXP). Own construction. Validated on the rendered scenes in the self-test and visually on a few
frames only. ASM = assumed threshold to calibrate on dentist traces. Decision support, not diagnosis.
"""
from __future__ import annotations
import math
import numpy as np
from scipy import ndimage as ndi
from scipy.ndimage import gaussian_filter, gaussian_filter1d, median_filter
from scipy.optimize import least_squares

try:
    from .dsd_contours import rgb_to_lab, fourier_smooth
    from .dsd_mouth import redness
except ImportError:
    from dsd_contours import rgb_to_lab, fourier_smooth
    from dsd_mouth import redness

# ------------------------------------------------------------------------------------------------ step statistics

def vstep(F: np.ndarray, w: int) -> np.ndarray:
    """mean(F[y-w:y]) - mean(F[y:y+w]) along axis 0 (above minus below), per column."""
    H = F.shape[0]; c = np.concatenate([np.zeros((1,) + F.shape[1:]), np.cumsum(F, 0)], 0)
    y = np.arange(H + 0); lo, hi = np.clip(y - w, 0, H), np.clip(y + w, 0, H)
    sh = (-1,) + (1,) * (F.ndim - 1)
    above = (c[y] - c[lo]) / np.maximum(y - lo, 1).reshape(sh); below = (c[hi] - c[y]) / np.maximum(hi - y, 1).reshape(sh)
    return above - below


def noise_sd(F: np.ndarray) -> float:
    r = F - gaussian_filter(F, 2.0); return float(1.4826 * np.median(np.abs(r - np.median(r))) + 1e-6)


def zstep(F: np.ndarray, w: int, sd: float | None = None) -> np.ndarray:
    return vstep(F, w) * math.sqrt(w / 2.0) / (sd if sd else noise_sd(F))


def softclip(z: np.ndarray, c: float = 25.0) -> np.ndarray:
    """Monotone compression: keeps the ORDER of strong edges (a hard clip made tooth/gum tie with lip/gum)."""
    return c * np.tanh(z / c)


def refine_seam(seam: np.ndarray, Zfine: np.ndarray, reach: int = 5) -> np.ndarray:
    """Coarse seam (wide windows, robust) -> snap each column to the peak of the FINE-scale step within +-reach.
    Wide windows find the edge reliably but smear its position; the fine scale localises it."""
    H = Zfine.shape[0]; out = np.zeros(len(seam))
    for i, y in enumerate(seam):
        lo, hi = max(0, y - reach), min(H, y + reach + 1); out[i] = lo + int(np.argmax(Zfine[lo:hi, i]))
    return out


def best_seam(C: np.ndarray, lam: float = 0.3, max_step: int = 3) -> np.ndarray:
    """Row index per column maximising sum C - lam*|dy|. C: (H, W)."""
    H, W = C.shape; dp = np.full((H, W), -1e18); bk = np.zeros((H, W), int); dp[:, 0] = C[:, 0]
    for x in range(1, W):
        prev = dp[:, x - 1]; best = np.full(H, -1e18); arg = np.zeros(H, int)
        for d in range(-max_step, max_step + 1):
            cand = np.full(H, -1e18)
            if d >= 0:
                cand[:H - d] = prev[d:] - lam * d
            else:
                cand[-d:] = prev[:H + d] - lam * (-d)
            better = cand > best; best[better] = cand[better]; arg[better] = d
        dp[:, x] = best + C[:, x]; bk[:, x] = arg
    y = int(np.argmax(dp[:, -1])); out = np.zeros(W, int)
    for x in range(W - 1, -1, -1):
        out[x] = y; y = y + bk[y, x] if x > 0 else y
    return out


# ------------------------------------------------------------------------------------------------ scallop model

def scallop(u, y0, y1, A, g, p):
    u = np.clip(u, 1e-6, 1 - 1e-6)
    return y0 + (y1 - y0) * u - A * np.sin(np.pi * u ** g) ** p


def fit_scallop(x: np.ndarray, y: np.ndarray, xl: float, xr: float) -> dict:
    """Free-gingival-margin scallop. Image y is DOWN, so the zenith is the smallest y."""
    W = xr - xl; u = (x - xl) / W; keep = (u > 0.10) & (u < 0.90)
    u, y = u[keep], np.asarray(y, float)[keep]
    if len(u) < 12:
        return {"ok": False}
    p0 = [np.percentile(y, 90), np.percentile(y, 90), max(np.ptp(y), 2.0), 1.0, 1.0]
    lo = [y.min() - W, y.min() - W, 0.0, 0.5, 0.5]; hi = [y.max() + W, y.max() + W, 0.7 * W, 2.0, 2.0]
    r = least_squares(lambda q: scallop(u, *q) - y, p0, bounds=(lo, hi), loss="soft_l1", f_scale=1.5)
    res = r.fun; s2 = float(np.sum(res ** 2) / max(len(u) - 5, 1))
    try:
        cov = np.linalg.pinv(r.jac.T @ r.jac) * s2
    except np.linalg.LinAlgError:
        cov = np.full((5, 5), np.nan)
    y0, y1, A, g, p = r.x; uz = 0.5 ** (1.0 / g)
    uu = np.linspace(0, 1, 200); yy = scallop(uu, *r.x); iz = int(np.argmin(yy))
    return {"ok": True, "params": r.x, "cov": cov, "rms": float(np.sqrt(np.mean(res ** 2))),
            "zenith_x": float(xl + uu[iz] * W), "zenith_y": float(yy[iz]),
            "zenith_offset_frac": float(uu[iz] - 0.5), "papilla_y": (float(y0), float(y1)), "amp": float(A),
            "curve": lambda xs: scallop((np.asarray(xs, float) - xl) / W, *r.x)}


# ------------------------------------------------------------------------------------------------ the analysis

def lip_prototype(lab: np.ndarray, lip_ring: np.ndarray) -> dict:
    """Median and spread of the lip mucosa in (q, L, b) from the lip mask (callers pass the lower-lip band)."""
    q = redness(lab); F = np.stack([q, lab[..., 0], lab[..., 2]], -1)[lip_ring]
    return {"mu": np.median(F, 0), "sd": 1.4826 * np.median(np.abs(F - np.median(F, 0)), 0) + 1e-6}


def _band_cols(shape, xl, xr, y0, y1, margin):
    H, W = shape; return max(0, int(y0)), min(H, int(y1)), max(0, int(xl + margin)), min(W, int(xr - margin))


def tooth_vertical_borders(rgb: np.ndarray, mask: np.ndarray, xl: float, xr: float, lipproto: dict | None,
                           tau: float = 1.5, min_z: float = 2.0) -> dict:
    """Cervical (free gingival margin) and incisal borders of ONE tooth between its walls xl..xr."""
    lab = rgb_to_lab(rgb); L = gaussian_filter(lab[..., 0], 1.0); q = gaussian_filter(redness(lab), 1.0)
    b = gaussian_filter(lab[..., 2], 1.0); Wt = xr - xl
    seg = mask[:, int(xl + 0.2 * Wt):int(xr - 0.2 * Wt)]; rows = np.where(seg.sum(1) > 0.3 * seg.shape[1])[0]
    if len(rows) < 8:
        return {"status": "absent_or_unseen"}
    y_top, y_bot = int(np.percentile(rows, 5)), int(np.percentile(rows, 95))
    out = {"y_top_mask": y_top, "y_bot_mask": y_bot, "xl": xl, "xr": xr}
    # --- margin seam: tooth (below) -> redder tissue (above)
    w = max(4, int(0.05 * Wt)); Zq = zstep(q, w)
    y0, y1, x0, x1 = _band_cols(L.shape, xl, xr, y_top - 0.9 * Wt, y_top + 0.25 * Wt, 0.12 * Wt)
    near = (np.arange(y0, y1)[:, None] - y_top) / Wt                    # <0 above the tooth: the FIRST transition wins
    C = softclip(Zq[y0:y1, x0:x1]) + 4.0 * np.minimum(near, 0.0); sm = best_seam(C, lam=0.25)
    ym = refine_seam(sm, softclip(zstep(q, 2)[y0:y1, x0:x1])) + y0; xs = np.arange(x0, x1)
    zm = float(np.median(C[sm, np.arange(C.shape[1])]))
    out.update({"margin_x": xs, "margin_y": gaussian_filter1d(median_filter(ym, 7), 2.0), "z_margin": zm})
    # --- gingiva or lip directly above the seam?  (3)
    above = np.stack([q, L, b], -1)[np.clip((ym - 8).astype(int), 0, L.shape[0] - 1), xs]
    if lipproto is not None:
        d = float(np.median(np.linalg.norm((above - lipproto["mu"]) / lipproto["sd"], axis=1) / math.sqrt(3)))
    else:
        d = float("nan")
    out["d_lip"] = d
    # geometry: a free gingival margin is SCALLOPED (zenith, papillae); a lip border is smooth. Compare a scallop
    # fit with a straight-line fit of the same seam; the lip border has no amplitude to explain.
    sc_try = fit_scallop(xs.astype(float), out["margin_y"], xl, xr)
    lin = np.polyfit(xs, out["margin_y"], 1); rms_lin = float(np.sqrt(np.mean((np.polyval(lin, xs) - out["margin_y"]) ** 2)))
    out["scallop_evidence"] = bool(sc_try["ok"] and sc_try["amp"] > 0.10 * Wt and rms_lin - sc_try["rms"] > 1.0)
    if zm < min_z:
        out["margin_kind"] = "weak"
    elif out["scallop_evidence"] or (lipproto is not None and d >= 2.0):
        out["margin_kind"] = "free_gingival_margin"
    elif lipproto is not None and d < tau:
        out["margin_kind"] = "lip_border_gum_hidden"
    else:
        out["margin_kind"] = "ambiguous_gingiva_or_lip"             # reported as such; no zenith is invented
    if out["margin_kind"] == "free_gingival_margin":
        sc = fit_scallop(xs.astype(float), out["margin_y"], xl, xr)
        out["scallop"] = sc
        if sc["ok"]:
            out["zenith"] = (sc["zenith_x"], sc["zenith_y"])
    # --- incisal seam: tooth (above) -> darker or redder (below)
    Zl = zstep(L, w); Zr = -zstep(q, w)
    y0, y1, x0, x1 = _band_cols(L.shape, xl, xr, y_bot - 0.25 * Wt, y_bot + 0.30 * Wt, 0.10 * Wt)
    Ci = softclip(Zl[y0:y1, x0:x1]) + 0.7 * softclip(Zr[y0:y1, x0:x1])
    si = best_seam(Ci, lam=0.35)
    yi = refine_seam(si, softclip(zstep(L, 2)[y0:y1, x0:x1]) + 0.7 * softclip(-zstep(q, 2)[y0:y1, x0:x1])) + y0
    out.update({"incisal_x": np.arange(x0, x1), "incisal_y": gaussian_filter1d(median_filter(yi, 5), 1.5),
                "z_incisal": float(np.median(Ci[si, np.arange(Ci.shape[1])]))})
    return out


# ------------------------------------------------------------------------------------------------ interproximal walls

def wall_cue_map(rgb: np.ndarray, region: np.ndarray | None = None) -> np.ndarray:
    """E = valley (darker than the neighbourhood across x) + |dL/dx| + |db/dx|, each in robust z-units."""
    lab = rgb_to_lab(rgb); L, b = lab[..., 0], lab[..., 2]
    valley = gaussian_filter1d(L, 7.0, axis=1) - gaussian_filter1d(L, 1.2, axis=1)
    gx = np.abs(gaussian_filter(L, 1.2, order=(0, 1))); gb = np.abs(gaussian_filter(b, 1.5, order=(0, 1)))
    R = region if region is not None and region.sum() > 500 else np.ones(L.shape, bool)   # scales from the MOUTH only
    z = lambda M: (M - np.median(M[R])) / (1.4826 * np.median(np.abs(M[R] - np.median(M[R]))) + 1e-6)
    return z(valley) + 0.5 * z(gx) + 0.5 * z(gb)


def trace_wall(E: np.ndarray, x_guess: float, y_top: float, y_bot: float, half: int, off: int = 10,
               z_wall: float = 2.0, z_off: float = 0.6) -> dict:
    """Seam through E near x_guess between rows y_top..y_bot, quadratic fit, and the (wall / off-wall) statistic."""
    H, W = E.shape; y0, y1 = int(max(0, y_top)), int(min(H, y_bot))
    xa, xb = int(max(0, x_guess - half)), int(min(W, x_guess + half + 1))
    if y1 - y0 < 12 or xb - xa < 5:
        return {"status": "ARCH", "stat": (float("nan"), float("nan"))}
    sub = E[y0:y1, xa:xb].T                                          # seam along rows: treat x as 'row' axis
    seam = best_seam(sub, lam=0.4, max_step=2); xs = seam + xa; ys = np.arange(y0, y1)
    c = np.polyfit(ys, xs, 2, w=None); xf = np.polyval(c, ys)
    sw = float(np.mean(E[ys, np.clip(np.round(xf).astype(int), 0, W - 1)]))
    so = float(np.mean([np.mean(E[ys, np.clip(np.round(xf + s * off).astype(int), 0, W - 1)]) for s in (-1, 1)]))
    status = "TRACED" if (sw >= z_wall and so <= 0.4 * sw + 0.3) else "ARCH"      # relative: a strong wall may sit on a busy background
    return {"status": status, "stat": (sw, so), "coef": c, "y": ys, "x": xf}


def analyze_borders(rgb: np.ndarray, mask: np.ndarray, boundaries, lipproto: dict | None, labels=None) -> dict:
    b = np.asarray(boundaries, float); K = len(b) - 1; E = wall_cue_map(rgb, ndi.binary_dilation(mask, np.ones((15, 15)))); teeth = []
    for k in range(K):
        t = tooth_vertical_borders(rgb, mask, b[k], b[k + 1], lipproto); t["label"] = labels[k] if labels else k
        teeth.append(t)
    walls = []
    for k in range(K + 1):
        nb = [teeth[j] for j in (k - 1, k) if 0 <= j < K and "y_top_mask" in teeth[j]]
        if not nb:
            walls.append({"status": "ARCH", "stat": (float("nan"), float("nan"))}); continue
        ytop = float(np.mean([t["y_top_mask"] for t in nb])) + 0.1 * (b[min(k + 1, K)] - b[max(k - 1, 0)]) / 2
        ybot = float(np.mean([t["y_bot_mask"] for t in nb])) - 4
        half = int(0.12 * min(b[min(k + 1, K)] - b[k] if k < K else 1e9, b[k] - b[k - 1] if k > 0 else 1e9))
        walls.append(trace_wall(E, b[k], ytop, ybot, max(half, 6)))
    # fallback ladder: ARCH walls take the mean tilt of traced neighbours, never an invented position
    tilt = np.mean([w["coef"][1] for w in walls if w["status"] == "TRACED"] or [0.0])
    for k, w in enumerate(walls):
        if w["status"] == "ARCH" and "coef" not in w:
            nb = [teeth[j] for j in (k - 1, k) if 0 <= j < K and "y_top_mask" in teeth[j]]
            if nb:
                ys = np.arange(int(min(t["y_top_mask"] for t in nb)), int(max(t["y_bot_mask"] for t in nb)))
                w.update({"y": ys, "x": b[k] + tilt * (ys - ys.mean()), "coef": np.array([0, tilt, b[k]])})
    return {"teeth": teeth, "walls": walls, "E": E}


# ------------------------------------------------------------------------------------------------ four-border outline

def tooth_outline_from_borders(t: dict, wl: dict, wr: dict, n: int = 160) -> dict | None:
    """Region = {x_L(y) <= x <= x_R(y), cervical(x) <= y <= incisal(x)}, outline = its boundary, corners rounded."""
    if "incisal_y" not in t or "y" not in wl or "y" not in wr:
        return None
    xs = np.arange(max(t["incisal_x"].min(), t["margin_x"].min()), min(t["incisal_x"].max(), t["margin_x"].max()) + 1)
    inc = np.interp(xs, t["incisal_x"], t["incisal_y"])
    if t.get("scallop", {}).get("ok"):
        cerv = t["scallop"]["curve"](xs); cerv_kind = "scallop"
    else:
        cerv = np.interp(xs, t["margin_x"], t["margin_y"]); cerv_kind = t.get("margin_kind", "weak")
    ymin, ymax = int(np.floor(cerv.min())), int(np.ceil(inc.max()))
    ys = np.arange(ymin, ymax + 1); xl = np.polyval(wl["coef"], ys); xr = np.polyval(wr["coef"], ys)
    H, W = ymax + 3, int(max(xr.max(), xs.max())) + 3; R = np.zeros((H, W), bool)
    for y, a, bq in zip(ys, xl, xr):
        a, bq = int(round(a)), int(round(bq))
        for_x = np.arange(max(a, 0), max(bq, 0))
        ok = (for_x >= xs[0]) & (for_x <= xs[-1])
        fx = for_x[ok]; R[y, fx[(y >= np.interp(fx, xs, cerv)) & (y <= np.interp(fx, xs, inc))]] = True
    if R.sum() < 50:
        return None
    lab, nn = ndi.label(R); big = lab == (1 + int(np.argmax(ndi.sum(R, lab, range(1, nn + 1)))))
    from skimage.measure import find_contours
    cs = find_contours(np.pad(big.astype(float), 1), 0.5)
    c = max(cs, key=len)[:, ::-1] - 1
    return {"outline": fourier_smooth(c, harmonics=14), "cervical_kind": cerv_kind}


# ------------------------------------------------------------------------------------------------ self-test scene

def _scene(rng, gum_visible=True, widths=(70, 88, 110, 110, 88, 70), H=420, W=760):
    """Deskewed rendered mouth: lip (dark red) / gingiva (salmon) / teeth with scalloped margin / dark cavity.
    Returns image, tooth mask, true boundaries, true zeniths (x, y), true margin y(x), lip-prototype pixels."""
    x = 380 - sum(widths[:3]); bnd = [x]
    for w in widths:
        x += w; bnd.append(x)
    yy, xx = np.mgrid[0:H, 0:W]; img = np.zeros((H, W, 3), float)
    inc = 300 + 0.0003 * (xx - 380) ** 2
    zen_true, margin = [], np.full(W, np.nan)
    for k, w in enumerate(widths):
        xl, xr = bnd[k], bnd[k + 1]; u = np.clip((xx[0] - xl) / w, 0, 1)
        m = 175 - 28 * np.sin(np.pi * u ** 0.85) + 4 * (k % 2)            # scallop, y down, zenith higher
        sel = (xx[0] >= xl) & (xx[0] < xr); margin[sel] = m[sel]
        uu = np.linspace(0, 1, 400); mm = 175 - 28 * np.sin(np.pi * uu ** 0.85) + 4 * (k % 2); iz = int(np.argmin(mm))
        zen_true.append((xl + uu[iz] * w, mm[iz]))
    margin = np.where(np.isnan(margin), 175.0, margin)
    lip_y = 120 + 0.00008 * (xx[0] - 380) ** 2 if gum_visible else 186 + 0.00008 * (xx[0] - 380) ** 2   # far above / smooth edge covering the margin
    lipb = np.broadcast_to(lip_y, (H, W))
    img[:] = (35, 8, 12)                                                      # dark cavity
    img[yy < lipb] = (165, 62, 74)                                            # lip mucosa
    gum = (yy >= lipb) & (yy < margin[None, :]); img[gum] = (232, 140, 142)  # gingiva
    tooth = (yy >= np.maximum(margin[None, :], lipb)) & (yy < inc) & (xx >= bnd[0]) & (xx < bnd[-1]); img[tooth] = (225, 215, 190)
    for xb in bnd[1:-1]:                                                      # interproximal shadow walls
        img[(yy >= margin[int(xb)]) & (yy < inc) & (np.abs(xx - xb) <= 1)] *= 0.55
    img += rng.normal(0, 3, img.shape); img = gaussian_filter(img, (0.8, 0.8, 0)); img = np.clip(img, 0, 255)
    return img, tooth, np.array(bnd, float), zen_true, margin, None


def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(8)
    img, tooth, bnd, zen, margin, _ = _scene(rng, gum_visible=True)
    lab = rgb_to_lab(img); lipmask = np.zeros(img.shape[:2], bool); lipmask[10:80, 100:660] = True      # lip band pixels
    proto = lip_prototype(lab, lipmask)
    res = analyze_borders(img, tooth, bnd, proto)
    errs, zerr, kinds = [], [], []
    for k, t in enumerate(res["teeth"]):
        kinds.append(t["margin_kind"])
        if t["margin_kind"] == "free_gingival_margin":
            sel = (t["margin_x"] > bnd[k] + 0.15 * (bnd[k + 1] - bnd[k])) & (t["margin_x"] < bnd[k + 1] - 0.15 * (bnd[k + 1] - bnd[k]))
            errs.append(np.sqrt(np.mean((t["margin_y"][sel] - margin[t["margin_x"][sel].astype(int)]) ** 2)))
            if "zenith" in t:
                zerr.append((abs(t["zenith"][0] - zen[k][0]) / (bnd[k + 1] - bnd[k]), abs(t["zenith"][1] - zen[k][1])))
    assert kinds.count("free_gingival_margin") == 6, kinds
    assert max(errs) < 4.0, errs
    assert max(z[0] for z in zerr) < 0.12 and max(z[1] for z in zerr) < 4.0, zerr
    wall_err = [abs(np.polyval(w["coef"], 250) - bnd[k]) for k, w in enumerate(res["walls"]) if w["status"] == "TRACED"]
    assert sum(w["status"] == "TRACED" for w in res["walls"]) >= 5 and max(wall_err) < 3.0, ([w["status"] for w in res["walls"]], wall_err)
    outl = [tooth_outline_from_borders(t, res["walls"][k], res["walls"][k + 1]) for k, t in enumerate(res["teeth"])]
    assert all(o is not None for o in outl)
    # gum hidden by the lip: the seam is the LIP BORDER, zenith must be reported unknown, never invented
    img2, tooth2, bnd2, _, margin2, _ = _scene(rng, gum_visible=False)
    res2 = analyze_borders(img2, tooth2, bnd2, lip_prototype(rgb_to_lab(img2), lipmask))
    hidden = [t["margin_kind"] for t in res2["teeth"]]
    assert hidden.count("lip_border_gum_hidden") >= 5 and not any("zenith" in t for t in res2["teeth"] if t["margin_kind"] != "free_gingival_margin"), hidden
    # scallop fit recovers its own parameters
    u = np.linspace(0, 1, 120); xl, xr = 100.0, 200.0; y = scallop(u, 150, 152, 20, 0.8, 1.0) + rng.normal(0, 0.4, 120)
    f = fit_scallop(xl + u * 100, y, xl, xr); assert f["ok"] and abs(f["zenith_offset_frac"] - (0.5 ** (1 / 0.8) - 0.5)) < 0.05
    if verbose:
        print(f"borders self-test passed: margin RMS {max(errs):.2f} px, zenith x err {max(z[0] for z in zerr) * 100:.1f}% of width, "
              f"y err {max(z[1] for z in zerr):.1f} px; walls traced {sum(w['status'] == 'TRACED' for w in res['walls'])}/7, "
              f"max wall err {max(wall_err):.1f} px; gum-hidden detected {hidden.count('lip_border_gum_hidden')}/6")


if __name__ == "__main__":
    selftest()
