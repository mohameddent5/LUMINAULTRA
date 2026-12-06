"""Measure the teeth that are actually bounded, not the six that were hoped for.

Rules fixed in advance, no per-frame search:
  boundary   = a cluster of his contact strokes, plus any break or step in his red incisal stroke, plus any
               break or step in his cyan gingival stroke. Cluster gap = 1.5 x the median nearest-neighbour
               distance between raw contact-stroke columns (self-calibrating, same formula every frame).
  central    = the boundary nearest his drawn midline where a midline exists (smile_annotated only), otherwise
               the boundary nearest the midpoint of the boundary set, and labelled as such.
  teeth      = intervals between adjacent boundaries, counted outward from the central, up to three each side.
  k          = one least-squares fit against the papers' means over the teeth that exist, and the report says
               how many of six that is.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import from_strokes as FS

PAPER = FS.PAPER
SIX = FS.SIX


def prof(mask):
    ys = np.full(mask.shape[1], np.nan)
    for x in range(mask.shape[1]):
        c = np.where(mask[:, x])[0]
        if c.size:
            ys[x] = np.median(c)
    return ys


def stroke_changes(p, jump=20.0, gap=20, collapse=40):
    out = []
    xs = np.where(~np.isnan(p))[0]
    for a, b in zip(xs, xs[1:]):
        if b - a >= gap:
            out.append((a + b) / 2.0)
    for x in range(15, len(p) - 15):
        if np.isnan(p[x]):
            continue
        l, r = p[x - 15:x], p[x + 1:x + 16]
        if np.isnan(l).all() or np.isnan(r).all():
            continue
        if abs(np.nanmedian(r) - np.nanmedian(l)) >= jump:
            out.append(float(x))
    out.sort()
    keep = []
    for x in out:
        if not keep or x - keep[-1] > collapse:
            keep.append(x)
    return keep


def cluster(xs, gap):
    xs = sorted(xs)
    if not xs:
        return []
    g = [[xs[0]]]
    for x in xs[1:]:
        if x - g[-1][-1] <= gap:
            g[-1].append(x)
        else:
            g.append([x])
    return [float(np.mean(v)) for v in g]


def measure(path, midline=None):
    im = Image.open(path).convert("RGB")
    m = FS.stroke_masks(im)
    contacts = m["blue"] | m["pen"]
    cols = np.where(contacts.any(axis=0))[0]
    if cols.size < 4:
        return {"path": os.path.basename(path), "error": "too few contact strokes"}
    nn = np.median(np.diff(cols)[np.diff(cols) > 0]) if cols.size > 1 else 10.0
    gap = float(np.clip(1.5 * nn, 12, 90))
    b_contacts = cluster(cols, gap)
    b_red = stroke_changes(prof(m["red"]))
    b_cyan = stroke_changes(prof(m["cyan"]))
    allb = cluster(b_contacts + b_red + b_cyan, gap)
    central = min(allb, key=lambda x: abs(x - midline)) if midline else float(np.mean([allb[0], allb[-1]]))
    i = int(np.argmin([abs(x - central) for x in allb]))
    left = [allb[j] for j in range(i, -1, -1)][:4]
    right = [allb[j] for j in range(i, len(allb))][:4]
    widths, classes = [], []
    for a, b in zip(left, left[1:]):
        widths.append(a - b); classes.append("central" if len(classes) == 0 else ("lateral" if len(classes) == 1 else "canine"))
    for a, b in zip(right, right[1:]):
        widths.append(b - a); classes.append("central" if len(classes) == 1 else ("lateral" if len(classes) == 2 else "canine"))
    # pair up as left-then-right in the order central, central, lateral, lateral, canine, canine
    order = sorted(range(len(widths)), key=lambda j: (0 if classes[j] == "central" else 1 if classes[j] == "lateral" else 2, j))
    means = np.array([(PAPER[classes[j]][0] + PAPER[classes[j]][1]) / 2.0 for j in order])
    w = np.array([widths[j] for j in order], float)
    k = float((w * means).sum() / (means ** 2).sum())
    mm = w / k
    inside = [PAPER[classes[j]][0] <= v <= PAPER[classes[j]][1] for j, v in zip(order, mm)]
    return {"path": os.path.basename(path), "gap": round(gap, 1), "n_contacts": len(b_contacts),
            "n_red": len(b_red), "n_cyan": len(b_cyan), "n_all": len(allb), "central": round(central, 1),
            "measured": len(widths), "k": round(k, 2), "mm": [round(float(x), 2) for x in mm],
            "classes": [classes[j] for j in order], "inside": int(sum(inside)),
            "resid": [round(float(x), 2) for x in (mm - means)]}
