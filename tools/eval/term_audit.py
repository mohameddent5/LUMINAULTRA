"""Silent-term audit: catches the four bug shapes from the overnight session before they ship.
  1. param pinned at a bound        -> check_bounds
  2. term fed an empty input        -> audit_terms (output unchanged when the term's weight changes)
  3. residual clipped / saturated   -> saturation
  4. detector silently finds nothing-> detection_rate / constant_output
Generic: pass your own scoring function. Nothing here knows about teeth."""
import numpy as np


def audit_terms(fn, params, scales=(0.5, 2.0), tol=1e-9):
    """fn(params:dict)->array/number. For each numeric param, rescale it and see whether the output moves.
    Returns {name: max abs change}. A change of ~0 means the term contributes nothing on this input."""
    base = np.asarray(fn(dict(params)), float)
    out = {}
    for k, v in params.items():
        if not isinstance(v, (int, float)) or isinstance(v, bool):
            continue
        ch = 0.0
        for s in scales:
            q = dict(params); q[k] = v * s if v else s
            ch = max(ch, float(np.max(np.abs(np.asarray(fn(q), float) - base))))
        out[k] = ch
    return {k: (c, "INERT" if c <= tol else "ok") for k, c in out.items()}


def check_bounds(params, bounds, rel=0.01):
    """Flag params within rel*(range) of a bound."""
    flags = {}
    for k, (lo, hi) in bounds.items():
        if k in params:
            r = (hi - lo) * rel
            if params[k] <= lo + r: flags[k] = f"pinned at lower bound {lo}"
            elif params[k] >= hi - r: flags[k] = f"pinned at upper bound {hi}"
    return flags


def check_bounds_batch(param_list, bounds, frac_warn=0.5):
    """A param pinned on >= frac_warn of photos is a bug, not a fit."""
    n, hits = len(param_list), {}
    for p in param_list:
        for k in check_bounds(p, bounds): hits[k] = hits.get(k, 0) + 1
    return {k: f"{c}/{n} photos pinned" + (" (BUG)" if c / n >= frac_warn else "") for k, c in hits.items()}


def saturation(residuals, clip):
    """Share of residuals at/above the clip: if large, the optimiser sees them as identical."""
    r = np.abs(np.asarray(residuals, float))
    return float((r >= clip).mean()) if r.size else float("nan")


def constant_output(values, tol=1e-9):
    v = np.asarray(values, float)
    return bool(v.size > 1 and np.ptp(v) <= tol)


def detection_rate(detections):
    """detections: list of results, None/empty = nothing found. Returns share found and indices of misses."""
    miss = [i for i, d in enumerate(detections) if d is None or (hasattr(d, '__len__') and len(d) == 0)]
    return 1 - len(miss) / max(1, len(detections)), miss
