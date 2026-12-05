"""Offline test: split an app outline at a local vertical-gradient maximum.

  python3 tools/eval/local_edge_split_test.py CAPTURE.json TRUTH.json PHOTO.jpg PLATE [RATIO ...]

A split needs a column inside the outline (22% margin from each edge) whose mean |d/dx| over the row band is
a local maximum within +-15 px and exceeds RATIO x the median gradient in +-40 px around it. Scale-free: no
row-wide percentile and no per-plate constant. Nothing is removed, so false can only rise.
"""
import json, sys
import numpy as np
from PIL import Image

OUTLINE = 'rgba(148, 163, 184, 0.7)'
MARGIN = 0.22


def borders_of(teeth):
    raw = sorted([t[0] for t in teeth] + [t[1] for t in teeth])
    mg = []
    for x in raw:
        if mg and x - mg[-1][-1] <= 12:
            mg[-1].append(x)
        else:
            mg.append([x])
    return [round(sum(g) / len(g)) for g in mg]


def score(tr, bd):
    return (sum(1 for t in tr if any(abs(t - b) <= 12 for b in bd)),
            sum(1 for t in tr if any(abs(t - b) <= 20 for b in bd)),
            sum(1 for b in bd if not any(abs(t - b) <= 20 for t in tr)))


cap = json.load(open(sys.argv[1])); truth = json.load(open(sys.argv[2]))
plate = sys.argv[4]; ratios = [float(v) for v in sys.argv[5:]] or [2.0]
gray = np.asarray(Image.open(sys.argv[3]).convert('L'), dtype=float)

teeth, ys = [], []
for q in cap['paths']:
    if q['c'] != OUTLINE:
        continue
    xs = [v[0] for v in q['p']]; yy = [v[1] for v in q['p']]
    e = (round(min(xs)), round(max(xs)))
    if e not in teeth:
        teeth.append(e); ys += [min(yy), max(yy)]
teeth.sort()
tr = truth[plate]['truth']
b0 = borders_of(teeth); h0 = score(tr, b0)
print('%-5s baseline borders %s hits12 %d/%d hits20 %d false %d' % (plate, b0, h0[0], len(tr), h0[1], h0[2]))
band = gray[int(min(ys)):int(max(ys)) + 1]
prof = np.abs(np.diff(band, axis=1)).mean(axis=0)
for R in ratios:
    nt, added = list(teeth), []
    for a, b in teeth:
        lo = int(a + MARGIN * (b - a)); hi = int(b - MARGIN * (b - a))
        if hi - lo < 8:
            continue
        w = prof[lo:hi + 1]
        c = lo + int(np.argmax(w)); v = float(w.max())
        loc = prof[max(0, c - 40):c + 41]
        locmed = float(np.median(loc))
        w0 = max(0, c - 15)
        isnear = int(np.argmax(prof[w0:c + 16])) == c - w0
        if v < R * max(locmed, 1e-6) or not isnear:
            continue
        nt = [t for t in nt if t != (a, b)] + [(a, c), (c, b)]
        added.append((c, round(v / max(locmed, 1e-6), 2)))
    nt.sort(); bd = borders_of(nt); h = score(tr, bd)
    new = [x for x in bd if not any(abs(t - x) <= 20 for t in tr)]
    print('      R%.1f splits %s -> hits12 %d/%d hits20 %d false %d newfalse %s' % (R, added, h[0], len(tr), h[1], h[2], new))
