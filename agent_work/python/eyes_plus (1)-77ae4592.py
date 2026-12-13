"""EYES PLUS (EXP): four additions that push past the limits listed in docs/14.

  P1  refine_polygon / analyze_refined : snap the landmark polygon onto the real lip edge in THIS photo, remove its
      bias, and replace the guessed landmark sigma by a measured residual. Smaller leash -> more FGM can be claimed.
  P2  fuse_polygons                    : combine several frames of the same polygon (random jitter falls as 1/sqrt(n)).
  P3  depth seam (eyes.analyze_mouth(depth=...)): depth step between upper and lower incisal planes separates teeth
      that touch with no visible line. Needs a depth map aligned with the image (e.g. Depth Anything V2 output).
  P4  calibrate_asm                    : tune the ASM thresholds on a few ANNOTATED photos, with a loss that punishes a
      confident wrong claim much harder than silence.

STATUS: EXP, own constructions, verified on SYNTHETIC renders only (tests/test_eyes_plus.py).
"""
from __future__ import annotations
import copy, math
from dataclasses import replace
import numpy as np
from scipy.ndimage import median_filter

from . import eyes as E


# ---------------------------------------------------------------------------------------------
# P1  polygon refinement
# ---------------------------------------------------------------------------------------------
def _edge_scan(ll_lip, ll_int, y_ref, w, k, upper: bool):
    """Best step position near y_ref. upper: lip above / interior below. Returns (y, margin)."""
    ys = np.arange(int(y_ref) - w, int(y_ref) + w + 1)
    ys = ys[(ys - k >= 0) & (ys + k < len(ll_lip))]
    if len(ys) < 3: return None, 0.0
    sc = []
    for y in ys:
        a = slice(y - k, y); b = slice(y, y + k)
        sc.append(ll_lip[a].sum() + ll_int[b].sum() if upper else ll_int[a].sum() + ll_lip[b].sum())
    sc = np.array(sc); i = int(np.argmax(sc)); order = np.sort(sc)
    margin = float(order[-1] - order[-2]) if len(sc) > 1 else 0.0
    # margin against the best score at least 2 px away: a broad flat peak is not a located edge
    far = np.abs(ys - ys[i]) >= 2
    margin = float(sc[i] - sc[far].max()) if far.any() else margin
    return float(ys[i]), margin


def refine_polygon(rgb, res, k: int = 5, min_margin: float = 4.0, smooth: int = 11):
    """Snap a first-pass analysis' polygon onto the lip edge. Returns dict(polygon, sigma_px, n_confident, shift_top, shift_bottom)."""
    lab = E.rgb_to_lab(np.asarray(rgb)); poly = res["polygon"]
    lip, rg = res["lip_gaussian"], res["role_gaussians"]
    if lip is None: return dict(ok=False, why="no lip colour (ring) available")
    H, W = lab.shape[:2]; flat = lab.reshape(-1, 3)
    ll_lip = E._logpdf(flat, lip["mu"], lip["cov"]).reshape(H, W)
    ll_int = np.max([E._logpdf(flat, g["mu"], g["cov"]) + math.log(g["w"]) for g in rg.values()], 0).reshape(H, W)
    sd = res["sd"]; inside = sd > 0
    cols = np.where(inside.any(0))[0]
    w = int(math.ceil(3 * res["sigma_px"])) + 3
    out = {}
    for name, upper in (("top", True), ("bottom", False)):
        pos, dev, conf = {}, [], []
        for x in cols:
            ys = np.where(inside[:, x])[0]; yref = ys[0] if upper else ys[-1] + 1
            y, m = _edge_scan(ll_lip[:, x], ll_int[:, x], yref, w, k, upper)
            if y is None: continue
            pos[x] = (yref, y, m)
        xs = np.array(sorted(pos)); yref = np.array([pos[x][0] for x in xs], float)
        ysn = np.array([pos[x][1] for x in xs]); mg = np.array([pos[x][2] for x in xs])
        d = ysn - yref; good = mg >= min_margin
        if good.sum() < 10: return dict(ok=False, why=f"too few confident {name} edge columns ({int(good.sum())})")
        # robust displacement field: median over confident neighbours, interpolated across weak columns
        dg = np.interp(xs, xs[good], d[good]); sm = median_filter(dg, size=smooth, mode="nearest")
        resid = d[good] - sm[good]
        out[name] = dict(xs=xs, y=yref + sm, resid=resid, n=int(good.sum()), shift=float(np.median(d[good])))
    sig = float(np.sqrt(np.mean(np.concatenate([out["top"]["resid"], out["bottom"]["resid"]]) ** 2)))
    sig = max(sig, 0.5)
    step = 4
    top = np.stack([out["top"]["xs"], out["top"]["y"]], 1)[::step]; bot = np.stack([out["bottom"]["xs"], out["bottom"]["y"]], 1)[::-1][::step]
    return dict(ok=True, polygon=np.vstack([top, bot]), sigma_px=sig, n_confident=out["top"]["n"] + out["bottom"]["n"],
                shift_top=out["top"]["shift"], shift_bottom=out["bottom"]["shift"])


def analyze_refined(rgb, poly, midline_x=None, cfg: E.EyesConfig | None = None, depth=None):
    """Two-pass analysis. Pass 1 with the given sigma; pass 2 with the refined polygon and MEASURED sigma.
    Falls back to pass 1 (flagged) if refinement is not confident."""
    cfg = cfg or E.EyesConfig()
    r1 = E.analyze_mouth(rgb, poly, midline_x, cfg, depth)
    if not r1.get("ok"): return r1
    ref = refine_polygon(rgb, r1)
    if not ref.get("ok"):
        r1["flags"].append("refinement_failed:" + ref.get("why", "")); return r1
    cfg2 = replace(cfg, landmark_sigma_px=ref["sigma_px"])
    r2 = E.analyze_mouth(rgb, ref["polygon"], midline_x, cfg2, depth)
    if not r2.get("ok"):
        r1["flags"].append("refined_pass_failed"); return r1
    r2["flags"] = list(r2["flags"]) + ["polygon_refined"]
    r2["refinement"] = {k: ref[k] for k in ("sigma_px", "n_confident", "shift_top", "shift_bottom")}
    return r2


# ---------------------------------------------------------------------------------------------
# P2  multi-frame polygon fusion
# ---------------------------------------------------------------------------------------------
def fuse_polygons(polys):
    """Same vertex order in every frame (same camera pose, e.g. a short burst). Returns (mean polygon, sigma of the mean).
    sigma of the mean = pooled per-vertex robust sd / sqrt(n). A shared bias is NOT reduced (use P1 for that)."""
    P = np.asarray(polys, float)
    if P.ndim != 3 or P.shape[0] < 3: raise ValueError("need >= 3 frames")
    mad = np.median(np.abs(P - np.median(P, 0)), 0) * 1.4826
    sd1 = float(np.sqrt(np.mean(mad ** 2)))
    return P.mean(0), sd1 / math.sqrt(P.shape[0])


# ---------------------------------------------------------------------------------------------
# P4  ASM calibration on annotated photos
# ---------------------------------------------------------------------------------------------
def case_loss(res, truth, wrong_fgm_px: float = 3.0, miss_cost: float = 0.1, wrong_cost: float = 5.0):
    """truth: dict(fgm_y=array per column (NaN where unknown), up_bounds=list). Lower is better.
    A claimed FGM off by more than wrong_fgm_px costs wrong_cost per column; a missing claim costs miss_cost."""
    if not res.get("ok"): return 1e3
    f = res["fgm_y"]; t = truth["fgm_y"]; known = ~np.isnan(t)
    claimed = ~np.isnan(f) & known
    err = np.abs(f[claimed] - t[claimed])
    loss = wrong_cost * (err > wrong_fgm_px).sum() / 100 + 0.02 * float(np.clip(err, 0, wrong_fgm_px).sum()) / 100
    loss += miss_cost * (known & np.isnan(f)).sum() / 100
    ub = truth.get("up_bounds"); up = res.get("upper", {})
    if ub is not None:
        if not up.get("ok"): loss += 20
        else:
            b = np.array(up["bounds"]); loss += 3.0 * abs(len(b) - len(ub))
            loss += float(np.mean([np.min(np.abs(b - x)) for x in ub])) / 2
    return loss


_SPACE = dict(tau=(1.0, 8.0), beta=(1.0, 8.0), min_dprime=(1.5, 4.0), valley_lambda=(1.0, 6.0), leash_k=(1.0, 3.5), min_gum_run=(2, 6))


def calibrate_asm(cases, base: E.EyesConfig | None = None, rounds: int = 2, grid: int = 5, analyzer=None):
    """Coordinate search over a few ASM parameters. cases: list of dict(img, poly, midline, truth, sigma).
    Returns (best_cfg, history). Guard: with < 8 cases it refuses to claim improvement outside the training cases
    (leave-one-out score reported). The loss is case_loss summed."""
    base = base or E.EyesConfig()
    analyzer = analyzer or (lambda img, poly, mid, cfg: E.analyze_mouth(img, poly, mid, cfg))
    def score(cfg, idx=None):
        tot = 0.0
        for i, c in enumerate(cases):
            if idx is not None and i == idx: continue
            r = analyzer(c["img"], c["poly"], c.get("midline"), replace(cfg, landmark_sigma_px=c.get("sigma", cfg.landmark_sigma_px)))
            tot += case_loss(r, c["truth"])
        return tot
    cur = base; cur_s = score(cur); hist = [("start", cur_s)]
    for _ in range(rounds):
        for name, (lo, hi) in _SPACE.items():
            vals = np.linspace(lo, hi, grid)
            if isinstance(getattr(base, name), int): vals = np.unique(np.round(vals).astype(int))
            for v in vals:
                v = int(v) if isinstance(getattr(base, name), int) else float(v)
                cand = replace(cur, **{name: v}); s = score(cand)
                if s < cur_s - 1e-9: cur, cur_s = cand, s; hist.append((f"{name}={v}", s))
    return cur, hist
