"""Select the seven boundaries by SHAPE, not by per-tooth range.

The papers give a width profile across the six anteriors, canine to canine: 8.0, 7.0, 9.0, 9.0, 7.0, 8.0 mm.
Normalised, that is a shape independent of scale, and it has two features a per-tooth check has not: the
sequence falls, rises, falls, rises, and it is mirror symmetric about the central contact. So the selection is
the seven boundaries whose six intervals best fit that shape under one scale, with symmetry as a term.

Rules fixed in advance:
  candidates   his contact-stroke clusters, plus at most two red/cyan fill-ins and only where a gap has no
               contact stroke at all.
  subset       any seven candidates in x order; intervals are the six gaps between them.
  k            least squares against the profile means, recomputed for each subset, so no scale is assumed.
  floor        no interval below the smallest tooth in the papers' table (6.5 mm) times that subset's own k.
  score        rms of (mm - profile) plus 0.5 times the mean left-right difference of the mirrored pairs.
"""
import os, sys, itertools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import from_strokes as FS
import measure_teeth as MT

PROFILE = np.array([8.0, 7.0, 9.0, 9.0, 7.0, 8.0])
SMALLEST = 6.5          # lateral, the smallest tooth in the papers' table
SIX_MM = 48.0           # the six anteriors on the papers' means
MIN_TOOTH_PX = 40.0     # below this a tooth is not measurable, so k has a floor
SYM_W = 0.5


def candidates(m):
    cols = np.where((m["blue"] | m["pen"]).any(axis=0))[0]
    d = np.diff(cols)
    inner = d[(d > 1) & (d <= 200)]
    tight = float(inner.min()) if inner.size else 8.0
    gap = max(4.0, 1.5 * tight)
    base = MT.cluster(cols, gap)
    fills = MT.marks(MT.prof(m["red"])) + MT.marks(MT.prof(m["cyan"]))
    out = list(base)
    added = 0
    if len(base) >= 2:
        med = float(np.median(np.diff(base)))
        for a, b in zip(base, base[1:]):
            if added >= 2:
                break
            if b - a <= 1.8 * med:
                continue
            inside = [x for x in fills if a + 20 < x < b - 20]
            if inside:
                out.append(min(inside, key=lambda x: abs(x - (a + b) / 2.0)))
                added += 1
    return MT.cluster(sorted(out), gap), len(base), added


def k_bounds(width_px):
    return (MIN_TOOTH_PX / SMALLEST, width_px / SIX_MM)


def score_subset(w, kb=None):
    w = np.asarray(w, float)
    k = float((w * PROFILE).sum() / (PROFILE ** 2).sum())
    if kb is not None and not (kb[0] <= k <= kb[1]):
        return None
    mm = w / k
    if mm.min() < SMALLEST:
        return None
    rms = float(np.sqrt(((mm - PROFILE) ** 2).mean()))
    sym = float(np.mean([abs(mm[0] - mm[5]), abs(mm[1] - mm[4]), abs(mm[2] - mm[3])]))
    return {"k": k, "mm": mm, "rms": rms, "sym": sym, "score": rms + SYM_W * sym}


def select(path):
    im = Image.open(path).convert("RGB")
    m = FS.stroke_masks(im)
    cand, n_contact, n_fill = candidates(m)
    kb = k_bounds(im.width)
    res = []
    for sub in itertools.combinations(range(len(cand)), 7):
        w = [cand[b] - cand[a] for a, b in zip(sub, sub[1:])]
        s = score_subset(w, kb)
        if s:
            res.append((s["score"], sub, s))
    out = {"path": os.path.basename(path), "n_candidates": len(cand),
           "n_contact": n_contact, "n_fill": n_fill, "candidates": [round(x) for x in cand]}
    if not res:
        out["error"] = "no seven-boundary subset survives the floor"
        out["n_subsets"] = 0
        return out
    res.sort(key=lambda t: t[0])
    best = res[0]
    within = sum(1 for t in res if t[0] <= 1.10 * best[0])
    out.update({"n_subsets": len(res), "best_score": round(best[0], 2),
                "within10": within,
                "boundaries": [round(cand[i]) for i in best[1]],
                "k": round(best[2]["k"], 2),
                "mm": [round(float(x), 2) for x in best[2]["mm"]],
                "rms": round(best[2]["rms"], 2), "sym": round(best[2]["sym"], 2)})
    return out


def select_partial(path, max_len=6):
    """Rule 4: when seven boundaries are not usable, fit the visible sub-sequence to the matching part of the
    profile and report how many of six were measured."""
    im = Image.open(path).convert("RGB")
    m = FS.stroke_masks(im)
    cand, n_contact, n_fill = candidates(m)
    kb = k_bounds(im.width)
    best = None
    for mlen in range(2, max_len + 1):
        for start in range(0, len(cand) - mlen):
            run = cand[start:start + mlen + 1]
            w = np.diff(np.asarray(run, float))
            if w.min() <= 0:
                continue
            for p0 in range(0, len(PROFILE) - mlen + 1):
                prof = PROFILE[p0:p0 + mlen]
                k = float((w * prof).sum() / (prof ** 2).sum())
                if not (kb[0] <= k <= kb[1]):
                    continue
                mm = w / k
                if mm.min() < SMALLEST:
                    continue
                rms = float(np.sqrt(((mm - prof) ** 2).mean()))
                key = (-mlen, rms)
                if best is None or key < best[0]:
                    best = (key, run, k, mm, rms, p0, mlen)
    out = {"path": os.path.basename(path), "n_candidates": len(cand), "n_contact": n_contact,
           "n_fill": n_fill, "candidates": [round(x) for x in cand]}
    if best is None:
        out["error"] = "no sub-sequence survives the floor"
        return out
    _, run, k, mm, rms, p0, mlen = best
    out.update({"measured": mlen, "profile_from": p0, "boundaries": [round(x) for x in run],
                "k": round(k, 2), "mm": [round(float(x), 2) for x in mm], "rms": round(rms, 2)})
    return out
