"""EXTRAS: four methods added after the main package. Single file, numpy + scipy only.

STATUS: EXPERIMENTAL (label EXP). These are my own constructions assembled from standard statistical
tools. They are NOT from the dental literature and NOT validated on clinical data. The self-test
checks the mathematics on simulated data only. Every threshold is ASM.

  A. Conformal outline bands   : an error ribbon with a COVERAGE GUARANTEE instead of a Gaussian guess
  B. Scale fusion              : combine ruler / iris / other scale sources, and detect disagreement
  C. Multi-frame aggregation   : average frames without fooling yourself about precision
  D. Resolution requirement    : how many px/mm you need for a given millimetre tolerance

Run:  python -m dentalkb.extras      (runs the self-test)
"""
from __future__ import annotations
import math
import numpy as np
from scipy.stats import chi2

# =====================================================================================
# A. SPLIT-CONFORMAL OUTLINE BANDS
# Problem: a Gaussian sd ribbon is only right if the error model is right. It rarely is.
# Idea: use held-out annotated outlines to calibrate a multiplier q so that the band
#   B(v) = +/- q * (sigma_v + eps)   around the predicted outline
# contains the TRUE (annotator) outline with probability >= 1 - alpha, whatever the error law
# (marginal guarantee, requires calibration and future cases to be exchangeable, i.e. same
# camera, same segmenter version, same kind of patients).
# Score of calibration case i (truth boundary points t, dense predicted boundary samples p):
#   s_i = max_t  dist(t, pred) / (sigma_{p*(t)} + eps),  p*(t) = nearest predicted sample
# q = the ceil((n+1)(1-alpha))-th smallest s_i.   Band half-width at vertex v: q (sigma_v + eps).
# =====================================================================================

def _densify(poly: np.ndarray, sigma: np.ndarray | None, n: int = 400):
    """Resample a closed polyline to n points by arclength; sigma interpolated linearly."""
    P = np.asarray(poly, float)
    Q = np.vstack([P, P[:1]])
    seg = np.linalg.norm(np.diff(Q, axis=0), axis=1)
    s = np.r_[0, np.cumsum(seg)]
    u = np.linspace(0, s[-1], n, endpoint=False)
    xy = np.c_[np.interp(u, s, Q[:, 0]), np.interp(u, s, Q[:, 1])]
    sg = None
    if sigma is not None:
        sq = np.r_[np.asarray(sigma, float), np.asarray(sigma, float)[:1]]
        sg = np.interp(u, s, sq)
    return xy, sg


def conformal_score(pred: np.ndarray, sigma: np.ndarray, truth: np.ndarray, eps: float = 0.25) -> float:
    """Normalised worst-case distance from the true outline to the predicted one (one case)."""
    pd, sg = _densify(pred, sigma)
    td, _ = _densify(truth, None)
    d = np.linalg.norm(td[:, None, :] - pd[None, :, :], axis=2)
    j = d.argmin(axis=1)
    return float(np.max(d[np.arange(len(td)), j] / (sg[j] + eps)))


def conformal_quantile(scores, alpha: float = 0.1) -> float:
    s = np.sort(np.asarray(scores, float))
    n = len(s)
    k = math.ceil((n + 1) * (1 - alpha))
    if k > n:
        raise ValueError(f"need at least {math.ceil(1 / alpha - 1)} calibration outlines for alpha={alpha}")
    return float(s[k - 1])


def calibrate_bands(preds, sigmas, truths, alpha: float = 0.1, eps: float = 0.25) -> dict:
    """Fit q from calibration triples (pred outline, per-vertex sigma, annotator outline)."""
    sc = [conformal_score(p, s, t, eps) for p, s, t in zip(preds, sigmas, truths)]
    return {"q": conformal_quantile(sc, alpha), "alpha": alpha, "eps": eps, "n_cal": len(sc),
            "note": "valid only for data exchangeable with the calibration set"}


def band_halfwidths(sigma, cal: dict) -> np.ndarray:
    return cal["q"] * (np.asarray(sigma, float) + cal["eps"])


def truth_inside_band(pred, sigma, truth, cal: dict) -> bool:
    return conformal_score(pred, sigma, truth, cal["eps"]) <= cal["q"]


# =====================================================================================
# B. SCALE FUSION WITH A DISAGREEMENT TEST
# Several sources can give mm/px: a physical ruler (measured) and an iris prior (estimated).
# Combine in log space (a scale is multiplicative): weights 1/sigma_log^2, sigma_log = sd/value.
# Consistency: chi2 = sum ((ln s_i - ln s_fused)/sigma_i)^2, dof = n - 1.
# Sources sharing one error (e.g. several marks on one ruler) must be given the same `group`;
# within a group only the best source is used, so correlated information is not counted twice.
# Result status: 'measured' only if every fused source is measured, else 'estimated'.
# If sources disagree (p < p_min): if measured sources exist use ONLY them and flag the estimated
# ones as disagreeing; otherwise return 'inconsistent' with no number.
# =====================================================================================

def _wmean_log(items):
    w = np.array([1 / ((i["sd"] / i["value"]) ** 2) for i in items])  # delta method: sd(ln s) = sd/s
    x = np.array([math.log(i["value"]) for i in items])
    m = float((w * x).sum() / w.sum())
    sd = float(1 / math.sqrt(w.sum()))
    chi = float((w * (x - m) ** 2).sum())
    dof = len(items) - 1
    p = float(chi2.sf(chi, dof)) if dof > 0 else 1.0
    return m, sd, chi, dof, p


def fuse_scales(sources: list[dict], p_min: float = 0.01) -> dict:
    """sources: dicts {name, value (mm/px > 0), sd (> 0), kind 'measured'|'estimated', group (optional)}."""
    if not sources:
        return {"status": "not_observable", "reason": "no scale source"}
    for s in sources:
        if not (s["value"] > 0 and s["sd"] > 0 and s["kind"] in ("measured", "estimated")):
            raise ValueError(f"bad scale source {s.get('name')}")
    best: dict = {}
    for s in sources:
        g = s.get("group") or s["name"]
        if g not in best or s["sd"] / s["value"] < best[g]["sd"] / best[g]["value"]:
            best[g] = s
    items = list(best.values())
    m, sd, chi, dof, p = _wmean_log(items)
    out_ctx = {"chi2": chi, "dof": dof, "p": p, "used": [i["name"] for i in items]}
    if p >= p_min:
        kind = "measured" if all(i["kind"] == "measured" for i in items) else "estimated"
        return {"status": kind, "value": math.exp(m), "sd": math.exp(m) * sd, **out_ctx}
    meas = [i for i in items if i["kind"] == "measured"]
    if meas:
        m2, sd2, chi2_, dof2, p2 = _wmean_log(meas)
        if p2 >= p_min:
            return {"status": "measured", "value": math.exp(m2), "sd": math.exp(m2) * sd2,
                    "chi2": chi2_, "dof": dof2, "p": p2, "used": [i["name"] for i in meas],
                    "disagreeing_estimates": [i["name"] for i in items if i["kind"] == "estimated"]}
    return {"status": "inconsistent", "reason": "scale sources disagree beyond their stated uncertainty", **out_ctx}


# =====================================================================================
# C. MULTI-FRAME AGGREGATION (random-effects)
# Averaging N frames cuts landmark noise by ~sqrt(N) but NOT (i) frame-to-frame real variation
# (smile, head pose) and NOT (ii) a shared scale error. Model: x_i = mu + b_i + e_i,
# b_i ~ N(0, tau^2) frame effect, e_i ~ N(0, s_i^2) landmark noise.
# tau^2 by the DerSimonian-Laird moment estimator (a standard method; not re-verified here).
# Mean weights 1/(s_i^2 + tau^2). sd(mean) = 1/sqrt(sum w). Add the shared scale error AFTER averaging.
# Report both the CI for the patient's mean value and the wider predictive sd of one new frame.
# =====================================================================================

def aggregate_frames(x, s, shared_rel_sd: float = 0.0) -> dict:
    x, s = np.asarray(x, float), np.asarray(s, float)
    n = len(x)
    if n < 2:
        raise ValueError("need >= 2 frames; a single frame has no estimate of frame-to-frame variation")
    w0 = 1 / s ** 2
    mu0 = (w0 * x).sum() / w0.sum()
    Q = float((w0 * (x - mu0) ** 2).sum())
    c = w0.sum() - (w0 ** 2).sum() / w0.sum()
    tau2 = max(0.0, (Q - (n - 1)) / c)
    w = 1 / (s ** 2 + tau2)
    mu = float((w * x).sum() / w.sum())
    sd_mean = float(1 / math.sqrt(w.sum()))
    sd_total = math.sqrt(sd_mean ** 2 + (shared_rel_sd * mu) ** 2)
    return {"mean": mu, "sd_mean_random": sd_mean, "sd_mean_total": sd_total, "tau": math.sqrt(tau2),
            "sd_new_frame": math.sqrt(sd_total ** 2 + tau2), "n": n,
            "heterogeneity_p": float(chi2.sf(Q, n - 1))}


# =====================================================================================
# D. RESOLUTION REQUIREMENT
# A length is the distance between two landmarks, each with isotropic pixel sd sigma_px.
# sd_len_mm ~= sqrt(2) * sigma_px / ppm. For a 95% error of at most tol_mm: ppm >= k sqrt(2) sigma_px / tol.
# Use it to refuse a millimetre claim the image resolution cannot support.
# =====================================================================================

def required_px_per_mm(tol_mm: float, sigma_px: float, k: float = 1.96) -> float:
    return k * math.sqrt(2) * sigma_px / tol_mm


def achievable_tolerance_mm(px_per_mm: float, sigma_px: float, k: float = 1.96) -> float:
    return k * math.sqrt(2) * sigma_px / px_per_mm


# =====================================================================================
# SELF-TEST (simulation; checks the mathematics, not clinical usefulness)
# =====================================================================================

def _blob(rng, n=48, scale=1.0):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    r = scale * (1 + 0.15 * np.cos(2 * t))
    return np.c_[4.0 * r * np.cos(t), 5.0 * r * np.sin(t)]


def _make_case(rng, n=48):
    truth = _blob(rng, n)
    sigma = rng.uniform(0.1, 0.6, n)                               # reported per-vertex sd
    # heteroscedastic, deliberately NON-Gaussian errors (heavy tails): the guarantee must still hold
    noise = rng.standard_t(3, n) * sigma * 0.8
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    normal = np.c_[np.cos(t) / 4.0, np.sin(t) / 5.0]
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    return truth + normal * noise[:, None], sigma, truth


def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(7)
    # A. conformal coverage on heavy-tailed errors
    cal = [_make_case(rng) for _ in range(300)]
    c = calibrate_bands([a for a, _, _ in cal], [b for _, b, _ in cal], [t for _, _, t in cal], alpha=0.1)
    test = [_make_case(rng) for _ in range(600)]
    cover = np.mean([truth_inside_band(p, s, t, c) for p, s, t in test])
    assert cover >= 0.87, cover                       # target 0.90, finite-sample slack
    # a plain Gaussian +/- 1.96 sigma ribbon is NOT guaranteed on the same data:
    gauss = {"q": 1.96, "eps": 0.0}
    gcover = np.mean([truth_inside_band(p, s, t, gauss) for p, s, t in test])
    assert 0.0 <= gcover <= 1.0
    assert conformal_quantile(np.arange(1, 20), 0.1) == 18.0   # k = ceil(20*0.9) = 18
    try:
        conformal_quantile([1.0, 2.0], 0.05); raise AssertionError("must refuse tiny calibration sets")
    except ValueError:
        pass
    # B. scale fusion
    ruler = {"name": "ruler", "value": 0.080, "sd": 0.001, "kind": "measured"}
    iris = {"name": "iris", "value": 0.083, "sd": 0.006, "kind": "estimated"}
    f = fuse_scales([ruler, iris]); assert f["status"] == "estimated" and abs(f["value"] - 0.0800) < 0.0005
    far = {"name": "iris", "value": 0.110, "sd": 0.004, "kind": "estimated"}
    f = fuse_scales([ruler, far]); assert f["status"] == "measured" and f["disagreeing_estimates"] == ["iris"]
    assert fuse_scales([{"name": "a", "value": 0.08, "sd": 0.001, "kind": "estimated"},
                        {"name": "b", "value": 0.11, "sd": 0.001, "kind": "estimated"}])["status"] == "inconsistent"
    g1 = {"name": "mark1", "value": 0.0801, "sd": 0.001, "kind": "measured", "group": "ruler"}
    g2 = {"name": "mark2", "value": 0.0799, "sd": 0.001, "kind": "measured", "group": "ruler"}
    assert abs(fuse_scales([g1, g2])["sd"] - 0.001) < 1e-9          # shared error: no sqrt(2) gain
    assert fuse_scales([])["status"] == "not_observable"
    # C. frame aggregation: noise averages down, real frame variation does not
    mu, tau = 8.5, 0.30
    xs, ss = [], []
    for _ in range(12):
        ss.append(0.20); xs.append(mu + rng.normal(0, tau) + rng.normal(0, 0.20))
    a = aggregate_frames(xs, ss, shared_rel_sd=0.02)
    naive = 0.20 / math.sqrt(12)
    assert a["sd_mean_random"] > naive * 1.5                       # honest bar is wider than the naive one
    assert a["sd_mean_total"] > a["sd_mean_random"] and a["sd_new_frame"] > a["sd_mean_total"]
    try:
        aggregate_frames([8.0], [0.2]); raise AssertionError("single frame must be refused")
    except ValueError:
        pass
    # D. resolution
    assert abs(required_px_per_mm(0.5, 1.0) - 1.96 * math.sqrt(2) / 0.5) < 1e-12
    assert abs(achievable_tolerance_mm(required_px_per_mm(0.5, 1.0), 1.0) - 0.5) < 1e-12
    if verbose:
        print(f"A conformal coverage {cover:.3f} (target 0.90, q={c['q']:.2f}); gaussian-ribbon coverage {gcover:.3f}")
        print(f"B fusion ok; C sd(mean) honest {a['sd_mean_random']:.3f} vs naive {naive:.3f}, tau_hat {a['tau']:.3f} (true {tau})")
        print("D resolution ok. Self-test passed.")


if __name__ == "__main__":
    selftest()
