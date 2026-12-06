"""Leave-one-out selection: each boundary is scored by how well the other five predict it.

Same enumeration and same symmetry term as robust_select.py. The difference is the residual: for each tooth i
the scale k is refitted from the other five teeth alone, k_minus_i, and the residual is the distance between
that tooth's measured width and what the rest of the set predicts for it, |w_i - k_minus_i * P_i| / k_minus_i in
millimetres. A boundary that only fits because it drags the others pays for it here, which is the failure
central R showed under plain least squares on smile3.
"""
import os, sys, itertools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import shape_select as SS

PROFILE = SS.PROFILE
SYM_W = SS.SYM_W
SMALLEST = SS.SMALLEST


def loo_mm(w):
    w = np.asarray(w, float)
    r = []
    for i in range(6):
        keep = [j for j in range(6) if j != i]
        k = float((w[keep] * PROFILE[keep]).sum() / (PROFILE[keep] ** 2).sum())
        r.append(abs(w[i] / k - PROFILE[i]))
    return np.array(r)


def scores(mm, w):
    r = np.abs(np.asarray(mm, float) - PROFILE)
    plain = float(np.sqrt((r ** 2).mean()))
    trim = float(np.sqrt((np.sort(r)[:5] ** 2).mean()))
    d = 0.5
    hub = float(np.mean(np.where(r <= d, 0.5 * r ** 2, d * (r - 0.5 * d))))
    lr = loo_mm(w)
    loo = float(np.sqrt((lr ** 2).mean()))
    sym = float(np.mean([abs(mm[0] - mm[5]), abs(mm[1] - mm[4]), abs(mm[2] - mm[3])]))
    return {"plain": plain + SYM_W * sym, "trim1": trim + SYM_W * sym, "huber": hub + SYM_W * sym,
            "loo": loo + SYM_W * sym, "rms": plain, "loo_rms": loo, "sym": sym, "loo_r": lr}


def run(path):
    im = Image.open(path).convert("RGB")
    m = SS.FS.stroke_masks(im)
    cand, nc, nf = SS.candidates(m)
    kb = SS.k_bounds(im.width)
    keys = ("plain", "trim1", "huber", "loo")
    best = {k: None for k in keys}
    allsc = {k: [] for k in keys}
    subs = []
    for sub in itertools.combinations(range(len(cand)), 7):
        w = np.array([cand[b] - cand[a] for a, b in zip(sub, sub[1:])], float)
        k = float((w * PROFILE).sum() / (PROFILE ** 2).sum())
        if not (kb[0] <= k <= kb[1]):
            continue
        mm = w / k
        if mm.min() < SMALLEST:
            continue
        s = scores(mm, w)
        subs.append({"sub": sub, "k": k, "mm": mm, "s": s})
        for key in keys:
            allsc[key].append(s[key])
            if best[key] is None or s[key] < best[key][0]:
                best[key] = (s[key], sub, k, mm, s)
    out = {"path": os.path.basename(path), "n_candidates": len(cand), "n_subsets": len(subs),
           "candidates": [round(x) for x in cand]}
    for key in keys:
        b = best[key]
        if b is None:
            out[key] = None
            continue
        sc, sub, k, mm, s = b
        out[key] = {"score": round(sc, 3), "rms": round(s["rms"], 2), "loo_rms": round(s["loo_rms"], 2),
                    "loo_r": [round(float(x), 2) for x in s["loo_r"]],
                    "boundaries": [round(cand[i]) for i in sub], "k": round(k, 2),
                    "mm": [round(float(x), 2) for x in mm], "centralR": round(float(mm[3]), 2),
                    "within10": sum(1 for v in allsc[key] if v <= 1.10 * sc)}
    # every subset whose central R sits near 9.2 mm, with all four scores
    near = []
    for e in subs:
        if 9.05 <= e["mm"][3] <= 9.35:
            near.append({"mm": [round(float(x), 2) for x in e["mm"]],
                         "plain": round(e["s"]["plain"], 2), "loo": round(e["s"]["loo"], 2),
                         "trim1": round(e["s"]["trim1"], 2), "huber": round(e["s"]["huber"], 2),
                         "centralL": round(float(e["mm"][2]), 2)})
    near.sort(key=lambda z: z["loo"])
    out["centralR_near_92"] = near[:6]
    return out


if __name__ == "__main__":
    import json
    frames = {"smile3": "/downloads/smile3_annotated-067fb4df.jpg",
              "wide": "/downloads/20261206_045504-33e2ed72.jpg"}
    res = {n: run(p) for n, p in frames.items()}
    json.dump(res, open("/tmp/loo.json", "w"), indent=1)
    for n, r in res.items():
        print("==", n, "candidates", r["n_candidates"], "subsets", r["n_subsets"])
        for key in ("plain", "trim1", "huber", "loo"):
            b = r[key]
            if b is None:
                print("  %-6s none" % key); continue
            print("  %-6s score %.2f rms %.2f loo %.2f k %.2f centralR %.2f  mm %s"
                  % (key, b["score"], b["rms"], b["loo_rms"], b["k"], b["centralR"], b["mm"]))
        print("  near 9.2 central R, best by loo:")
        for e in r["centralR_near_92"]:
            print("   ", e)
