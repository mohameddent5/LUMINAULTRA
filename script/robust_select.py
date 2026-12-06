"""Robust selection: a tooth that fits badly must not move the choice of another tooth.

Plain least squares over six terms lets one bad tooth drag the others: on smile3 it pulled central R to 8.02
when a candidate at 9.17 was present. The fix is a robust loss, not a cross-frame prior, because in production
there is one frame. Two robust scores are reported beside the plain one:
  trim1     drop the single worst tooth residual, keep the other five
  huber     Huber loss with delta 0.5 mm on the same residuals
Both keep the same symmetry term, so only the residual treatment changes.
"""
import os, sys, itertools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import shape_select as SS

PROFILE = SS.PROFILE
SYM_W = SS.SYM_W
SMALLEST = SS.SMALLEST


def scores(mm):
    r = np.abs(np.asarray(mm, float) - PROFILE)
    plain = float(np.sqrt((r ** 2).mean()))
    trim = float(np.sqrt((np.sort(r)[:5] ** 2).mean()))
    d = 0.5
    hub = float(np.mean(np.where(r <= d, 0.5 * r ** 2, d * (r - 0.5 * d))))
    sym = float(np.mean([abs(mm[0] - mm[5]), abs(mm[1] - mm[4]), abs(mm[2] - mm[3])]))
    return {"plain": plain + SYM_W * sym, "trim1": trim + SYM_W * sym, "huber": hub + SYM_W * sym,
            "rms": plain, "sym": sym}


def run(path):
    im = Image.open(path).convert("RGB")
    m = SS.FS.stroke_masks(im)
    cand, nc, nf = SS.candidates(m)
    kb = SS.k_bounds(im.width)
    best = {k: None for k in ("plain", "trim1", "huber")}
    counts = {k: 0 for k in ("plain", "trim1", "huber")}
    allsc = {k: [] for k in ("plain", "trim1", "huber")}
    for sub in itertools.combinations(range(len(cand)), 7):
        w = np.array([cand[b] - cand[a] for a, b in zip(sub, sub[1:])], float)
        k = float((w * PROFILE).sum() / (PROFILE ** 2).sum())
        if not (kb[0] <= k <= kb[1]):
            continue
        mm = w / k
        if mm.min() < SMALLEST:
            continue
        s = scores(mm)
        for key in best:
            allsc[key].append(s[key])
            if best[key] is None or s[key] < best[key][0]:
                best[key] = (s[key], sub, k, mm, s)
    out = {"path": os.path.basename(path), "n_candidates": len(cand), "n_contact": nc, "n_fill": nf,
           "candidates": [round(x) for x in cand]}
    for key in best:
        b = best[key]
        if b is None:
            out[key] = None
            continue
        sc, sub, k, mm, s = b
        within = sum(1 for v in allsc[key] if v <= 1.10 * sc)
        out[key] = {"score": round(sc, 3), "rms": round(s["rms"], 2), "sym": round(s["sym"], 2),
                    "boundaries": [round(cand[i]) for i in sub], "k": round(k, 2),
                    "mm": [round(float(x), 2) for x in mm], "within10": within,
                    "centralR": round(float(mm[3]), 2)}
    out["n_subsets"] = len(allsc["plain"])
    return out
