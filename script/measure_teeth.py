"""Measure the teeth that are bounded, with the boundary set chosen by a rule fixed in advance.

Boundary set:
  1. his contact strokes, clustered. The cluster gap is 1.5 times the tightest inter-stroke separation in that
     frame, because two strokes bracketing one embrasure are the closest pair he draws; that is self-calibrating
     and needs no search.
  2. a red or cyan mark may fill a gap only where no contact boundary exists, the interval is wider than 1.8
     times the frame's median interval, and the mark lies inside it. Nothing else is added.
Class assignment: by counting outward from the central contact where his drawn midline is available; otherwise
by iterating three times between the class of each interval and one least-squares k, which is a fixed algorithm,
not a search over boundary sets.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import from_strokes as FS

MEAN = {"central": 9.0, "lateral": 7.0, "canine": 8.0}
RANGE = FS.PAPER


def prof(mask):
    ys = np.full(mask.shape[1], np.nan)
    for x in range(mask.shape[1]):
        c = np.where(mask[:, x])[0]
        if c.size:
            ys[x] = np.median(c)
    return ys


def marks(p, jump=20.0, gap=20, collapse=40):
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
    g = [[xs[0]]]
    for x in xs[1:]:
        if x - g[-1][-1] <= gap:
            g[-1].append(x)
        else:
            g.append([x])
    return [float(np.mean(v)) for v in g]


def boundaries(im, m):
    cols = np.where((m["blue"] | m["pen"]).any(axis=0))[0]
    d = np.diff(cols)
    inner = d[(d > 1) & (d <= 200)]
    tight = float(inner.min()) if inner.size else 8.0
    gap = max(4.0, 1.5 * tight)
    b = cluster(cols, gap)
    fills = marks(prof(m["red"])) + marks(prof(m["cyan"]))
    if len(b) >= 2:
        med = float(np.median(np.diff(b)))
        out = list(b)
        for a, c in zip(b, b[1:]):
            if c - a <= 1.8 * med:
                continue
            inside = [x for x in fills if a + 20 < x < c - 20]
            if inside:
                out.append(min(inside, key=lambda x: abs(x - (a + c) / 2.0)))
        b = cluster(sorted(out), gap)
    return b, gap, len(cols)


def classify_iter(w, rounds=3):
    k = float(max(w)) / MEAN["central"]
    cls = None
    for _ in range(rounds):
        cls = [min(MEAN, key=lambda c: abs(x / k - MEAN[c])) for x in w]
        num = sum(x * MEAN[c] for x, c in zip(w, cls))
        den = sum(MEAN[c] ** 2 for c in cls)
        k = num / den
    return k, cls


def measure(path, midline=None):
    im = Image.open(path).convert("RGB")
    m = FS.stroke_masks(im)
    b, gap, ncols = boundaries(im, m)
    if len(b) < 2:
        return {"path": os.path.basename(path), "error": "fewer than two boundaries"}
    w = np.diff(np.asarray(b))
    k, cls = classify_iter(list(w))
    mm = w / k
    if midline is not None:
        i = int(np.argmin([abs(x - midline) for x in b]))
        order, cls = [], []
        for j in range(i, 0, -1):
            order.append(j - 1)
        for j in range(i, len(b) - 1):
            order.append(j)
        for n, j in enumerate(order):
            side_step = abs(j - i) + (1 if j >= i else 0)
            cls.append("central" if side_step <= 1 else ("lateral" if side_step == 2 else "canine"))
        w = np.array([w[j] for j in order], float)
        means = np.array([MEAN[c] for c in cls])
        k = float((w * means).sum() / (means ** 2).sum())
        mm = w / k
    inside = [RANGE[c][0] <= v <= RANGE[c][1] for c, v in zip(cls, mm)]
    return {"path": os.path.basename(path), "gap": round(gap, 1), "n_boundaries": len(b),
            "boundaries": [round(x) for x in b], "teeth": len(mm), "k": round(k, 2),
            "mm": [round(float(x), 2) for x in mm], "classes": cls, "inside": int(sum(inside)),
            "resid": [round(float(v - MEAN[c]), 2) for c, v in zip(cls, mm)]}
