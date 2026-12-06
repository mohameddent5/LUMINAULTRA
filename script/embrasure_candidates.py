"""Boundary candidates from where his own strokes converge, not only from contact clusters.

shape_select.candidates() takes boundaries from clusters of near-vertical contact strokes, plus at most two
fill-ins and only in a gap that has no stroke at all. On smile3 his cyan and red run continuously across a 220 px
gap, so that rule cannot see a boundary there and central L has nowhere to end. The anatomical definition of a
contact is where the two strokes come together, so a candidate is also a local minimum of the vertical distance
between his cyan stroke and his red stroke. This script measures those minima and reports what they would do to
the selection. It changes no number on its own.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import shape_select as SS

PROFILE = SS.PROFILE


def profiles(im):
    m = SS.FS.stroke_masks(im)
    def prof(mask):
        ys = np.full(mask.shape[1], np.nan)
        for x in range(mask.shape[1]):
            c = np.where(mask[:, x])[0]
            if c.size:
                ys[x] = np.median(c)
        return ys
    return m, prof(m["cyan"]), prof(m["red"])


def gaps(cy, rd, min_drop_px=6.0, max_gap_px=90.0):
    """Local minima of (red - cyan), the places the two strokes converge: an embrasure."""
    d = rd - cy
    xs = [x for x in range(len(d)) if not (np.isnan(d[x]))]
    out = []
    for i in range(2, len(xs) - 2):
        x = xs[i]
        if not (xs[i] - xs[i - 1] == 1 and xs[i + 1] - xs[i] == 1):
            continue
        if d[x] > d[xs[i - 1]] or d[x] > d[xs[i + 1]]:
            continue
        # prominence against the nearest higher ground on each side within max_gap_px
        left = d[x]
        j = i - 1
        while j >= 0 and xs[i] - xs[j] <= max_gap_px:
            left = max(left, d[xs[j]]); j -= 1
        right = d[x]
        j = i + 1
        while j < len(xs) and xs[j] - xs[i] <= max_gap_px:
            right = max(right, d[xs[j]]); j += 1
        prom = min(left, right) - d[x]
        if prom >= min_drop_px:
            out.append((x, float(d[x]), float(prom)))
    # collapse minima closer than 12 px, keep the deeper one
    out.sort(key=lambda t: -t[2])
    kept = []
    for x, dv, pr in out:
        if all(abs(x - kx) > 12 for kx, _, _ in kept):
            kept.append((x, dv, pr))
    kept.sort()
    return kept


def run(path, extra=None):
    im = Image.open(path).convert("RGB")
    m, cy, rd = profiles(im)
    cand, nc, nf = SS.candidates(m)
    g = gaps(cy, rd)
    out = {"path": os.path.basename(path), "contact_candidates": [round(c) for c in cand],
           "n_contact": nc, "n_fill": nf,
           "embrasure_minima": [{"x": round(x), "gap_px": round(dv, 1), "prom_px": round(pr, 1)} for x, dv, pr in g]}
    return out, im, cand, g


if __name__ == "__main__":
    import json
    res = {}
    for name, p in (("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
                    ("wide", "/downloads/20261206_045504-33e2ed72.jpg"),
                    ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg"),
                    ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg")):
        r, _, _, _ = run(p)
        res[name] = r
        print("==", name, "contacts", r["n_contact"], "fill", r["n_fill"])
        print("   minima:", [(e["x"], e["gap_px"], e["prom_px"]) for e in r["embrasure_minima"]])
    json.dump(res, open("/tmp/embrasure.json", "w"), indent=1)
