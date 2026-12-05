"""Offline test of a geometry split on the app's own captured tooth outlines.

  python3 tools/eval/geom_split_test.py CAPTURE.json TRUTH.json PHOTO.jpg PLATE

Outlines wider than WIDE x the median outline width are split in two. Two placements are measured:
  half  - the midpoint of the outline
  edge  - the strongest vertical gradient column in the middle 40% of the outline
Nothing is removed, so false can only rise. Borders are merged within 12 px, as in app_borders_score.py.
"""
import json, sys
import numpy as np
from PIL import Image

OUTLINE = 'rgba(148, 163, 184, 0.7)'
WIDE = float(sys.argv[5]) if len(sys.argv) > 5 else 1.30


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
    h12 = sum(1 for t in tr if any(abs(t - b) <= 12 for b in bd))
    h20 = sum(1 for t in tr if any(abs(t - b) <= 20 for b in bd))
    fa = sum(1 for b in bd if not any(abs(t - b) <= 20 for t in tr))
    return h12, h20, fa


def run(plate, cap, truth, gray):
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
    med = float(np.median([b - a for a, b in teeth]))
    wide = [t for t in teeth if (t[1] - t[0]) > WIDE * med]
    out = {'base': borders_of(teeth), 'half': list(teeth), 'edge': list(teeth), 'wide': wide, 'med': med}
    return out


def main():
    cap = json.load(open(sys.argv[1]))
    truth = json.load(open(sys.argv[2]))
    plate = sys.argv[4]
    gray = np.asarray(Image.open(sys.argv[3]).convert('L'), dtype=float)

    teeth = []
    for q in cap['paths']:
        if q['c'] != OUTLINE:
            continue
        xs = [v[0] for v in q['p']]
        yy = [v[1] for v in q['p']]
        e = (round(min(xs)), round(max(xs)))
        if e not in teeth:
            teeth.append(e)
            teeth[-1] = e
            setattr(main, '_ys', getattr(main, '_ys', []) + [min(yy), max(yy)])
    teeth.sort()
    ys = getattr(main, '_ys', [])
    y0, y1 = int(min(ys)), int(max(ys))
    tr = truth[plate]['truth']
    med = float(np.median([b - a for a, b in teeth]))
    base = borders_of(teeth)
    h12, h20, fa = score(tr, base)
    print('%-5s baseline teeth %d borders %s hits12 %d/%d hits20 %d false %d  (median tooth %.0f px)' % (plate, len(teeth), base, h12, len(tr), h20, fa, med))

    # vertical gradient profile over the row band
    band = gray[y0:y1 + 1]
    prof = np.abs(np.diff(band, axis=1)).mean(axis=0)
    seg = prof[max(0, teeth[0][0]):teeth[-1][1]]

    for mode in ('half', 'edge'):
        nt = list(teeth)
        added = []
        for a, b in teeth:
            if (b - a) <= WIDE * med:
                continue
            if mode == 'half':
                c = (a + b) / 2.0
            else:
                lo, hi = int(a + 0.3 * (b - a)), int(a + 0.7 * (b - a))
                c = float(lo + int(np.argmax(prof[lo:hi + 1])))
            c = round(c)
            nt = [t for t in nt if t != (a, b)] + [(a, c), (c, b)]
            added.append(c)
        nt.sort()
        bd = borders_of(nt)
        h12b, h20b, fab = score(tr, bd)
        new = [b for b in bd if not any(abs(t - b) <= 20 for t in tr)]
        print('      %-4s splits at %s -> borders %s hits12 %d/%d hits20 %d false %d (false at %s)' % (mode, added, bd, h12b, len(tr), h20b, fab, new))

    # is there any vertical-edge signal at the truth borders the app missed?
    for t in tr:
        if any(abs(t - b) <= 12 for b in base):
            continue
        w = prof[max(0, t - 20):t + 21]
        pct = float((seg < w.max()).mean() * 100)
        print('      missed %4d  strongest edge within 20 px %.2f = p%0.f of the row (median %.2f, p90 %.2f)' % (t, w.max(), pct, float(np.median(seg)), float(np.percentile(seg, 90))))


main()
