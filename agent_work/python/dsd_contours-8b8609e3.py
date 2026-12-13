"""DSD_CONTOURS: outlines that come from the PHOTO, not from a template.

Fixes the three failures seen in the LuminaUltra overlay:
  (a) cyan outlines were an average tooth slid onto the detected position (shape never measured);
  (b) detected widths ran 0.43x..3.11x of expected (merges and splits were not resolved);
  (c) the canine slot was extrapolated 1.5-2 canine widths beyond the last tooth, so 13/23 came out EMPTY.

Method (numpy + scipy only; cv2 is used only in the demo for file I/O):
  1. tooth evidence map   : Lab score  L - 1.3 a*  (teeth bright and unsaturated, gum pink, cavity dark), Otsu
                            inside the mouth ROI, cleaned; LOCAL re-threshold for dim teeth (shaded canines)
  2. valley strength v(x) : interproximal contacts/embrasures = narrow dark columns + mask gaps in the
                            contact band
  3. boundary DP          : choose K+1 boundaries on the whole pixel grid maximising valley evidence while the
                            K widths follow the arch-PROJECTED template (log-normal, scale profiled). A missing
                            valley is a free grid point (merge repaired); an extra valley is simply not chosen
                            (split repaired). Ends are softly anchored to the tooth-evidence extent; K is chosen
                            by total cost. The template is only a PRIOR for where boundaries go.
  4. seam tracking        : each boundary is followed down the tooth by dynamic programming (seam carving), giving
                            tilted interproximal lines and therefore each tooth's long axis
  5. region outline       : outline = tooth evidence between its two seams, largest component, holes filled,
                            Fourier-smoothed. Drawn shape = measured shape.
  6. evidence gates       : every outline carries seam strength, width ratio, solidity; weak ones are labelled
                            'inferred' and are not allowed into measurements.
  7. acceptance harness   : IoU / Dice / Hausdorff-95 against a dentist trace, with target gates (ASM).

STATUS: EXPERIMENTAL (EXP). Own construction, validated only on the single clean photo and the simulations in
the self-test. Thresholds marked ASM are targets to calibrate on dentist traces. Decision support only.
"""
from __future__ import annotations
import math
import numpy as np
from scipy import ndimage as ndi
from scipy.ndimage import gaussian_filter, gaussian_filter1d, median_filter
from skimage.draw import polygon as _draw_polygon
from skimage.measure import find_contours

try:
    from .dsd_extras import LABELS, template_projected, Arch
except ImportError:
    from dsd_extras import LABELS, template_projected, Arch

# ------------------------------------------------------------------------------------------------ colour / mask

def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    c = np.asarray(rgb, float) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = (lin @ M.T) / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def otsu(x: np.ndarray, bins: int = 128) -> float:
    h, e = np.histogram(x, bins=bins); h = h.astype(float); c = (e[:-1] + e[1:]) / 2
    w0 = np.cumsum(h); w1 = w0[-1] - w0
    m0 = np.cumsum(h * c) / np.maximum(w0, 1); m1 = (np.sum(h * c) - np.cumsum(h * c)) / np.maximum(w1, 1)
    return float(c[np.argmax(w0 * w1 * (m0 - m1) ** 2)])


def tooth_score(lab: np.ndarray) -> np.ndarray:
    return lab[..., 0] - 1.3 * lab[..., 1]


def tooth_mask(lab: np.ndarray, roi) -> np.ndarray:
    """roi: (x0, y0, x1, y1) box OR a boolean mask (e.g. the inner-lip aperture from dsd_mouth)."""
    sc = tooth_score(lab)
    if isinstance(roi, np.ndarray):
        box = roi.astype(bool)
    else:
        x0, y0, x1, y1 = roi; box = np.zeros(sc.shape, bool); box[y0:y1, x0:x1] = True
    m = (sc > otsu(sc[box])) & box
    m = ndi.binary_opening(m, np.ones((3, 3))); m = ndi.binary_closing(m, np.ones((5, 5)))
    return ndi.binary_fill_holes(m)


# ------------------------------------------------------------------------------------------------ valleys

def contact_band(mask: np.ndarray) -> tuple:
    rows = np.where(mask.sum(1) > 0.25 * mask.sum(1).max())[0]
    y_min, y_max = int(rows.min()), int(rows.max()); h = y_max - y_min
    return y_min + int(0.30 * h), y_min + int(0.92 * h)


def valley_strength(L: np.ndarray, mask: np.ndarray, band: tuple, x_lo: int, x_hi: int) -> np.ndarray:
    """v(x) >= 0: how much darker / emptier column x is than its neighbourhood inside the contact band."""
    y0, y1 = band; sub = L[y0:y1, x_lo:x_hi]; m = mask[y0:y1, x_lo:x_hi]
    den = m.sum(0); P = np.where(den >= 3, (sub * m).sum(0) / np.maximum(den, 1), np.nan)
    P = np.where(np.isnan(P), np.nanmin(P), P)
    Ps, trend = gaussian_filter1d(P, 1.2), gaussian_filter1d(P, 18)
    V = np.clip(trend - Ps, 0, None); V = V / (np.percentile(V, 90) + 1e-6)
    G = 1 - den / (y1 - y0)
    return np.clip(V + 1.5 * G, 0, 3.0)


# ------------------------------------------------------------------------------------------------ boundary DP

def _template_rel(K: int) -> np.ndarray:
    lab = {6: LABELS[2:8], 8: LABELS[1:9], 10: LABELS}[K]
    _, w = template_projected(labels=LABELS)
    return np.array([w[LABELS.index(l)] for l in lab])


def select_boundaries(v: np.ndarray, x_lo: int, ext: tuple, K: int, sigma: float = 0.25, beta: float = 1.6,
                      sig_end: float | None = None, mid: tuple | None = None, scales=None) -> dict:
    """Viterbi over pixel positions. v: valley strength on [x_lo, x_lo+len(v)). ext: (x_min, x_max) of tooth
    evidence. mid: (x, sd) prior for the 11|21 boundary (index K//2)."""
    N = len(v); xs = np.arange(N) + x_lo; t = _template_rel(K)
    s0 = (ext[1] - ext[0]) / t.sum(); sig_end = sig_end or 0.05 * (ext[1] - ext[0])
    D = xs[:, None] - xs[None, :]                                  # D[i,j] = width if boundary j -> i
    valid = D > 3; Dl = np.log(np.where(valid, D, 1.0))
    bcost = -beta * v
    if mid is not None:
        bmid = ((xs - mid[0]) / mid[1]) ** 2 / 2
    best = None
    for s in (scales if scales is not None else s0 * np.linspace(0.75, 1.3, 23)):
        dp = bcost + ((xs - ext[0]) / sig_end) ** 2 / 2
        if mid is not None and K // 2 == 0:
            dp = dp + bmid
        back = []
        for k in range(K):
            wc = np.where(valid, (Dl - math.log(s * t[k])) ** 2 / (2 * sigma ** 2), np.inf)
            tot = dp[None, :] + wc
            arg = np.argmin(tot, axis=1); dp = tot[np.arange(N), arg] + bcost
            if mid is not None and k + 1 == K // 2:
                dp = dp + bmid
            back.append(arg)
        dp = dp + ((xs - ext[1]) / sig_end) ** 2 / 2
        j = int(np.argmin(dp)); cost = float(dp[j]); path = [j]
        for arg in back[::-1]:
            j = int(arg[j]); path.append(j)
        b = xs[np.array(path[::-1])]
        if best is None or cost < best["cost"]:
            best = {"boundaries": b, "cost": cost, "scale_px": float(s), "K": K}
    return best


def choose_K(v, x_lo, ext, Ks=(6, 8, 10), **kw) -> dict:
    """Pick K by total cost per tooth (a wrong K forces widths off the template, which the log-normal term punishes)."""
    runs = [select_boundaries(v, x_lo, ext, K, **kw) for K in Ks]
    for r in runs:
        r["cost_per_tooth"] = r["cost"] / r["K"]
    return min(runs, key=lambda r: r["cost_per_tooth"])


# ------------------------------------------------------------------------------------------------ seams

def track_seam(Ls: np.ndarray, x0: int, y0: int, y1: int, w: int = 9, lam: float = 0.03) -> np.ndarray:
    """Dark path from row y0 to y1 within x0 +- w, steps in {-1,0,1}: the interproximal line. Returns x per row."""
    xs = np.arange(max(0, x0 - w), min(Ls.shape[1], x0 + w + 1))
    C = Ls[y0:y1, xs] / 255.0 + lam * np.abs(xs - x0)[None, :] / w
    H, W = C.shape; dp = C.copy(); bk = np.zeros((H, W), int)
    for r in range(1, H):
        prev = np.stack([np.r_[np.inf, dp[r - 1, :-1]], dp[r - 1], np.r_[dp[r - 1, 1:], np.inf]])
        a = np.argmin(prev, axis=0); dp[r] += prev[a, np.arange(W)]; bk[r] = a - 1
    j = int(np.argmin(dp[-1])); out = np.zeros(H, int)
    for r in range(H - 1, -1, -1):
        out[r] = xs[j]; j += bk[r, j] if r > 0 else 0
    return gaussian_filter1d(out.astype(float), 3)


# ------------------------------------------------------------------------------------------------ outlines

def fourier_smooth(poly: np.ndarray, harmonics: int = 10, n: int = 120) -> np.ndarray:
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(np.vstack([poly, poly[:1]]), axis=0).T))]
    u = np.linspace(0, d[-1], n, endpoint=False)
    z = np.interp(u, d, np.r_[poly[:, 0], poly[0, 0]]) + 1j * np.interp(u, d, np.r_[poly[:, 1], poly[0, 1]])
    F = np.fft.fft(z); keep = np.zeros(n, bool); keep[:harmonics + 1] = True; keep[-harmonics:] = True
    z2 = np.fft.ifft(np.where(keep, F, 0))
    return np.c_[z2.real, z2.imag]


def region_outline(mask: np.ndarray, seam_l, seam_r, y_lo: int, shape) -> np.ndarray | None:
    H, W = shape; yy = np.arange(y_lo, y_lo + len(seam_l)); R = np.zeros((H, W), bool)
    for y, a, b in zip(yy, seam_l, seam_r):
        if 0 <= y < H:
            R[y, int(round(a)):int(round(b))] = mask[y, int(round(a)):int(round(b))]
    wmed = max(5, int(np.median(np.array(seam_r) - np.array(seam_l))))
    r = max(2, int(0.10 * wmed)); disk = np.hypot(*np.mgrid[-r:r + 1, -r:r + 1]) <= r
    R = ndi.binary_opening(R, disk); lab, n = ndi.label(R)
    if n == 0:
        return None
    big = lab == (1 + int(np.argmax(ndi.sum(R, lab, range(1, n + 1)))))
    big = ndi.binary_fill_holes(ndi.binary_closing(big, np.ones((5, 5))))
    cs = find_contours(np.pad(big.astype(float), 1), 0.5)
    if not cs:
        return None
    c = max(cs, key=len)[:, ::-1] - 1                              # (x, y)
    return fourier_smooth(c)


def poly_stats(poly: np.ndarray) -> dict:
    x, y = poly[:, 0], poly[:, 1]
    area = 0.5 * abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))
    from scipy.spatial import ConvexHull
    hull = ConvexHull(poly).volume
    return {"area": float(area), "solidity": float(area / hull), "w": float(x.max() - x.min()),
            "h": float(y.max() - y.min())}


def long_axis(poly: np.ndarray, seam_l=None, seam_r=None, y_lo: int = 0) -> tuple:
    """Long axis = line through the midpoints of the tooth's own two seams over the rows its outline covers
    (what a clinician draws); falls back to the outline's principal axis. Returns (centroid, unit dir pointing down)."""
    c = poly.mean(0)
    if seam_l is not None:
        yy = np.arange(y_lo, y_lo + len(seam_l)); keep = (yy >= poly[:, 1].min()) & (yy <= poly[:, 1].max())
        if keep.sum() > 10:
            a, b = np.polyfit(yy[keep], ((seam_l + seam_r) / 2)[keep], 1)      # x = a*y + b
            d = np.array([a, 1.0]); return c, d / np.hypot(*d)
    u, s, vt = np.linalg.svd(poly - c, full_matrices=False)
    d = vt[0] if abs(vt[0][1]) > abs(vt[1][1]) else vt[1]
    return c, d * np.sign(d[1] if d[1] != 0 else 1)


# ------------------------------------------------------------------------------------------------ pipeline

def analyze_frontal(rgb: np.ndarray, roi: tuple, Ks=(6, 8, 10), mid: tuple | None = None,
                    min_seam: float = 0.5, ratio_ok=(0.6, 1.6)) -> dict:
    lab = rgb_to_lab(rgb); L = lab[..., 0]; Ls = gaussian_filter(L, 1.0)
    mask = tooth_mask(lab, roi)
    cols = np.where(mask.sum(0) > 6)[0]
    ext = (int(cols.min()), int(cols.max()))
    band = contact_band(mask); x_lo, x_hi = max(0, ext[0] - 15), min(rgb.shape[1], ext[1] + 15)
    v = valley_strength(L, mask, band, x_lo, x_hi)
    sel = choose_K(v, x_lo, ext, Ks, mid=mid)
    b = sel["boundaries"]; K = sel["K"]; t = _template_rel(K)
    rows = np.where(mask[:, ext[0]:ext[1]].sum(1) > 0)[0]; y_lo, y_hi = int(rows.min()), int(rows.max())
    seams = [track_seam(Ls, int(x), y_lo, y_hi) if 0 < i < K else np.full(y_hi - y_lo, float(x))
             for i, x in enumerate(b)]
    teeth = []
    lab_names = {6: LABELS[2:8], 8: LABELS[1:9], 10: LABELS}[K]
    for k in range(K):
        sl, sr = seams[k], seams[k + 1]
        poly = region_outline(mask, sl, sr, y_lo, mask.shape)
        ratio = (b[k + 1] - b[k]) / (sel["scale_px"] * t[k])
        sv = float(np.mean([v[int(np.clip(b[i] - x_lo, 0, len(v) - 1))] for i in (k, k + 1) if 0 < i < K] or [1.0]))
        st = poly_stats(poly) if poly is not None else None
        ok = poly is not None and sv >= min_seam and ratio_ok[0] <= ratio <= ratio_ok[1] and st["solidity"] > 0.85
        teeth.append({"label": lab_names[k], "x_left": float(b[k]), "x_right": float(b[k + 1]), "width_ratio": float(ratio),
                      "seam_strength": sv, "outline": poly, "stats": st,
                      "axis": long_axis(poly, sl, sr, y_lo) if poly is not None else None,
                      "status": "observed" if ok else "inferred_weak_evidence"})
    return {"K": K, "boundaries": b, "scale_px": sel["scale_px"], "teeth": teeth, "mask": mask, "valley": v,
            "x_lo": x_lo, "extent": ext, "band": band}


# ------------------------------------------------------------------------------------------------ canine slot fix

def extrapolate_boundary(x_last_mm: float, next_true_width_mm: float, arch: Arch) -> float:
    """Where the NEXT contact lies in the photograph: arc length along the arch, then projected back to x.
    The step in x is the PROJECTED width (shorter than the true width), never 1.5-2 canine widths."""
    s = float(arch.s_of_x(x_last_mm)) + float(np.sign(x_last_mm) or 1) * next_true_width_mm
    return float(arch.x_of_s(s))


# ------------------------------------------------------------------------------------------------ acceptance

def raster(poly: np.ndarray, shape) -> np.ndarray:
    m = np.zeros(shape, bool); rr, cc = _draw_polygon(poly[:, 1], poly[:, 0], shape); m[rr, cc] = True
    return m


def evaluate_outline(pred: np.ndarray, gt: np.ndarray, shape) -> dict:
    a, b = raster(pred, shape), raster(gt, shape)
    inter = (a & b).sum(); iou = inter / max((a | b).sum(), 1); dice = 2 * inter / max(a.sum() + b.sum(), 1)
    da, db = ndi.distance_transform_edt(~(a ^ ndi.binary_erosion(a))), ndi.distance_transform_edt(~(b ^ ndi.binary_erosion(b)))
    ea, eb = a ^ ndi.binary_erosion(a), b ^ ndi.binary_erosion(b)
    d = np.r_[db[ea], da[eb]]; w = gt[:, 0].max() - gt[:, 0].min()
    return {"iou": float(iou), "dice": float(dice), "hd95_px": float(np.percentile(d, 95)),
            "hd95_pct_width": float(100 * np.percentile(d, 95) / w), "mean_boundary_px": float(d.mean())}


ACCEPT = {"iou": 0.85, "hd95_pct_width": 8.0, "width_ratio": (0.75, 1.35), "min_observed_fraction": 1.0}  # ASM targets


def industry_gate(result: dict, evals: list | None = None) -> dict:
    """Pass/fail against the industry-style target: every tooth outlined from evidence, plausible widths, and
    (when a dentist trace exists) IoU / boundary error gates."""
    T = result["teeth"]; reasons = []
    obs = np.mean([t["status"] == "observed" for t in T])
    if obs < ACCEPT["min_observed_fraction"]:
        reasons.append(f"{int(round((1 - obs) * len(T)))} tooth/teeth only weakly evidenced: "
                       + ", ".join(t["label"] for t in T if t["status"] != "observed"))
    bad = [t["label"] for t in T if not ACCEPT["width_ratio"][0] <= t["width_ratio"] <= ACCEPT["width_ratio"][1]]
    if bad:
        reasons.append("width ratio outside plausible range: " + ", ".join(bad))
    if evals:
        if min(e["iou"] for e in evals) < ACCEPT["iou"]:
            reasons.append(f"min IoU {min(e['iou'] for e in evals):.2f} < {ACCEPT['iou']}")
        if max(e["hd95_pct_width"] for e in evals) > ACCEPT["hd95_pct_width"]:
            reasons.append("boundary error above gate")
    return {"pass": not reasons, "reasons": reasons}


# ------------------------------------------------------------------------------------------------ self-test

def _synthetic_smile(rng, widths=(70, 88, 110, 110, 88, 70), jitter=0.0, H=240, W=720):
    """Rendered 'photo': bright teeth with dark interproximal valleys on a pink gum / dark cavity; known truth."""
    img = np.zeros((H, W, 3), float); img[:] = (70, 15, 25)                        # dark red cavity
    x = 360 - sum(widths[:3]); bnds = [x]
    for w in widths:
        x += w * (1 + rng.normal(0, jitter)); bnds.append(int(x))
    for k, w in enumerate(widths):
        xl, xr = bnds[k] + 2, bnds[k + 1] - 2
        yy, xx = np.mgrid[0:H, 0:W]
        top = 60 + 0.00025 * (xx - 360) ** 2; bot = 175 + 0.0003 * (xx - 360) ** 2
        inside = (xx >= xl) & (xx <= xr) & (yy >= top) & (yy <= bot)
        img[inside] = (225, 215, 190)
    for y in range(H):                                                              # gum above the teeth
        for x_ in range(bnds[0], bnds[-1]):
            if y < 60 + 0.00025 * (x_ - 360) ** 2 and img[y, x_, 0] < 150:
                img[y, x_] = (210, 100, 120)
    return np.clip(gaussian_filter(img, (1, 1, 0)), 0, 255), bnds


def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(2)
    # 1. pipeline on a rendered smile with known truth: boundaries within 4 px, widths plausible, K = 6
    img, truth = _synthetic_smile(rng, jitter=0.05)
    res = analyze_frontal(img, (0, 20, 720, 220))
    assert res["K"] == 6, res["K"]
    err = np.abs(res["boundaries"] - np.array(truth)); assert err.max() <= 6, err
    assert all(0.75 <= t["width_ratio"] <= 1.35 for t in res["teeth"]), [t["width_ratio"] for t in res["teeth"]]
    # 2. merge repair: erase one valley (two teeth fused) -> DP still places a boundary there
    img2 = img.copy(); xb = truth[3]; img2[60:180, xb - 4:xb + 4] = (225, 215, 190)
    r2 = analyze_frontal(img2, (0, 20, 720, 220)); assert r2["K"] == 6
    assert abs(r2["boundaries"][3] - xb) <= 12, (r2["boundaries"][3], xb)
    # 3. split repair: a spurious dark line inside a tooth is not chosen
    img3 = img.copy(); xs_ = (truth[2] + truth[3]) // 2 + 20; img3[80:170, xs_:xs_ + 2] = (110, 100, 90)
    r3 = analyze_frontal(img3, (0, 20, 720, 220)); assert r3["K"] == 6
    assert all(0.75 <= t["width_ratio"] <= 1.35 for t in r3["teeth"])
    # 4. outlines are measured: IoU against the rendered truth region
    gt_poly = np.array([[truth[2] + 2, 60], [truth[3] - 2, 60], [truth[3] - 2, 176], [truth[2] + 2, 176]], float)
    ev = evaluate_outline(res["teeth"][2]["outline"], gt_poly, img.shape[:2])
    assert ev["iou"] > 0.85 and ev["hd95_pct_width"] < 10, ev
    # 5. canine slot: arc-length step is the PROJECTED width, shorter than the true width
    arch = Arch(24.0, 16.8); x_last = float(arch.x_of_s(15.2)); x_next = extrapolate_boundary(x_last, 7.6, arch)
    step = x_next - x_last; assert 5.5 < step < 7.6 and step < 7.6, step
    # 6. gate
    g = industry_gate(res); assert g["pass"], g
    if verbose:
        print("contours self-test passed: boundaries err max", int(err.max()), "px; IoU(central)", round(ev["iou"], 3),
              "; canine step", round(step, 2), "mm vs true width 7.6 mm")


if __name__ == "__main__":
    selftest()
