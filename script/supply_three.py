"""Three-source candidate supply: contact clusters, incisal/gingival marks, shadow peaks.

The current rule takes his contact clusters and allows at most two red/cyan fill-ins, and only in a gap longer than
1.8x the median. This reports what each source supplies on its own and what the merged set does to the selection,
because the bottleneck is supply and not scoring: on smile3 his strokes run continuously across a 220 px gap, so the
cluster rule offers no boundary there and no loss function can choose one that was never offered.

The shadow is a CANDIDATE GENERATOR here and never a mover; snapping stays closed (docs/shape-selection.md).
"""
import os, sys, itertools, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import shape_select as SS, measure_teeth as MT, snap as SN

PROFILE = SS.PROFILE; SMALLEST = SS.SMALLEST; SYM_W = SS.SYM_W


def cluster(xs, gap):
    return MT.cluster(sorted(xs), gap)


def sources(im):
    m = SS.FS.stroke_masks(im)
    cols = np.where((m["blue"] | m["pen"]).any(axis=0))[0]
    d = np.diff(cols)
    inner = d[(d > 1) & (d <= 200)]
    tight = float(inner.min()) if inner.size else 8.0
    gap = max(4.0, 1.5 * tight)
    contacts = list(MT.cluster(cols, gap))
    red = list(MT.marks(MT.prof(m["red"])))
    cyan = list(MT.marks(MT.prof(m["cyan"])))
    return m, contacts, red, cyan, gap


def merge(contacts, red, cyan, shadow, tol=12.0):
    out = []
    for x in sorted([float(v) for v in list(contacts) + list(red) + list(cyan) + list(shadow)]):
        if not out or x - out[-1] > tol:
            out.append(x)
    return out


def best(cands, width_px):
    kb = SS.k_bounds(width_px)
    profsq = float((PROFILE ** 2).sum())
    best_plain = None
    n = 0
    for sub in itertools.combinations(range(len(cands)), 7):
        w = np.array([cands[b] - cands[a] for a, b in zip(sub, sub[1:])], float)
        k = float((w * PROFILE).sum() / profsq)
        if not (kb[0] <= k <= kb[1]):
            continue
        mm = w / k
        if mm.min() < SMALLEST:
            continue
        n += 1
        r = np.abs(mm - PROFILE)
        sym = float(np.mean([abs(mm[0] - mm[5]), abs(mm[1] - mm[4]), abs(mm[2] - mm[3])]))
        sc = float(np.sqrt((r ** 2).mean())) + SYM_W * sym
        if best_plain is None or sc < best_plain[0]:
            best_plain = (sc, [cands[i] for i in sub], k, [round(float(v), 2) for v in mm])
    return n, best_plain


if __name__ == "__main__":
    out = {}
    for name, path in (("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg"),
                       ("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
                       ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg"),
                       ("wide", "/downloads/20261206_045504-33e2ed72.jpg")):
        im = Image.open(path).convert("RGB")
        m, contacts, red, cyan, gap = sources(im)
        try:
            pk = [p["x"] if isinstance(p, dict) else p[0] for p in (SN.peaks(path) or [])]
        except Exception as e:
            pk = []
        merged = merge(contacts, red, cyan, pk)
        n, bp = best(merged, im.width)
        out[name] = {"contacts": len(contacts), "red_marks": len(red), "cyan_marks": len(cyan),
                     "shadow_peaks": len(pk), "merged": len(merged), "subsets": n,
                     "best": None if bp is None else {"score": round(bp[0], 2), "k": round(bp[2], 2), "mm": bp[3]}}
        print("%-16s contacts %2d red %2d cyan %2d shadow %2d merged %2d subsets %4d best %s"
              % (name, len(contacts), len(red), len(cyan), len(pk), len(merged), n,
                 "none" if bp is None else "%.2f k %.2f %s" % (bp[0], bp[2], bp[3])))
    json.dump(out, open("/tmp/supply3.json", "w"), indent=1)
