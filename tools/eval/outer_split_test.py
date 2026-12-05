"""Offline test: split only the outermost outlines, at a fixed fraction of their width from the outer edge.

  python3 tools/eval/outer_split_test.py CAPTURE.json TRUTH.json PHOTO.jpg PLATE [FRACTION ...]

Rationale: an upper front row tapers outward, so the outermost visible tooth is narrower than the median.
The fraction is a constant, so this is a tuned rule and needs a held-out plate before it can gate anything.
"""
import json, sys
import numpy as np

OUTLINE = 'rgba(148, 163, 184, 0.7)'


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
plate = sys.argv[4]; fracs = [float(v) for v in sys.argv[5:]] or [0.35]
teeth = []
for q in cap['paths']:
    if q['c'] != OUTLINE:
        continue
    xs = [v[0] for v in q['p']]
    e = (round(min(xs)), round(max(xs)))
    if e not in teeth:
        teeth.append(e)
teeth.sort()
tr = truth[plate]['truth']
b0 = borders_of(teeth); h0 = score(tr, b0)
print('%-5s baseline borders %s hits12 %d/%d hits20 %d false %d' % (plate, b0, h0[0], len(tr), h0[1], h0[2]))
for f in fracs:
    nt = list(teeth)
    for a, b in (teeth[0], teeth[-1]):
        w = b - a
        c = round(a + f * w) if (a, b) == teeth[0] else round(b - f * w)
        nt = [t for t in nt if t != (a, b)] + [(a, c), (c, b)]
    nt.sort(); bd = borders_of(nt); h = score(tr, bd)
    new = [x for x in bd if not any(abs(t - x) <= 20 for t in tr)]
    print('      f%.2f borders %s -> hits12 %d/%d hits20 %d false %d newfalse %s' % (f, bd, h[0], len(tr), h[1], h[2], new))
