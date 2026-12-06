"""Measure from his strokes only. No mask, no band, no detector anywhere in this path.

He draws the contacts on every photograph he sends, in a consistent convention: blue and black bracket one
embrasure, cyan is the free gingival margin, red is the incisal edge. His widths repeat to 0.6 percent across
frames; his heights do not repeat. So his strokes are the input, not a scored output.

Everything below is pixels until the single scale k is fitted, and k is fitted once per frame against the
papers' per-tooth ranges, which is the settled singular scale route.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

import annotation_reader as AR

# papers: mesiodistal mm, central / lateral / canine (Nature 2018, Perez 2019 - docs/crown-height-validation.md)
PAPER = {"central": (8.5, 9.5), "lateral": (6.5, 7.5), "canine": (7.5, 8.5)}
SIX = ["canine", "lateral", "central", "central", "lateral", "canine"]   # left to right


def stroke_masks(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    cyan, blue, red, pen = AR.masks(a)
    return {"cyan": cyan, "blue": blue, "red": red, "pen": pen}


def stroke_width(mask):
    """Median stroke thickness in px, from the runs along the rows that contain the stroke."""
    if not mask.any():
        return 0.0
    runs = []
    for y in range(mask.shape[0]):
        row = mask[y]
        if not row.any():
            continue
        d = np.diff(np.concatenate(([0], row.view(np.int8), [0])))
        for s, e in zip(np.where(d == 1)[0], np.where(d == -1)[0]):
            runs.append(e - s)
    return float(np.median(runs)) if runs else 0.0


def boundaries(m, gap):
    """Cluster contact strokes into embrasure boundaries. Two strokes bracketing one embrasure sit
    1.3-1.8 mm apart, so a gap of a few stroke widths merges them and nothing else."""
    if not m.any():
        return []
    cols = np.where(m.any(axis=0))[0]
    groups = [[cols[0]]]
    for x in cols[1:]:
        if x - groups[-1][-1] <= gap:
            groups[-1].append(x)
        else:
            groups.append([x])
    return [float(np.mean(g)) for g in groups]


def central_index(b):
    """The central contact is the boundary whose two neighbours are the two widest intervals: the centrals."""
    best, bi = -1, None
    for i in range(1, len(b) - 1):
        v = (b[i] - b[i - 1]) + (b[i + 1] - b[i])
        if v > best:
            best, bi = v, i
    return bi


def six_widths(b, i):
    if i is None or i - 3 < 0 or i + 3 >= len(b):
        return None, None
    w = [b[j + 1] - b[j] for j in range(i - 3, i + 3)]
    return w, b[i]


def fit_k(w):
    """Least squares k for w_px = k * paper_mean, and the residual per tooth in mm."""
    means = np.array([(PAPER[t][0] + PAPER[t][1]) / 2.0 for t in SIX])
    w = np.asarray(w, float)
    k = float((w * means).sum() / (means ** 2).sum())
    mm = w / k
    res = mm - means
    inside = [PAPER[t][0] <= m <= PAPER[t][1] for t, m in zip(SIX, mm)]
    return k, mm, res, inside


def measure(path):
    im = Image.open(path).convert("RGB")
    m = stroke_masks(im)
    sw = max(stroke_width(m["blue"]), stroke_width(m["pen"]), 1.0)
    gap = 3.0 * sw
    b = boundaries(m["blue"] | m["pen"], gap)
    i = central_index(b)
    w, centre = six_widths(b, i)
    out = {"path": os.path.basename(path), "stroke_px": round(sw, 1), "gap_px": round(gap, 1),
           "boundaries": [round(x, 1) for x in b], "central": centre}
    if w is None:
        out["error"] = "not enough boundaries either side of the central contact (%d found)" % len(b)
        return out
    k, mm, res, inside = fit_k(w)
    out.update({"widths_px": [round(x, 1) for x in w], "k": round(k, 2),
                "widths_mm": [round(x, 2) for x in mm], "resid_mm": [round(x, 2) for x in res],
                "inside": inside, "n_inside": int(sum(inside))})
    return out


def crown_heights(path, b):
    """Crown height per interval from his cyan (free gingival margin) to his red (incisal edge).

    His cyan is the free gingival margin, a median 0.81 mm (smile_annotated) to 1.20 mm (full face) CORONAL to
    the cervical margin, so this under-reads true crown height by that offset and is reported with it.
    """
    im = Image.open(path).convert("RGB")
    m = stroke_masks(im)
    if not (m["cyan"].any() and m["red"].any()):
        return None
    if len(b) < 2:
        return None
    hs = []
    for x0, x1 in zip(b, b[1:]):
        lo, hi = int(round(x0)) + 6, int(round(x1)) - 6
        if hi - lo < 10:
            hs.append(None); continue
        c = m["cyan"][:, lo:hi]; r = m["red"][:, lo:hi]
        if not c.any() or not r.any():
            hs.append(None); continue
        yc = float(np.median(np.where(c)[0])); yr = float(np.median(np.where(r)[0]))
        hs.append(round(yr - yc, 1))
    return hs
