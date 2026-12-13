"""EYES AND HANDS (EXP). Turns a coarse mouth polygon + pixels into a role-labelled mouth and drawn teeth.

STATUS: EXPERIMENTAL. Own constructions from standard tools (EM mixtures, Viterbi, dynamic programming).
NOT from the dental literature. Verified on SYNTHETIC renders only (tests/synth_mouth.py). Every threshold
marked ASM is a starting value to tune on real photographs. No unit is millimetres: this module works in pixels.

Idea in one paragraph. A landmarker gives a polygon that is *roughly* the inner lip edge. A dentist does not
trust it to the pixel: he checks colour, shape and order. This module does the same.
  ALG-22  colour roles   : learn what "tooth", "gum", "dark" look like IN THIS PHOTO (mixture in Lab), and what
                           "lip" looks like from a ring just outside the polygon.
  ALG-23  lip leash      : the polygon edge is a soft prior with width = landmark uncertainty, not a hard wall.
                           Also measures whether gum and lip are even separable in this photo (d').
  ALG-24  column grammar : every pixel column must read top to bottom in the order
                           LIP_U > GUM_U > TOOTH_U > DARK > TOOTH_L > GUM_L > LIP_L (any middle part may be absent).
                           Viterbi finds the cheapest legal reading. Upper and lower teeth cannot swap places because
                           the grammar has no backward transitions. Boundaries are pulled onto real edges.
  ALG-25  visibility     : a free gingival margin is claimed ONLY where gum is seen beyond the leash and gum/lip
                           are separable. Otherwise the crown height is a lower bound, or not observable.
  ALG-26  interproximals : valley evidence + width prior + scale search -> tooth boundaries, each tagged
                           supported (valley seen) or prior_only (placed by width prior).
  ALG-27  hands          : template outline warped onto the evidence, then checked against the pixels and
                           against the other arch; unsupported parts are labelled, never silently drawn.
"""
from __future__ import annotations
from dataclasses import dataclass, field
import math
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d, median_filter

from .measurement import Measurement, Status
from . import geometry as G, morphology as M

LIP_U, GUM_U, TOOTH_U, DARK, TOOTH_L, GUM_L, LIP_L = range(7)
STATE_NAMES = ["LIP_U", "GUM_U", "TOOTH_U", "DARK", "TOOTH_L", "GUM_L", "LIP_L"]
BIG = 1e9


@dataclass
class EyesConfig:
    landmark_sigma_px: float | None = None   # per-frame landmark sd in px. None -> ASM fraction of mouth width
    sigma_frac_asm: float = 0.012            # ASM: used only when landmark_sigma_px is None (flagged in output)
    leash_k: float = 2.0                     # leash = leash_k * sigma
    ring_w: int = 5                          # px of lip ring sampled outside the leash
    k_range: tuple = (2, 3, 4)               # GMM component counts tried (BIC)
    dark_ratio: float = 0.4                  # ASM: component is "dark" if L < dark_ratio * L_tooth
    min_dprime: float = 2.5                  # ASM: gum/lip separability needed to claim an FGM
    tau: float = 3.0                         # ASM: cost of one boundary
    skip: float = 1.0                        # ASM: cost per skipped optional layer
    beta: float = 3.0                        # ASM: cost of a boundary with no edge evidence
    eps: float = 1e-3
    min_gum_run: int = 3                     # px of gum beyond the leash to call an FGM observed
    edge_sd_px: float = 1.0                  # ASM: localisation sd of a detected edge
    line_tol_px: int = 3                      # ASM: widest interproximal dark line the grammar will bridge
    min_tooth_run: int = 6                    # ASM: shorter vertical tooth runs are noise, not teeth
    contact_reward: float = 10.0              # ASM: strength of a validated occlusal contact seam
    contact_min_mean: float = 0.6             # ASM: mean valley strength along the seam to accept it
    smooth_win: int = 9                      # median filter across columns for boundary curves
    ratios: tuple = (1.0, 6.5 / 8.5, 7.5 / 8.5, 0.82, 0.82, 0.8)   # ASM width ratios from the midline outward
    sigma_logw: float = 0.25                 # ASM
    valley_lambda: float = 3.0               # ASM
    valley_zref: float = 3.0                 # robust-z of a convincing valley
    scale_ambiguity_nats: float = 4.0        # ASM
    min_iou: float = 0.75                    # ASM: hands fit accepted if outline/mask IoU >= this


# ----------------------------------------------------------------------------------------------
# colour
# ----------------------------------------------------------------------------------------------
def rgb_to_lab(rgb) -> np.ndarray:
    """sRGB uint8 or [0,1] float -> CIE Lab (D65). Standard formulas."""
    c = np.asarray(rgb, float)
    if c.max() > 1.5: c = c / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    Mx = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
    xyz = lin @ Mx.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def polygon_sd(shape, poly) -> np.ndarray:
    """Signed distance to a polygon in px: positive inside, negative outside."""
    from PIL import Image, ImageDraw
    im = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(im).polygon([tuple(map(float, p)) for p in poly], fill=1)
    m = np.asarray(im, bool)
    return distance_transform_edt(m) - distance_transform_edt(~m)


# ----------------------------------------------------------------------------------------------
# ALG-22  adaptive colour roles
# ----------------------------------------------------------------------------------------------
def _logpdf(X, mu, cov):
    d = X.shape[1]; cov = cov + 1e-3 * np.eye(d)
    L = np.linalg.cholesky(cov); z = np.linalg.solve(L, (X - mu).T)
    return -0.5 * (z ** 2).sum(0) - np.log(np.diag(L)).sum() - 0.5 * d * math.log(2 * math.pi)


def fit_gmm(X, K, iters=60, seed=0):
    rng = np.random.default_rng(seed); n, d = X.shape
    mu = [X[rng.integers(n)]]
    for _ in range(K - 1):                                       # k-means++ seeding
        dist = np.min([((X - m) ** 2).sum(1) for m in mu], 0)
        mu.append(X[rng.choice(n, p=dist / dist.sum())])
    mu = np.array(mu); w = np.full(K, 1 / K); cov = np.array([np.cov(X.T) + 1e-2 * np.eye(d)] * K)
    for _ in range(iters):
        ll = np.stack([np.log(w[k]) + _logpdf(X, mu[k], cov[k]) for k in range(K)], 1)
        m = ll.max(1, keepdims=True); r = np.exp(ll - m); s = r.sum(1, keepdims=True); r /= s
        nk = r.sum(0) + 1e-9; w = nk / n; mu = (r.T @ X) / nk[:, None]
        for k in range(K):
            dx = X - mu[k]; cov[k] = (r[:, k, None] * dx).T @ dx / nk[k] + 1e-2 * np.eye(d)
    total = float((m[:, 0] + np.log(s[:, 0])).sum())
    return dict(w=w, mu=mu, cov=cov, ll=total, K=K, n=n, d=d)


def select_gmm(X, Ks=(2, 3, 4), seed=0, max_pts=6000):
    rng = np.random.default_rng(seed)
    if len(X) > max_pts: X = X[rng.choice(len(X), max_pts, replace=False)]
    best = None
    for K in Ks:
        g = fit_gmm(X, K, seed=seed); p = K * (1 + 3 + 6) - 1
        g["bic"] = -2 * g["ll"] + p * math.log(g["n"])
        if best is None or g["bic"] < best["bic"]: best = g
    return best


def assign_roles(g, cfg: EyesConfig):
    """Map mixture components to tooth / gum / dark / other by RELATIVE colour rules (photo-adaptive)."""
    mu = g["mu"]; K = len(mu)
    tooth_score = mu[:, 0] - 2.0 * mu[:, 1]
    k_t = int(np.argmax(tooth_score)); roles = {k: "other" for k in range(K)}
    roles[k_t] = "tooth"
    Lt = mu[k_t, 0]
    pooled = g["cov"][k_t]
    for k in range(K):
        if k == k_t: continue
        dm = mu[k] - mu[k_t]
        if math.sqrt(float(dm @ np.linalg.solve(pooled + 1e-3 * np.eye(3), dm))) < 2.0:
            roles[k] = "tooth"                                       # shaded variant of the same material
        elif mu[k, 0] < cfg.dark_ratio * Lt:
            roles[k] = "dark"
    rest = [k for k in range(K) if roles[k] == "other"]
    if rest:
        k_g = max(rest, key=lambda k: mu[k, 1])
        roles[k_g] = "gum"
        # leftovers that are chromatically closer to tooth than to gum are SHADED tooth (cervical shadow, interproximal
        # line, distal darkening), not "dark": in (a,b) space they sit near the tooth, and they are not nearly black.
        for k in rest:
            if k == k_g: continue
            d_t = np.linalg.norm(mu[k, 1:] - mu[k_t, 1:]); d_g = np.linalg.norm(mu[k, 1:] - mu[k_g, 1:])
            if d_t < d_g: roles[k] = "tooth"
    return roles


def role_gaussians(g, roles):
    out = {}
    for name in ("tooth", "gum", "dark", "other"):
        ks = [k for k, r in roles.items() if r == name]
        if not ks: continue
        w = g["w"][ks]; W = w.sum(); m = (w[:, None] * g["mu"][ks]).sum(0) / W
        c = sum(g["w"][k] * (g["cov"][k] + np.outer(g["mu"][k] - m, g["mu"][k] - m)) for k in ks) / W
        out[name] = dict(mu=m, cov=c, w=float(W))
    return out


# ----------------------------------------------------------------------------------------------
# ALG-23  lip leash + gum/lip separability
# ----------------------------------------------------------------------------------------------
def estimate_landmark_sigma(polys) -> float:
    """Adaptive sigma from several frames of the same polygon (same vertex order): robust per-vertex sd, pooled."""
    P = np.asarray(polys, float)
    if P.ndim != 3 or P.shape[0] < 3: raise ValueError("need >= 3 frames of the same vertices")
    mad = np.median(np.abs(P - np.median(P, 0)), 0) * 1.4826
    return float(np.sqrt(np.mean(mad ** 2)))


def dprime(a, b) -> float:
    d = a["mu"] - b["mu"]; S = 0.5 * (a["cov"] + b["cov"]) + 1e-3 * np.eye(3)
    return float(math.sqrt(d @ np.linalg.solve(S, d)))


# ----------------------------------------------------------------------------------------------
# ALG-24  column grammar (segmental Viterbi, all columns at once)
# ----------------------------------------------------------------------------------------------
def _edge_evidence(lab, mask):
    sm = gaussian_filter(lab, (1.0, 1.0, 0))
    gy = np.sqrt((np.gradient(sm, axis=0) ** 2).sum(-1))
    Ls = gaussian_filter(lab[..., 0], (0.8, 0.8))
    loc = 0.5 * (np.roll(Ls, 3, 0) + np.roll(Ls, -3, 0))
    dip = np.clip(loc - Ls, 0, None)
    gref = np.percentile(gy[mask], 90) + 1e-6; vref = np.percentile(dip[mask], 90) + 1e-6
    return np.clip(gy / gref, 0, 1), np.clip(dip / vref, 0, 1)


def column_viterbi(E, gn, vn, cfg: EyesConfig, contact=None):
    """E: (H, W, 7) emission cost, BIG where a state is illegal. Returns states (H, W)."""
    H, W, S = E.shape
    base = np.full((S, S), BIG)
    for a in range(S):
        base[a, a] = 0.0
        for b in range(a + 1, S): base[a, b] = cfg.tau + cfg.skip * (b - a - 1)
    dp = E[0].copy(); back = np.zeros((H, W, S), np.int8)
    for y in range(1, H):
        C = np.broadcast_to(base, (W, S, S)).copy()
        ev = gn[y][:, None, None]
        pen = cfg.beta * (1 - ev)
        C = np.where(base[None] > 0, C + np.where(base[None] < BIG / 2, pen, 0), C)
        # tooth -> tooth (no dark gap) is read from the occlusal valley, not from a gradient
        C[:, TOOTH_U, TOOTH_L] = base[TOOTH_U, TOOTH_L] + cfg.beta * (1 - vn[y]) + 1.0
        if contact is not None:                       # a validated occlusal seam makes the contact transition cheap
            C[:, TOOTH_U, TOOTH_L] -= cfg.contact_reward * contact[y]
        tot = dp[:, :, None] + C
        back[y] = np.argmin(tot, 1); dp = E[y] + tot.min(1)
    st = np.zeros((H, W), np.int8); st[-1] = np.argmin(dp, 1)
    for y in range(H - 1, 0, -1):
        st[y - 1] = back[y][np.arange(W), st[y]]
    return st


def occlusal_seam(st, vn, cfg: EyesConfig):
    """ALG-24b. If upper and lower teeth touch there is no dark gap, only a thin dark seam. Find the best smooth
    left-to-right path through the valley map inside tall tooth runs; accept it only if its mean strength is high.
    Returns a (H, W) map (1 on the accepted seam, else 0) or None."""
    H, W = st.shape
    tooth = (st == TOOTH_U) | (st == TOOTH_L)
    cols = np.where(tooth.sum(0) >= 2 * cfg.min_tooth_run)[0]
    if len(cols) < 30: return None
    lo = np.full(W, H); hi = np.full(W, -1)
    for x in cols:
        ys = np.where(tooth[:, x])[0]; n = len(ys); lo[x] = ys[0] + int(0.35 * n); hi[x] = ys[-1] - int(0.05 * n)
    score = np.full((H, W), -1e3)
    for x in cols: score[lo[x]:hi[x] + 1, x] = vn[lo[x]:hi[x] + 1, x]
    acc = np.full((H, W), -1e9); ptr = np.zeros((H, W), int)
    acc[:, cols[0]] = score[:, cols[0]]
    ds = (-1, 0, 1)
    for x in cols[1:]:
        if acc[:, x - 1].max() < -1e8: acc[:, x] = score[:, x]; continue          # gap in columns: restart
        cand = np.stack([np.roll(acc[:, x - 1], -d) for d in ds], 0)              # cand[i, y] = acc[y + d_i, x-1]
        k = cand.argmax(0); acc[:, x] = cand.max(0) + score[:, x]; ptr[:, x] = np.array(ds)[k]
    y = int(np.argmax(acc[:, cols[-1]])); path = {}
    for x in cols[::-1]:
        path[x] = y
        y = int(np.clip(y + ptr[y, x], 0, H - 1))
    vals = np.array([vn[path[x], x] for x in path])
    if vals.mean() < cfg.contact_min_mean: return None
    out = np.zeros((H, W))
    for x, y in path.items(): out[max(y - 1, 0):y + 2, x] = 1.0
    return out


# ----------------------------------------------------------------------------------------------
# ALG-26  interproximal boundaries
# ----------------------------------------------------------------------------------------------
def _valley_z(L, y0, y1, xs, d=3):
    """Robust z-score of a thin dark vertical line at each x, averaged over the band y0..y1 (arrays per x)."""
    out = np.zeros(len(xs))
    Ls = gaussian_filter(L, (0.8, 0.8))
    for i, x in enumerate(xs):
        a, b = int(y0[i]), int(y1[i])
        if not (b - a >= 4) or x - d < 0 or x + d >= L.shape[1]: continue
        band = Ls[a:b]
        out[i] = np.mean(0.5 * (band[:, x - d] + band[:, x + d]) - band[:, x])
    used = out != 0
    ref = out[used] if used.sum() > 10 else out
    med = np.median(ref); mad = np.median(np.abs(ref - med)) * 1.4826 + 1e-6
    return np.where(used, (out - med) / mad, 0.0)


def _side_dp(dist_valley_z, D, s, cfg: EyesConfig, K=6):
    """Boundaries outward from the midline at distance 0 to the span end D. Returns (cost, [distances])."""
    r = np.array(cfg.ratios[:K]) * s
    INF = 1e12
    f = np.full((K + 1, D + 1), INF); f[0, 0] = 0.0; arg = np.zeros((K + 1, D + 1), int)
    dd = np.arange(D + 1)
    vcost = cfg.valley_lambda * (1 - np.clip(dist_valley_z / cfg.valley_zref, 0, 1))
    # reward explaining a real valley: an unexplained strong valley is evidence for one more tooth
    from scipy.ndimage import maximum_filter1d
    peak = (dist_valley_z >= maximum_filter1d(dist_valley_z, 5)) & (dist_valley_z >= 0.5 * cfg.valley_zref)
    vcost = vcost - cfg.valley_lambda * peak
    best_end = (INF, None)
    for k in range(1, K + 1):
        e = r[k - 1]
        w = dd[None, :] - dd[:, None]                            # w[i, j] = width from i to j
        with np.errstate(divide="ignore", invalid="ignore"):
            seg = 0.5 * ((np.log(np.where(w > 0, w, 1)) - math.log(e)) / cfg.sigma_logw) ** 2
        seg = np.where(w >= 3, seg, INF)
        tot = f[k - 1][:, None] + seg
        arg[k] = np.argmin(tot, 0); cand = tot.min(0) + vcost
        f[k] = cand
        # terminal: last boundary exactly at D, tooth may be truncated by the corridor (one-sided cost)
        wl = D - dd
        with np.errstate(divide="ignore", invalid="ignore"):
            term = np.where(wl >= 3, np.where(wl < e, np.where(wl >= 0.3 * e, 0.0, 4.0),
                                              0.5 * ((np.log(np.maximum(wl, 1)) - math.log(e)) / cfg.sigma_logw) ** 2), INF)
        endc = f[k - 1] + term
        j = int(np.argmin(endc))
        if endc[j] < best_end[0]: best_end = (float(endc[j]), (k, j))
    if best_end[1] is None: return INF, []
    k, j = best_end[1]; path = [D]; d = j
    for kk in range(k - 1, 0, -1):                                # reconstruct
        path.append(d); d = int(arg[kk][d])
    path.append(0)
    return best_end[0], sorted(set(path))


def segment_teeth(lab_L, band_y0, band_y1, x_lo, x_hi, x_mid, cfg: EyesConfig):
    """ALG-26. band_y0/1: per-column (len = image width) y range of the tooth band. Returns dict."""
    xs = np.arange(lab_L.shape[1])
    z = _valley_z(lab_L, band_y0, band_y1, xs)
    z = gaussian_filter1d(z, 0.8)
    Dr = int(x_hi - x_mid); Dl = int(x_mid - x_lo)
    if min(Dr, Dl) < 8: return dict(ok=False, why="span too short")
    zr = z[int(x_mid):int(x_mid) + Dr + 1]; zl = z[int(x_mid) - Dl:int(x_mid) + 1][::-1]
    s0 = max(Dr, Dl) / sum(cfg.ratios[:4])
    scales = s0 * np.exp(np.linspace(math.log(0.55), math.log(1.8), 28))
    costs = []; sols = []
    for s in scales:
        cr, pr = _side_dp(zr, Dr, s, cfg); cl, pl = _side_dp(zl, Dl, s, cfg)
        costs.append(cr + cl); sols.append((pl, pr))
    costs = np.array(costs); i = int(np.argmin(costs))
    loc = [j for j in range(1, len(costs) - 1) if costs[j] <= costs[j - 1] and costs[j] <= costs[j + 1] and j != i]
    amb = [j for j in loc if abs(math.log(scales[j] / scales[i])) > 0.15 and costs[j] - costs[i] < cfg.scale_ambiguity_nats]
    pl, pr = sols[i]
    bx = sorted([x_mid - d for d in pl if d > 0] + [x_mid] + [x_mid + d for d in pr if d > 0])
    sup = []
    for b in bx:
        zz = z[int(round(b))] if 0 <= int(round(b)) < len(z) else 0
        sup.append("end" if b in (bx[0], bx[-1]) else ("midline" if b == x_mid else "supported" if zz >= cfg.valley_zref * 0.5 else "prior_only"))
    return dict(ok=True, bounds=[float(b) for b in bx], support=sup, scale_px=float(scales[i]), z=z,
                scale_ambiguous=bool(amb), cost=float(costs[i]))


# ----------------------------------------------------------------------------------------------
# main entry
# ----------------------------------------------------------------------------------------------
def _smooth(a, win):
    a = a.copy(); ok = ~np.isnan(a)
    if ok.sum() < win: return a
    idx = np.where(ok)[0]; v = median_filter(a[idx], size=win, mode="nearest"); a[idx] = v
    return a


def analyze_mouth(rgb, inner_lip_poly, midline_x=None, cfg: EyesConfig | None = None):
    cfg = cfg or EyesConfig()
    img = np.asarray(rgb); H, W = img.shape[:2]
    poly = np.asarray(inner_lip_poly, float)
    flags = []
    mouth_w = np.ptp(poly[:, 0])
    if cfg.landmark_sigma_px is None:
        sigma = cfg.sigma_frac_asm * mouth_w; flags.append("sigma_from_asm_fraction")
    else:
        sigma = cfg.landmark_sigma_px
    leash = cfg.leash_k * sigma
    lab = rgb_to_lab(img)
    sd = polygon_sd((H, W), poly)
    inside = sd > 0
    trusted = sd > leash
    ring = (sd < -leash) & (sd > -(leash + cfg.ring_w))
    if trusted.sum() < 300:
        return dict(ok=False, why="mouth interior too small after leash", flags=flags)
    X = lab[trusted]
    gmm = select_gmm(X, cfg.k_range)
    roles = assign_roles(gmm, cfg)
    rg = role_gaussians(gmm, roles)
    if "tooth" not in rg: return dict(ok=False, why="no tooth-like colour found", flags=flags)
    lip = None
    if ring.sum() > 50:
        Y = lab[ring]; lip = dict(mu=Y.mean(0), cov=np.cov(Y.T) + 1e-2 * np.eye(3))
    else:
        flags.append("no_lip_ring")
    dp_gl = dprime(rg["gum"], lip) if (lip is not None and "gum" in rg) else None
    separable = dp_gl is not None and dp_gl >= cfg.min_dprime
    if "gum" in rg and not separable: flags.append("gum_lip_not_separable")
    if "gum" not in rg: flags.append("no_gum_colour_found")

    # per-pixel role posteriors with a soft lip prior (the leash)
    flat = lab.reshape(-1, 3)
    p_lip = 1 / (1 + np.exp(np.clip(sd / max(sigma, 1e-3), -30, 30)))     # sigmoid(-sd/sigma)
    tot_w = sum(v["w"] for v in rg.values())
    logs = {}
    for name, g in rg.items():
        logs[name] = (np.log(g["w"] / tot_w) + _logpdf(flat, g["mu"], g["cov"])).reshape(H, W) + np.log(1 - p_lip + 1e-9)
    if lip is not None:
        logs["lip"] = _logpdf(flat, lip["mu"], lip["cov"]).reshape(H, W) + np.log(p_lip + 1e-9)
    else:
        logs["lip"] = np.log(p_lip + 1e-9) - 8.0
    names = list(logs); A = np.stack([logs[n] for n in names], -1)
    A = A - A.max(-1, keepdims=True); P = np.exp(A); P /= P.sum(-1, keepdims=True)
    pr = {n: P[..., i] for i, n in enumerate(names)}
    cost = lambda p: -np.log(p + cfg.eps)
    z0 = np.full((H, W), BIG)
    dark_p = pr.get("dark", 0 * p_lip) + pr.get("other", 0 * p_lip)
    E = np.zeros((H, W, 7))
    E[..., LIP_U] = E[..., LIP_L] = cost(pr["lip"])
    E[..., GUM_U] = E[..., GUM_L] = cost(pr["gum"]) if "gum" in pr else 7.0
    ct = cost(pr["tooth"])
    # interproximal tolerance (closing): a thin dark vertical line with tooth on BOTH sides is still tooth for the
    # grammar; its position is found separately by ALG-26 from the raw luminance. r is the line half-width allowance.
    r = cfg.line_tol_px
    left = np.min([np.roll(ct, k, 1) for k in range(r + 1)], 0)
    right = np.min([np.roll(ct, -k, 1) for k in range(r + 1)], 0)
    ct = np.maximum(np.minimum(ct, np.maximum(left, right)), np.minimum(left, ct)) if False else np.minimum(ct, np.maximum(left, right))
    E[..., TOOTH_U] = E[..., TOOTH_L] = ct
    E[..., DARK] = cost(dark_p)

    # column windows from the polygon (expanded by the leash)
    m = int(math.ceil(leash)) + 4
    cols = np.where(inside.any(0))[0]
    top = np.full(W, -1); bot = np.full(W, -1)
    for x in cols:
        ys = np.where(inside[:, x])[0]; top[x] = ys[0]; bot[x] = ys[-1]
    yy = np.arange(H)[:, None]
    y0 = np.where(top >= 0, top - m, H)[None, :]; y1 = np.where(bot >= 0, bot + m, -1)[None, :]
    valid_col = top >= 0
    E[(yy < y0)[..., None] & np.ones(7, bool)] = BIG
    E[..., LIP_U] = np.where(yy < y0, 0.0, E[..., LIP_U])
    E[(yy > y1)[..., None] & np.ones(7, bool)] = BIG
    E[..., LIP_L] = np.where(yy > y1, 0.0, E[..., LIP_L])
    # LIP_U may only occur in the upper half of the window, LIP_L in the lower half
    mid = ((top + bot) // 2)[None, :]
    E[..., LIP_U] = np.where((yy > mid) & (yy >= y0), BIG, E[..., LIP_U])
    E[..., LIP_L] = np.where((yy < mid) & (yy <= y1), BIG, E[..., LIP_L])
    E[:, ~valid_col, :] = BIG; E[:, ~valid_col, DARK] = 0.0

    gn, vn = _edge_evidence(lab, inside)
    st = column_viterbi(E, gn, vn, cfg)
    seam = occlusal_seam(st, vn, cfg)
    if seam is not None:
        flags.append("occlusal_seam_used")
        st = column_viterbi(E, gn, vn, cfg, contact=seam)

    # parse columns
    nan = lambda: np.full(W, np.nan)
    out = {k: nan() for k in ("tooth_u_top", "inc_u", "inc_l", "tooth_l_bot", "gum_run", "gum_trusted_run", "lip_edge_u")}
    for x in cols:
        s = st[:, x]
        def run(k):
            ii = np.where(s == k)[0]; return (ii[0], ii[-1] + 1) if len(ii) else None
        r = run(TOOTH_U); g = run(GUM_U); l = run(LIP_U)
        out["lip_edge_u"][x] = l[1] if l else np.nan
        if r and r[1] - r[0] >= cfg.min_tooth_run:
            out["tooth_u_top"][x] = r[0]; out["inc_u"][x] = r[1]
        if g:
            ys = np.arange(g[0], g[1]); out["gum_run"][x] = len(ys); out["gum_trusted_run"][x] = float((sd[ys, x] > leash).sum())
        else:
            out["gum_run"][x] = 0; out["gum_trusted_run"][x] = 0
        rl = run(TOOTH_L)
        if rl and rl[1] - rl[0] >= cfg.min_tooth_run: out["inc_l"][x] = rl[0]; out["tooth_l_bot"][x] = rl[1]
    for k in ("tooth_u_top", "inc_u", "inc_l", "tooth_l_bot"): out[k] = _smooth(out[k], cfg.smooth_win)

    # ALG-25 per-column FGM visibility
    has_tooth = ~np.isnan(out["tooth_u_top"])
    obs = has_tooth & (out["gum_trusted_run"] >= cfg.min_gum_run) & separable
    cls = np.where(~has_tooth, "no_tooth", np.where(obs, "observed", np.where(out["gum_run"] > 0, "uncertain", "hidden_under_lip")))
    fgm_y = np.where(obs, out["tooth_u_top"], np.nan)

    # teeth: upper
    res = dict(ok=True, flags=flags, leash_px=leash, sigma_px=sigma, gmm_K=gmm["K"], roles={int(k): v for k, v in roles.items()},
               gum_lip_dprime=dp_gl, gum_lip_separable=bool(separable), states=st, columns=out, fgm_class=cls, fgm_y=fgm_y,
               sd=sd, polygon=poly)
    cols_t = np.where(has_tooth)[0]
    if len(cols_t) > 20:
        x_lo, x_hi = int(cols_t[0]), int(cols_t[-1])
        xm = float(midline_x) if midline_x is not None else 0.5 * (x_lo + x_hi)
        if midline_x is None: flags.append("midline_from_span_centre")
        band0 = np.where(has_tooth, out["tooth_u_top"] + 0.15 * (out["inc_u"] - out["tooth_u_top"]), 0)
        band1 = np.where(has_tooth, out["tooth_u_top"] + 0.85 * (out["inc_u"] - out["tooth_u_top"]), 0)
        # the lip may cut the crown: valley evidence is still read inside the visible crown only
        res["upper"] = segment_teeth(lab[..., 0], band0, band1, x_lo, x_hi, xm, cfg)
    has_l = ~np.isnan(out["inc_l"])
    cols_l = np.where(has_l)[0]
    if len(cols_l) > 20:
        x_lo, x_hi = int(cols_l[0]), int(cols_l[-1])
        xm = 0.5 * (x_lo + x_hi)
        b0 = np.where(has_l, out["inc_l"] + 2, 0); b1 = np.where(has_l, out["tooth_l_bot"] - 1, 0)
        res["lower"] = segment_teeth(lab[..., 0], b0, b1, x_lo, x_hi, xm, cfg)
        res["lower_midline_source"] = "span_centre_only"
    else:
        flags.append("no_lower_teeth_visible")
    return res


# ----------------------------------------------------------------------------------------------
# ALG-25 crown measurements per cell and ALG-27 hands
# ----------------------------------------------------------------------------------------------
def crown_height(res, x0, x1, cfg: EyesConfig | None = None):
    """Per-cell crown height in px as a Measurement. measured only where the FGM was observed."""
    cfg = cfg or EyesConfig()
    c = res["columns"]; xs = np.arange(int(round(x0)) + 1, int(round(x1)))
    if len(xs) < 5: return Measurement.missing("px", "cell too narrow")
    core = xs[len(xs) // 3: 2 * len(xs) // 3 + 1]
    inc = c["inc_u"][core]; top = c["tooth_u_top"][core]; cls = res["fgm_class"][core]
    if np.isnan(inc).all(): return Measurement.missing("px", "no tooth in cell")
    h = np.nanmedian(inc - top); sd = math.sqrt(2) * cfg.edge_sd_px
    if (cls == "observed").mean() >= 0.5:
        return Measurement(float(h), sd, "px", Status.MEASURED, "ALG-25 FGM observed beyond leash")
    if (cls == "hidden_under_lip").mean() >= 0.5:
        return Measurement(float(h), sd, "px", Status.CENSORED_LOWER, "ALG-25 crown continues under lip")
    return Measurement.missing("px", "gum/lip boundary within landmark uncertainty or colours not separable")


def fit_outline(res, x_mesial, x_distal, cls: str, cfg: EyesConfig | None = None, n=40):
    """ALG-27. Warp the class template onto the evidence for ONE visible tooth cell (image px).
    Returns dict(outline, iou, ok, notes). Cervical part is drawn only if the FGM was observed."""
    cfg = cfg or EyesConfig()
    c = res["columns"]; notes = []
    xa, xb = sorted([x_mesial, x_distal])
    xs = np.arange(int(math.ceil(xa)), int(math.floor(xb)) + 1)
    core = xs[len(xs) // 4: 3 * len(xs) // 4 + 1]
    if len(core) < 3: return dict(ok=False, notes=["cell too narrow"], outline=None)
    inc = c["inc_u"][xs]; top_v = c["tooth_u_top"][xs]
    if np.isnan(inc[len(inc) // 2]): return dict(ok=False, notes=["no tooth evidence"], outline=None)
    m = crown_height(res, xa, xb, cfg)
    if m.status is Status.NOT_OBSERVABLE: notes.append("top_edge_unreliable")
    y_top = float(np.nanmedian(top_v[len(xs) // 3:2 * len(xs) // 3 + 1]))
    if m.status is Status.CENSORED_LOWER: notes.append("cervical_part_hidden_under_lip_not_drawn")
    p = M.template(cls)
    errs = G.validate_params(p)
    if errs: return dict(ok=False, notes=errs, outline=None)
    xy = G.sample_outline(p, n)
    umin, umax = xy[:, 0].min(), xy[:, 0].max(); vmin, vmax = xy[:, 1].min(), xy[:, 1].max()
    un = (xy[:, 0] - umin) / (umax - umin); vn = (xy[:, 1] - vmin) / (vmax - vmin)
    x_img = x_distal + un * (x_mesial - x_distal)
    xi = np.clip(np.round(x_img).astype(int), 0, len(c["inc_u"]) - 1)
    inc_loc = np.where(np.isnan(c["inc_u"][xi]), np.nanmedian(inc), c["inc_u"][xi])
    # incisal-side vertices follow the detected edge; cervical-side vertices are anchored at the top line
    y_img = y_top + vn * (inc_loc - y_top)
    out = np.stack([x_img, y_img], 1)
    # IoU against the tooth state mask inside the cell columns
    from PIL import Image, ImageDraw
    Hh, Ww = res["states"].shape
    im = Image.new("L", (Ww, Hh), 0); ImageDraw.Draw(im).polygon([tuple(p_) for p_ in out], fill=1)
    om = np.asarray(im, bool)[:, int(xa):int(xb) + 1]
    tm = (res["states"] == TOOTH_U)[:, int(xa):int(xb) + 1]
    iou = float((om & tm).sum() / max((om | tm).sum(), 1))
    ok = iou >= cfg.min_iou and not G.self_intersects(out)
    if iou < cfg.min_iou: notes.append(f"iou_{iou:.2f}_below_{cfg.min_iou}")
    return dict(ok=bool(ok), outline=out, iou=iou, notes=notes, crown_height=m)


def arch_separation_report(res, tol_px: float = 2.0):
    """Constraint: upper tooth pixels must lie above lower tooth pixels in every column (no swap, no overlap)."""
    c = res["columns"]; bad = []
    for x in range(len(c["inc_u"])):
        iu, il = c["inc_u"][x], c["inc_l"][x]
        if not (np.isnan(iu) or np.isnan(il)) and iu > il + tol_px: bad.append(x)
    return dict(n_violating_columns=len(bad), ok=len(bad) == 0, columns=bad[:20])
