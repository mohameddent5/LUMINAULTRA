"""DSD_EXTRAS: anatomy-aware methods that sit on top of extras.py. numpy + scipy only.

STATUS: EXPERIMENTAL (EXP). Own constructions from standard geometry / statistics. NOT validated on
clinical data. The self-test checks the mathematics on simulation only. Every number marked ASM is an
assumed prior or threshold that must be replaced by calibration data.

  E. Arch unfolding       : a frontal photo foreshortens canines/premolars. Invert it with a Bayesian arch
                            model and get TRUE tooth widths / ratios with intervals (not "apparent" ones)
  F. Anatomy labelling    : label detected blobs as FDI teeth by monotone alignment (DP) against an
                            arch-projected template; handles missed teeth and spurious blobs
  G. Robust mirror line   : closed-form symmetry line from left/right landmark pairs (Huber IRLS) +
                            per-pair asymmetry residuals; gives the line for "mirror the good side"
  H. Smile-arc consonance : incisal-edge vs lower-lip curvature, class PROBABILITIES by bootstrap
  I. Tooth form           : superellipse exponent + aspect + taper -> square / ovoid / triangular
  J. Claim gating         : cant / angle significance test, and refusing mm claims the pixels can't back

Run:  python -m dentalkb.dsd_extras
"""
from __future__ import annotations
import math
import numpy as np
from scipy.optimize import least_squares
from scipy.stats import norm

try:                                              # reuse extras.py when packaged
    from .extras import achievable_tolerance_mm
except ImportError:                               # standalone fallback (same formula)
    def achievable_tolerance_mm(px_per_mm: float, sigma_px: float, k: float = 1.96) -> float:
        return k * math.sqrt(2) * sigma_px / px_per_mm

# =====================================================================================
# E. ARCH UNFOLDING
# Model: anterior arch = half-ellipse, x = a sin(phi), depth = b(1 - cos(phi)), seen orthographically
# from the front. A tooth's TRUE mesiodistal width is the ARC LENGTH between its two contact points;
# the photo gives only their x (mm from midline, scale from extras.fuse_scales).
# Unknowns: arch size a and depth ratio r = b/a  (priors ASM).  Latent: true boundary x.
# Generative: theta ~ prior, w ~ N(mu_w, sd_w) (population width prior ASM), x = h(w, theta).
# Posterior over theta by importance sampling with weight  p_w(g(x, theta)) * prod_k ds/dx(x_k)
# (Jacobian of arclength vs x). Result: weighted samples of the six (or more) true widths.
# =====================================================================================

class Arch:
    def __init__(self, a: float, b: float, n: int = 500):
        self.a, self.b = a, b
        self.phi = np.linspace(0, 1.5, n)                         # ~86 deg covers premolars
        ds = np.sqrt((a * np.cos(self.phi)) ** 2 + (b * np.sin(self.phi)) ** 2)
        self.s = np.r_[0, np.cumsum(0.5 * (ds[1:] + ds[:-1]) * np.diff(self.phi))]

    def s_of_x(self, x):                                           # signed, odd
        x = np.asarray(x, float)
        ph = np.arcsin(np.clip(np.abs(x) / self.a, 0, 1))
        return np.sign(x) * np.interp(ph, self.phi, self.s)

    def x_of_s(self, s):
        s = np.asarray(s, float)
        return np.sign(s) * self.a * np.sin(np.interp(np.abs(s), self.s, self.phi))

    def dsdx(self, x):
        ph = np.arcsin(np.clip(np.abs(np.asarray(x, float)) / self.a, 0, 0.999))
        return np.sqrt((self.a * np.cos(ph)) ** 2 + (self.b * np.sin(ph)) ** 2) / (self.a * np.cos(ph))


def _wq(x, w, q):
    i = np.argsort(x)
    c = np.cumsum(w[i]) / w.sum()
    return float(np.interp(q, c, np.asarray(x)[i]))


def unfold_widths(x_bounds, sd_x, mu_w, sd_w, n_draw: int = 3000, a_range=(20.0, 30.0),
                  depth_range=(0.5, 0.9), seed: int = 0) -> dict:
    """x_bounds: ascending contact-point x in mm from the midline (len K+1 for K teeth, midline = a boundary
    near 0). mu_w, sd_w: per-tooth prior true width (len K).  Returns weighted samples + 90% summaries."""
    rng = np.random.default_rng(seed)
    xo = np.asarray(x_bounds, float)
    mu_w, sd_w = np.asarray(mu_w, float), np.asarray(sd_w, float)
    K = len(xo) - 1
    W = np.zeros((n_draw, K)); lw = np.full(n_draw, -np.inf)
    for d in range(n_draw):
        a = rng.uniform(*a_range); r = rng.uniform(*depth_range)
        xt = xo + rng.normal(0, sd_x, len(xo))
        if np.any(np.abs(xt) > 0.97 * a):
            continue
        ar = Arch(a, a * r)
        w = np.diff(ar.s_of_x(xt))
        if np.any(w <= 0):
            continue
        W[d] = w
        lw[d] = float(norm.logpdf(w, mu_w, sd_w).sum() + np.log(ar.dsdx(xt)).sum())
    ok = np.isfinite(lw)
    if ok.sum() < 20:
        return {"status": "not_observable", "reason": "no arch draw is consistent with the contact points"}
    wt = np.exp(lw[ok] - lw[ok].max()); W = W[ok]
    ess = float(wt.sum() ** 2 / (wt ** 2).sum())
    med = [_wq(W[:, k], wt, .5) for k in range(K)]
    lo = [_wq(W[:, k], wt, .05) for k in range(K)]
    hi = [_wq(W[:, k], wt, .95) for k in range(K)]
    return {"status": "estimated", "median": med, "lo90": lo, "hi90": hi, "ess": ess,
            "naive_projected": list(np.diff(xo)), "_W": W, "_w": wt,
            "note": "conditional on the arch prior and width prior (ASM)"}


def ratio_summary(res: dict, num: int, den: int, window=None) -> dict:
    """Posterior of width[num]/width[den]; optionally P(ratio in window), e.g. golden-ish (0.55, 0.70)."""
    r = res["_W"][:, num] / res["_W"][:, den]; w = res["_w"]
    out = {"median": _wq(r, w, .5), "lo90": _wq(r, w, .05), "hi90": _wq(r, w, .95)}
    if window:
        out["p_in_window"] = float(w[(r >= window[0]) & (r <= window[1])].sum() / w.sum())
    return out


# =====================================================================================
# F. ANATOMY-CONSTRAINED TOOTH LABELLING (monotone alignment)
# Detectors give blobs (x_center, width) in mm from the midline; they miss teeth and hallucinate
# (reflections, restorations, gingival papillae). Build a TEMPLATE of what a frontal smile should show
# (FDI order, arch-projected widths, so canines are already foreshortened) and align detections to it with
# a Needleman-Wunsch DP:  match cost = 0.5 z_c^2 + 0.5 z_w^2 + log(sig_c sig_w),
# skipping a detection costs c_fp (spurious), skipping a template tooth costs c_miss (absent/unseen).
# A small grid over midline shift absorbs midline estimation error.   Large per-match z = anatomical
# anomaly worth showing the dentist (peg lateral, rotated canine, wrong blob).
# =====================================================================================

LABELS = ["15", "14", "13", "12", "11", "21", "22", "23", "24", "25"]            # patient-right -> left
TRUE_W = {"11": 8.6, "21": 8.6, "12": 6.6, "22": 6.6, "13": 7.6, "23": 7.6,
          "14": 7.0, "24": 7.0, "15": 6.5, "25": 6.5}                          # mm, ASM (Wheeler-like)


def template_projected(arch=(24.0, 0.7), labels=LABELS, true_w=TRUE_W):
    ar = Arch(arch[0], arch[0] * arch[1])
    w = np.array([true_w[l] for l in labels]); m = labels.index("21")
    sb = np.zeros(len(w) + 1)
    for k in range(m, len(w)):
        sb[k + 1] = sb[k] + w[k]
    for k in range(m - 1, -1, -1):
        sb[k] = sb[k + 1] - w[k]
    xb = ar.x_of_s(sb)
    cen = ar.x_of_s((sb[1:] + sb[:-1]) / 2)
    return cen, np.diff(xb)


def label_teeth(centers, widths, arch=(24.0, 0.7), sig_c=2.5, sig_w=0.9, c_miss=4.0, c_fp=5.0,
                shifts=np.arange(-2.0, 2.01, 0.5), labels=LABELS) -> dict:
    cen_t, wid_t = template_projected(arch, labels)
    order = np.argsort(centers)
    C = np.asarray(centers, float)[order]; Wd = np.asarray(widths, float)[order]
    N, M = len(C), len(labels)
    best = None
    for sh in shifts:
        mc = 0.5 * ((C[:, None] - sh - cen_t[None, :]) / sig_c) ** 2 \
            + 0.5 * ((Wd[:, None] - wid_t[None, :]) / sig_w) ** 2 + math.log(sig_c * sig_w)
        D = np.zeros((N + 1, M + 1)); B = np.zeros((N + 1, M + 1), int)
        D[:, 0] = np.arange(N + 1) * c_fp; B[1:, 0] = 1
        D[0, :] = np.arange(M + 1) * c_miss; B[0, 1:] = 2
        for i in range(1, N + 1):
            for j in range(1, M + 1):
                opts = (D[i - 1, j - 1] + mc[i - 1, j - 1], D[i - 1, j] + c_fp, D[i, j - 1] + c_miss)
                B[i, j] = int(np.argmin(opts)); D[i, j] = opts[B[i, j]]
        if best is None or D[N, M] < best[0]:
            best = (D[N, M], sh, B, mc)
    cost, sh, B, mc = best
    i, j = N, M; assign = {}; missing = []
    while i > 0 or j > 0:
        mv = B[i, j]
        if i > 0 and j > 0 and mv == 0:
            assign[int(order[i - 1])] = (labels[j - 1], float(math.sqrt(2 * (mc[i - 1, j - 1]
                                       - math.log(sig_c * sig_w)))))
            i -= 1; j -= 1
        elif i > 0 and (mv == 1 or j == 0):
            assign[int(order[i - 1])] = (None, None); i -= 1
        else:
            missing.append(labels[j - 1]); j -= 1
    return {"assignment": assign, "missing": missing[::-1], "cost": float(cost), "midline_shift_mm": float(sh)}


# =====================================================================================
# G. ROBUST MIRROR LINE FROM LANDMARK PAIRS
# For a perfectly symmetric face every difference d_i = L_i - R_i is parallel to the line's normal n.
# So n = principal eigenvector of sum w_i d_i d_i^T and the offset c = weighted mean of n.(L+R)/2.
# Huber IRLS keeps one asymmetric / mis-detected pair from tilting the line. Residual of pair i =
# |reflect(L_i) - R_i|: that is the asymmetry the dentist sees, per pair, in mm.
# =====================================================================================

def fit_mirror_line(L, R, iters: int = 8):
    L, R = np.asarray(L, float), np.asarray(R, float)
    D = L - R; M = (L + R) / 2; w = np.ones(len(L))
    for _ in range(iters):
        ev, V = np.linalg.eigh((D * w[:, None]).T @ D)
        n = V[:, -1]
        if n[0] < 0:
            n = -n
        c = float((w * (M @ n)).sum() / w.sum())
        res = np.linalg.norm(reflect(L, n, c) - R, axis=1)
        k = 1.5 * 1.4826 * np.median(np.abs(res - np.median(res))) + 1e-9
        w = np.where(res <= k, 1.0, k / np.maximum(res, 1e-12))
    return n, c


def reflect(P, n, c):
    P = np.asarray(P, float)
    return P - 2 * ((P @ n) - c)[:, None] * n


def asymmetry_mm(L, R, n, c) -> np.ndarray:
    return np.linalg.norm(reflect(L, n, c) - np.asarray(R, float), axis=1)


def line_tilt_deg(n) -> float:
    """tilt of the mirror line from vertical (normal pointing along +x means vertical line => 0)."""
    return math.degrees(math.atan2(n[1], n[0]))


# =====================================================================================
# H. SMILE-ARC CONSONANCE WITH CLASS PROBABILITIES
# Fit y = a x^2 + b x + c to incisal-edge points and to the lower-lip upper border (x from midline, y up).
# a is proportional to curvature at the midline. rho = a_inc / a_lip.
#   rho < 0 reverse | 0..0.4 flat | 0.4..0.75 partial | 0.75..1.35 consonant | > 1.35 excessive  (ASM)
# Parametric bootstrap over landmark noise gives P(class) instead of a brittle label.
# gap(x) = y_inc - y_lip: mean and coefficient of variation over the shared x range.
# =====================================================================================

_ARC_EDGES = (0.0, 0.4, 0.75, 1.35)
_ARC_NAMES = ("reverse", "flat", "partial", "consonant", "excessive")


def _arc_class(rho: float) -> str:
    return _ARC_NAMES[int(np.searchsorted(_ARC_EDGES, rho, side="right"))]


def smile_arc(inc_xy, lip_xy, sd_mm: float = 0.3, n_boot: int = 400, seed: int = 0) -> dict:
    rng = np.random.default_rng(seed)
    I, Lp = np.asarray(inc_xy, float), np.asarray(lip_xy, float)
    probs = dict.fromkeys(_ARC_NAMES, 0.0); rhos = []
    for _ in range(n_boot):
        ai = np.polyfit(I[:, 0], I[:, 1] + rng.normal(0, sd_mm, len(I)), 2)[0]
        al = np.polyfit(Lp[:, 0], Lp[:, 1] + rng.normal(0, sd_mm, len(Lp)), 2)[0]
        if al <= 1e-6:
            probs["reverse"] += 1; rhos.append(-1.0); continue
        rhos.append(ai / al); probs[_arc_class(ai / al)] += 1
    pi, pl = np.polyfit(I[:, 0], I[:, 1], 2), np.polyfit(Lp[:, 0], Lp[:, 1], 2)
    xs = np.linspace(max(I[:, 0].min(), Lp[:, 0].min()), min(I[:, 0].max(), Lp[:, 0].max()), 50)
    gap = np.polyval(pi, xs) - np.polyval(pl, xs)
    rho = pi[0] / pl[0] if pl[0] > 1e-6 else float("nan")
    return {"rho": float(rho), "class": _arc_class(rho) if rho == rho else "reverse",
            "p_class": {k: v / n_boot for k, v in probs.items()},
            "rho_ci90": (float(np.percentile(rhos, 5)), float(np.percentile(rhos, 95))),
            "gap_mean_mm": float(gap.mean()), "gap_cv": float(gap.std() / (abs(gap.mean()) + 1e-9))}


# =====================================================================================
# I. TOOTH FORM DESCRIPTOR
# Superellipse |x/a|^n + |y/b|^n = 1 fitted by least squares: n ~ 2 ovoid, n >= 3 squarish.
# taper = chord width at 85% of height / chord width at 15% (measured from the incisal edge, y up).
# aspect = height / width.  Label thresholds ASM:  taper < 0.62 triangular; taper >= 0.85 and n >= 2.8
# square; else ovoid.  Use as a descriptor for harmony with the face outline and neighbouring teeth.
# =====================================================================================

def fit_superellipse(pts) -> dict:
    P = np.asarray(pts, float)
    c0 = (P.min(0) + P.max(0)) / 2; r0 = (P.max(0) - P.min(0)) / 2

    def res(p):
        cx, cy, a, b, n = p
        u = np.abs((P[:, 0] - cx) / a) ** n + np.abs((P[:, 1] - cy) / b) ** n
        return u ** (1 / n) - 1.0
    s = least_squares(res, [c0[0], c0[1], r0[0], r0[1], 2.5],
                      bounds=([-np.inf, -np.inf, 1e-6, 1e-6, 1.0], [np.inf, np.inf, np.inf, np.inf, 10.0]))
    return {"a": s.x[2], "b": s.x[3], "n": s.x[4], "rms": float(np.sqrt(np.mean(s.fun ** 2)))}


def _chord(poly, y):
    xs = []
    for p, q in zip(poly, np.roll(poly, -1, axis=0)):
        if (p[1] - y) * (q[1] - y) < 0:
            xs.append(p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1]))
    return (max(xs) - min(xs)) if len(xs) >= 2 else float("nan")


def tooth_form(outline) -> dict:
    P = np.asarray(outline, float)
    y0, y1 = P[:, 1].min(), P[:, 1].max(); H = y1 - y0
    W = P[:, 0].max() - P[:, 0].min()
    taper = _chord(P, y1 - 0.85 * H) / _chord(P, y1 - 0.15 * H)
    fit = fit_superellipse(P)
    label = "triangular" if taper < 0.62 else ("square" if taper >= 0.85 and fit["n"] >= 2.8 else "ovoid")
    return {"aspect": H / W, "taper": float(taper), "n": float(fit["n"]), "label": label}


# =====================================================================================
# J. CLAIM GATING
# angle between two lines (e.g. incisal plane vs interpupillary line) with per-point sd sigma (same units
# as the coordinates): sd(theta_line) = sqrt(2) sigma / L.  Two-sided z-test against 0.  A "cant"
# is only reportable when it is significant AND big enough to matter (min_deg, ASM).
# can_claim: refuse a millimetre claim the pixel resolution cannot support (extras.D).
# =====================================================================================

def angle_diff_test(a1, a2, b1, b2, sigma: float, min_deg: float = 1.0) -> dict:
    def ang(p, q):
        d = np.asarray(q, float) - np.asarray(p, float)
        return math.atan2(d[1], d[0]), float(np.hypot(*d))
    t1, l1 = ang(a1, a2); t2, l2 = ang(b1, b2)
    sd = math.hypot(math.sqrt(2) * sigma / l1, math.sqrt(2) * sigma / l2)
    diff = (t1 - t2 + math.pi) % (2 * math.pi) - math.pi
    z = diff / sd
    return {"diff_deg": math.degrees(diff), "sd_deg": math.degrees(sd), "p": float(2 * norm.sf(abs(z))),
            "report_cant": bool(abs(z) > 1.96 and abs(math.degrees(diff)) >= min_deg)}


def can_claim(tol_mm: float, px_per_mm: float, sigma_px: float) -> bool:
    return achievable_tolerance_mm(px_per_mm, sigma_px) <= tol_mm


# =====================================================================================
# SELF-TEST (simulation only)
# =====================================================================================

def _superellipse(a, b, n, m=200):
    t = np.linspace(0, 2 * np.pi, m, endpoint=False)
    return np.c_[a * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / n),
                 b * np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / n)]


def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(11)
    # E. arch unfolding: truth drawn from the same priors; check coverage and that foreshortening is undone
    names = ["13", "12", "11", "21", "22", "23"]
    mu = np.array([7.6, 6.6, 8.6, 8.6, 6.6, 7.6]); sdw = np.full(6, 0.5)
    hit = tot = 0; err_u, err_n = [], []
    for k in range(60):
        a = rng.uniform(20, 30); r = rng.uniform(.5, .9); ar = Arch(a, a * r)
        w = mu + rng.normal(0, 0.5, 6)
        s = np.r_[-np.cumsum(w[:3][::-1])[::-1], 0.0, np.cumsum(w[3:])]       # midline between 11|21
        s = np.r_[-np.cumsum(w[:3][::-1])[::-1], 0.0, np.cumsum(w[3:])]
        xb = ar.x_of_s(s) + rng.normal(0, 0.15, 7)
        res = unfold_widths(xb, 0.15, mu, sdw, n_draw=800, seed=k)
        assert res["status"] == "estimated"
        for i in range(6):
            hit += res["lo90"][i] <= w[i] <= res["hi90"][i]; tot += 1
        err_u += [res["median"][0] - w[0], res["median"][5] - w[5]]
        err_n += [res["naive_projected"][0] - w[0], res["naive_projected"][5] - w[5]]
    cov = hit / tot
    rms_u, rms_n = float(np.sqrt(np.mean(np.square(err_u)))), float(np.sqrt(np.mean(np.square(err_n))))
    assert cov >= 0.82, cov
    assert rms_u < rms_n, (rms_u, rms_n)                                         # canines: unfolded beats raw
    # F. labelling with a missed lateral and a spurious blob
    acc = []
    for k in range(60):
        a = rng.uniform(22, 27); r = rng.uniform(.6, .8)
        cen_t, wid_t = template_projected((a, r))
        keep = [i for i in range(10) if i != 3]                                  # patient-right lateral (12) missed
        C = cen_t[keep] + rng.normal(0, .5, 9); Wd = wid_t[keep] + rng.normal(0, .35, 9)
        C = np.r_[C, -4.5]; Wd = np.r_[Wd, 1.8]                                  # spurious glint
        out = label_teeth(C, Wd)
        truth = [LABELS[i] for i in keep] + [None]
        got = [out["assignment"][i][0] for i in range(10)]
        acc.append(np.mean([g == t for g, t in zip(got, truth)]))
        assert "12" in out["missing"] or k > 0
    lab_acc = float(np.mean(acc)); assert lab_acc >= 0.85, lab_acc
    # G. mirror line under an asymmetric outlier pair
    ang = math.radians(4.0); n_true = np.array([math.cos(ang), math.sin(ang)]); c_true = 1.3
    P = rng.uniform(-1, 1, (7, 2)) * [10, 12]; t = np.array([-n_true[1], n_true[0]])
    Pm = P - ((P @ n_true) - c_true)[:, None] * n_true                           # points on the line
    off = rng.uniform(3, 14, 7)[:, None]
    Lp = Pm + off * n_true + rng.normal(0, .1, (7, 2)); Rp = Pm - off * n_true + rng.normal(0, .1, (7, 2))
    Rp[2] += [2.5, 1.0]                                                          # one genuinely asymmetric tooth
    n, c = fit_mirror_line(Lp, Rp)
    assert abs(line_tilt_deg(n) - 4.0) < 0.8 and abs(c - c_true) < 0.4
    assert asymmetry_mm(Lp, Rp, n, c).argmax() == 2
    # H. smile arc
    x = np.linspace(-20, 20, 12)
    lip = np.c_[x, 0.012 * x ** 2 - 2]
    for a_i, want in ((0.012, "consonant"), (0.002, "flat"), (-0.01, "reverse")):
        sa = smile_arc(np.c_[x, a_i * x ** 2], lip, sd_mm=0.2)
        assert sa["class"] == want and sa["p_class"][want] > 0.6, (want, sa)
    # I. tooth form
    sq = tooth_form(_superellipse(4.2, 5.2, 4.0)); ov = tooth_form(_superellipse(4.2, 5.2, 2.0))
    tri = tooth_form(np.array([[-4.5, 5], [4.5, 5], [1.7, -5], [-1.7, -5]]))
    assert sq["label"] == "square" and ov["label"] == "ovoid" and tri["label"] == "triangular", (sq, ov, tri)
    fe = fit_superellipse(_superellipse(4, 5, 3.0) + rng.normal(0, .03, (200, 2)))
    assert abs(fe["n"] - 3.0) < 0.4, fe
    # J. claim gating
    t0 = angle_diff_test((0, 0), (40, 0), (0, 0), (40, 0.1), sigma=0.2)
    t1 = angle_diff_test((0, 0), (40, 0), (0, 0), (40, 3.0), sigma=0.2)
    assert not t0["report_cant"] and t1["report_cant"]
    assert can_claim(0.2, 12.0, 1.0) is False and can_claim(0.2, 60.0, 1.0) is True
    if verbose:
        print(f"E unfold coverage {cov:.2f} (target .90); canine RMS error unfolded {rms_u:.2f} mm vs raw {rms_n:.2f} mm")
        print(f"F labelling accuracy {lab_acc:.2f} with 1 missed tooth + 1 spurious blob")
        print("G mirror line, H smile arc, I tooth form, J gating ok. Self-test passed.")


if __name__ == "__main__":
    selftest()
