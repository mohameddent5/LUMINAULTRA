"""Offline test: split the app's outlines at strong internal vertical-gradient columns.

  python3 tools/eval/edge_split_test.py CAPTURE.json TRUTH.json PHOTO.jpg PLATE [PCT ...]

Each outline is searched for internal columns whose mean |d/dx| over the row band exceeds PCT of the row's
column profile, at least MARGIN of the outline width from either edge. The strongest peak wins; one split per
outline. Nothing is removed, so false can only rise.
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


cap = json.load(open(sys.argv[1]))
truth = json.load(open(sys.argv[2]))
plate = sys.argv[4]
pcts = [float(v) for v in sys.argv[5:]] or [90.0, 95.0]
gray = np.asarray(Image.open(sys.argv[3]).convert('L'), dtype=float)

teeth, ys = [], []
for q in cap['paths']:
    if q['c'] != OUTLINE:
        continue
    xs = [v[0] for v in q['p']]
    yy = [v[1] for v in q['p']]
    e = (round(min(xs)), round(max(xs)))
    if e not in teeth:
        teeth.append(e)
        ys += [min(yy), max(yy)]
teeth.sort()
tr = truth[plate]['truth']
base = borders_of(teeth)
h0 = score(tr, base)
print('%-5s baseline borders %s hits12 %d/%d hits20 %d false %d' % (plate, base, h0[0], len(tr), h0[1], h0[2]))
band = gray[int(min(ys)):int(max(ys)) + 1]
prof = np.abs(np.diff(band, axis=1)).mean(axis=0)
seg = prof[max(0, teeth[0][0]):teeth[-1][1]]
for pct in pcts:
    thr = float(np.percentile(seg, pct))
    nt, added = list(teeth), []
    for a, b in teeth:
        lo = int(a + MARGIN * (b - a))
        hi = int(b - MARGIN * (b - a))
        if hi - lo < 8:
            continue
        w = prof[lo:hi + 1]
        if w.max() < thr:
            continue
        c = lo + int(np.argmax(w))
        nt = [t for t in nt if t != (a, b)] + [(a, c), (c, b)]
        added.append((c, round(float(w.max()) / max(thr, 1e-6), 2)))
    nt.sort()
    bd = borders_of(nt)
    h12, h20, fa = score(tr, bd)
    new = [b for b in bd if not any(abs(t - b) <= 20 for t in tr)]
    print('      p%-4s thr %.2f  splits %s -> hits12 %d/%d hits20 %d false %d  newfalse %s' % (pct, thr, added, h12, len(tr), h20, fa, new))
