"""EYES ROBUST (EXP): code aimed at the limits left in docs/14 (real-photo conditions, optimistic sigma, overfitting,
single-frame noise, and "why did it refuse?").

  Q1 normalize_photo      : remove specular glare and large-scale illumination before colour roles are learned.
  Q2 split_half_sigma     : a DATA-DRIVEN floor for the landmark sd (replaces the guessed 0.5 px floor).
  Q3 fuse_results         : combine analyses of several frames column by column; claim an FGM only with agreement.
  Q4 capture_advisor      : turn refusals into concrete retake instructions (the cheapest cure for a thin gum band).
  Q5 cv_calibrate         : k-fold calibration that returns the tuned config ONLY if it beats the default on held-out cases.
  analyze_robust          : Q1 + Q2 + eyes_plus refinement in one call.

NOT fixed, by physics: gum and lip of equal colour with a gum band thinner than the measured sigma. That stays "not
observable" and Q4 says how to get a photo that can show it.
STATUS: EXP, verified on SYNTHETIC renders only (tests/test_eyes_robust.py).
"""
from __future__ import annotations
import math
from dataclasses import replace
import numpy as np
from scipy.ndimage import gaussian_filter, median_filter, binary_dilation

from . import eyes as E, eyes_plus as P
from .measurement import Measurement, Status


# ---------------------------------------------------------------------------------------------
# Q1  photometric normalisation
# ---------------------------------------------------------------------------------------------
def normalize_photo(rgb, poly=None, glare_L_pct: float = 99.0, glare_chroma: float = 12.0, glare_contrast: float = 15.0, flatten_sigma_frac: float = 0.25):
    """Returns (rgb_uint8, info). 1) Specular glare: pixels in the top (100-glare_L_pct) percent of L with low chroma
    are replaced by the median of their non-glare neighbours. 2) Illumination: L is divided by a very smooth
    estimate of itself (retinex style) computed inside the polygon bounding box and rescaled to keep the mean.
    Chromaticity (a, b) is untouched, so the colour roles are not shifted. Everything ASM."""
    img = np.asarray(rgb).astype(np.uint8); lab = E.rgb_to_lab(img); L = lab[..., 0].copy()
    H, W = L.shape
    chroma = np.hypot(lab[..., 1], lab[..., 2])
    thr = np.percentile(L, glare_L_pct)
    local = median_filter(L, size=31)                          # a highlight stands out from its own surroundings
    glare = binary_dilation((L >= thr) & (chroma < glare_chroma) & (L > 85) & (L - local > glare_contrast), iterations=2)
    info = dict(glare_px=int(glare.sum()))
    out = img.astype(float)
    if glare.any():
        for c in range(3):
            ch = out[..., c]; filled = np.where(glare, np.nan, ch)
            for _ in range(6):                                    # iterative neighbourhood fill
                med = median_filter(np.nan_to_num(filled, nan=-1.0), size=5)
                nanm = np.isnan(filled)
                filled = np.where(nanm & (med >= 0), med, filled)
            out[..., c] = np.where(np.isnan(filled), ch, filled)
    # large-scale flatten on L only: ratio form, clipped so it can never create contrast
    lab2 = E.rgb_to_lab(np.clip(out, 0, 255).astype(np.uint8))
    if poly is not None:
        x0, x1 = int(np.min(poly[:, 0])), int(np.max(poly[:, 0])); sig = max(flatten_sigma_frac * (x1 - x0), 5.0)
    else:
        sig = flatten_sigma_frac * W
    L2 = lab2[..., 0]; base = gaussian_filter(L2, sig) + 1e-3
    gain = np.clip(L2.mean() / base, 0.7, 1.4)
    info["gain_range"] = (float(gain.min()), float(gain.max()))
    # apply gain as a multiplicative change of the linear-ish channel values (keeps hue)
    out = np.clip(out * gain[..., None], 0, 255)
    return out.astype(np.uint8), info


# ---------------------------------------------------------------------------------------------
# Q2  split-half sigma floor
# ---------------------------------------------------------------------------------------------
def split_half_sigma(rgb, res, k: int = 5, min_margin: float = 4.0):
    """Refine the polygon twice, once from even columns and once from odd columns (blocks of 3 so neighbours
    are not shared). The two displacement fields should agree; their RMS difference / sqrt(2) estimates how
    far a single refinement can be from the truth when the noise is independent between halves. Returns px or None."""
    blk = lambda x, p: ((x // 3) % 2) == p
    a = P.refine_polygon(rgb, res, k, min_margin, col_filter=lambda x: blk(x, 0), sigma_floor=0.0)
    b = P.refine_polygon(rgb, res, k, min_margin, col_filter=lambda x: blk(x, 1), sigma_floor=0.0)
    if not (a.get("ok") and b.get("ok")): return None
    d = []
    for key in ("field_top", "field_bottom"):
        xa, ya = a[key]; xb, yb = b[key]
        lo, hi = max(xa.min(), xb.min()), min(xa.max(), xb.max())
        xs = np.arange(int(lo), int(hi) + 1)
        d.append(np.interp(xs, xa, ya) - np.interp(xs, xb, yb))
    d = np.concatenate(d)
    return float(np.sqrt(np.mean(d ** 2)) / math.sqrt(2))


SPLIT_HALF_INFLATE = 2.0   # ASM: on synthetic data the true edge error was 1.7 to 1.8 times the split-half estimate


def analyze_robust(rgb, poly, midline_x=None, cfg: E.EyesConfig | None = None, depth=None, normalize=True):
    """Normalise photo, run pass 1, estimate the sigma floor by split-half, then refined pass 2."""
    cfg = cfg or E.EyesConfig()
    img = np.asarray(rgb); info = {}
    if normalize: img, info = normalize_photo(img, poly)
    r1 = E.analyze_mouth(img, poly, midline_x, cfg, depth)
    if not r1.get("ok"): r1["photo_info"] = info; return r1
    floor = split_half_sigma(img, r1)
    if floor is None: floor = 1.0                                # cannot measure: stay conservative
    floor = max(SPLIT_HALF_INFLATE * floor, 0.5)   # split-half misses the error the two halves share (see docs)
    res = P.analyze_refined(img, poly, midline_x, cfg, depth, sigma_floor=floor)
    res["photo_info"] = info; res["sigma_floor_px"] = floor
    return res


# ---------------------------------------------------------------------------------------------
# Q3  multi-frame result fusion
# ---------------------------------------------------------------------------------------------
def fuse_results(results, min_frac: float = 0.6, max_spread_px: float = 2.0, agree_frac: float = 0.8):
    """Column-wise fusion of FGM claims over registered frames. A column is `observed` if at least min_frac of frames
    observed it and their spread (MAD*1.48) is at most max_spread_px; value = median, sd = max(1 px, spread)/sqrt(n_obs)
    (frames share their bias, so this is a floor, not a guarantee). Disagreement is reported, never averaged away."""
    R = [r for r in results if r.get("ok")]
    if len(R) < 3: raise ValueError("need >= 3 successful frames")
    F = np.stack([r["fgm_y"] for r in R]); n = len(R)
    obs = ~np.isnan(F); frac = obs.mean(0)
    import warnings
    with np.errstate(all="ignore"), warnings.catch_warnings():
        warnings.simplefilter("ignore")
        med = np.nanmedian(F, 0); mad = np.nanmedian(np.abs(F - med), 0) * 1.4826
    near = np.nansum(np.where(obs, np.abs(F - med) <= max_spread_px, False), 0) / np.maximum(obs.sum(0), 1)
    ok = (frac >= min_frac) & (np.nan_to_num(mad, nan=BIGSPREAD) <= max_spread_px) & (near >= agree_frac)
    fused = np.where(ok, med, np.nan)
    sd = np.where(ok, np.maximum(1.0, np.nan_to_num(mad)) / np.sqrt(np.maximum(obs.sum(0), 1)), np.nan)
    disagree = (frac >= min_frac) & ~ok
    return dict(fgm_y=fused, fgm_sd=sd, frac_observed=frac, disagree=disagree, n_frames=n)


BIGSPREAD = 1e9


# ---------------------------------------------------------------------------------------------
# Q4  capture advisor
# ---------------------------------------------------------------------------------------------
def capture_advisor(res):
    """Plain-language reasons and concrete retake instructions from an analysis result. Never invents a finding."""
    tips = []
    if not res.get("ok"):
        return [dict(code="analysis_failed", why=res.get("why", ""), do="Retake with the whole mouth in frame and the lips parted.")]
    cls = np.asarray(res["fgm_class"]); has = cls != "no_tooth"; nt = max(int(has.sum()), 1)
    fr = lambda name: float((cls == name).sum()) / nt
    if "gum_lip_not_separable" in res["flags"]:
        tips.append(dict(code="gum_lip_not_separable", why="Gum and lip are almost the same colour in this photo, so the gum line cannot be told from the lip edge.",
                         do="Retake with a lip retractor or cheek retractor, or dry the lips and gum and use diffuse white light."))
    if fr("hidden_under_lip") > 0.5:
        tips.append(dict(code="gum_hidden", why=f"{fr('hidden_under_lip'):.0%} of the visible crown columns end under the upper lip: crown height is a lower bound only.",
                         do="Ask the patient for a wider, held smile, or use a retractor, to expose the gingival margin."))
    if fr("uncertain") > 0.3 and "gum_lip_not_separable" not in res["flags"]:
        tips.append(dict(code="gum_band_thin", why="The visible gum band is thinner than the landmark uncertainty over much of the arch.",
                         do="Hold the camera still and level, use a short burst of frames (fuse_results), or raise the lip slightly."))
    if "sigma_from_asm_fraction" in res["flags"]:
        tips.append(dict(code="sigma_guessed", why="Landmark uncertainty was not measured.", do="Run analyze_robust, or give per-frame polygons to estimate_landmark_sigma."))
    if "midline_from_span_centre" in res["flags"]:
        tips.append(dict(code="midline_guessed", why="No facial midline was supplied; the centre of the visible teeth was used.", do="Pass the facial midline from the face landmarks."))
    if "no_lower_teeth_visible" in res["flags"]:
        tips.append(dict(code="no_lower_teeth", why="No lower teeth were found.", do="Fine for upper-arch DSD; lower-arch statements are unavailable."))
    info = res.get("photo_info") or {}
    if info.get("glare_px", 0) > 200:
        tips.append(dict(code="glare", why=f"{info['glare_px']} glare pixels were removed.", do="Reduce flash glare (cross-polarised light or tilt the camera) if teeth edges look wrong."))
    return tips


# ---------------------------------------------------------------------------------------------
# Q5  cross-validated calibration
# ---------------------------------------------------------------------------------------------
def cv_calibrate(cases, base: E.EyesConfig | None = None, k: int = 3, rounds: int = 1, grid: int = 3, analyzer=None):
    """k-fold. For each fold tune on the others, score on the held-out cases; compare with the untuned base on the same
    held-out cases. If the tuned configs do not beat base on held-out loss overall, return base (no overfitting gift).
    Final config = tuned on all cases. Returns dict(cfg, accepted, heldout_base, heldout_tuned)."""
    base = base or E.EyesConfig()
    analyzer = analyzer or (lambda img, poly, mid, cfg: E.analyze_mouth(img, poly, mid, cfg))
    n = len(cases)
    if n < k or n < 4: raise ValueError("need at least 4 cases and k <= n")
    idx = np.arange(n); folds = [idx[i::k] for i in range(k)]
    lb = lt = 0.0
    sc = lambda cfg, cs: sum(P.case_loss(analyzer(c["img"], c["poly"], c.get("midline"), replace(cfg, landmark_sigma_px=c.get("sigma", cfg.landmark_sigma_px))), c["truth"]) for c in cs)
    for f in folds:
        train = [cases[i] for i in idx if i not in f]; test = [cases[i] for i in f]
        cfg, _ = P.calibrate_asm(train, base, rounds=rounds, grid=grid, analyzer=analyzer)
        lb += sc(base, test); lt += sc(cfg, test)
    accepted = lt < lb - 1e-9
    final = P.calibrate_asm(cases, base, rounds=rounds, grid=grid, analyzer=analyzer)[0] if accepted else base
    return dict(cfg=final, accepted=bool(accepted), heldout_base=float(lb), heldout_tuned=float(lt))
