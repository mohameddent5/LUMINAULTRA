#!/usr/bin/env python3
"""Score the drawn outline against the three traces it is built from.

Run from the repo root: python3 script/score-drawing.py. It runs the drawing script into a temp file and
scores that frame, so it never touches the delivered images.

Rubric: docs/drawing-score-rubric.md, amendments 1 and 2. Units are the drawing's own printed stretches
(amendment 2), the side units are crown rows only, and refusals are read from that list and then checked
against the trace's own readability fields.
"""
import csv, json, re, statistics
import numpy as np
from PIL import Image

SCALE = 2
TOL = 3
WIDE = 24
LINE = {'13': 384, '12': 385, '11': 417, '21': 405, '22': None, '23': 357, '14': 347}
WIN = {'13': 18, '12': 12, '11': 12, '21': 12, '22': 12, '23': 18, '14': 12}
CONTRAST_MIN = 9.0
SLOPE_GATE = 0.35
SLOPE_WINDOW = 5

import subprocess, sys, tempfile, os
frame = os.path.join(tempfile.mkdtemp(), 'frame.png')
zoom = os.path.join(os.path.dirname(frame), 'zoom.png')
run = subprocess.run([sys.executable, 'script/draw-crown-outline.py', '--out', frame, '--zoom-out', zoom],
                     cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                     capture_output=True, text=True)
if run.returncode != 0:
    sys.exit('drawing script failed: ' + run.stderr[-2000:])
im = np.asarray(Image.open(frame).convert('RGB')).astype(int)
BR = im[:, :, 2] - im[:, :, 0]
stroke = BR >= 25

print(f"detector: B-R >= 25, {int(stroke.sum())} stroke px of {stroke.size} ({100*stroke.mean():.3f}%), frame "
      f"{im.shape[1]//SCALE}x{im.shape[0]//SCALE} source px at scale {SCALE}")
_p = np.asarray(Image.open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'client/public/samples/clinical-sample.png')).convert('RGB')).astype(int)
_pbr = _p[:, :, 2] - _p[:, :, 0]
print(f"separation: the photograph's own B-R max is {int(_pbr.max())} (p99.9 {np.percentile(_pbr,99.9):.0f}); "
      f"{int((_pbr>=25).sum())} of {_pbr.size} photo px reach 25, while the render has {int(stroke.sum())} at 25 "
      f"and {int((BR>=40).sum())} at the old 40")

src = np.asarray(Image.open('/home/sandbox/lum/client/public/samples/clinical-sample.png').convert('RGB')).astype(int)
RG = src[:, :, 0] - src[:, :, 1]

margin = json.load(open('/downloads/gum-margin-trace.json'))
side, meta = {}, {}
for r in csv.DictReader(open('/downloads/side-boundaries.csv')):
    k = (r['fdi'], r['side'], int(r['row']))
    side[k] = float(r['boundary_column'])
    meta[k] = (r['type'], float(r['contrast_levels']))

claims = {}
cur_fdi = None
for ln in run.stdout.splitlines():
    m = re.match(r'^fdi (\d+):\s*$', ln)
    if m:
        cur_fdi = m.group(1)
        claims[cur_fdi] = []
        continue
    if ln.startswith('full frame'):
        cur_fdi = None
        continue
    m = re.match(r'^\s+(drawn|capped)\s+(cervix|left side|right side|incisal edge)\s+(\d+)\.\.(\d+)(?:\s+\((.*)\))?\s*$', ln)
    if m and cur_fdi:
        claims[cur_fdi].append(dict(state=m.group(1), trace=m.group(2), a=int(m.group(3)), b=int(m.group(4)),
                                    reason=(m.group(5) or '').strip()))
print("claims parsed: " + ", ".join(f"{f}:{len(v)}" for f, v in sorted(claims.items())))


def claim(f, trace, unit):
    for c in claims.get(f, []):
        if c['trace'] == trace and c['a'] <= unit <= c['b']:
            return c
    return None


def stroke_centre(x, y, horizontal, limit):
    """The stroke's centre along the axis perpendicular to the trace, in source px, or None.

    The rubric asks for the drawn stroke's centre, not its nearest pixel: with a thicker stroke the nearest pixel
    sits closer to the trace value than the centre does, so a nearest-pixel measure gets more lenient as the ink
    gets heavier and the score moves without the drawing moving.
    """
    S = SCALE
    if horizontal:
        # fixed row, scanning columns: the trace runs vertically (a side), so the centre is a column
        r0 = int(round(y * S))
        c0 = max(0, int(round((x - limit) * S)))
        band = stroke[max(0, r0 - 1):r0 + 2, c0:int(round((x + limit) * S)) + 1]
        if not band.any():
            return None
        cols = np.nonzero(band)[1] + c0
        return float(np.median(cols)) / S
    # fixed column, scanning rows: the trace runs horizontally (cervix, incisal), so the centre is a row
    c0 = int(round(x * S))
    r0 = max(0, int(round((y - limit) * S)))
    band = stroke[r0:int(round((y + limit) * S)) + 1, max(0, c0 - 1):c0 + 2]
    if not band.any():
        return None
    rows = np.nonzero(band)[0] + r0
    return float(np.median(rows)) / S


def classify(expected, fixed, horizontal, tol):
    """expected is the trace value along the scan axis, fixed the other coordinate."""
    x, y = (expected, fixed) if horizontal else (fixed, expected)
    c = stroke_centre(x, y, horizontal, WIDE)
    if c is None:
        return 'nostroke', None
    d = abs(c - expected)
    return ('agree' if d <= tol else 'miss', d)


res = {}
und_list = []
for f in ['13', '12', '11', '21', '22', '23', '14']:
    if f not in margin or LINE[f] is None or f not in claims:
        continue
    cur = {int(k): int(v) for k, v in margin[f]['curve'].items()}
    cols = sorted(cur)
    top = cur[cols[0]]
    bot = LINE[f]
    t = {k: dict(n=0, agree=0, miss=0, ref=0, dists=[], alld=[], nostroke=0, undecl=0)
         for k in ('cervix', 'left side', 'right side', 'incisal edge')}
    # cervical
    for x in cols:
        c = claim(f, 'cervix', x)
        if c is None:
            t['cervix']['undecl'] += 1
            und_list.append((f, 'cervix', x))
            continue
        if c['state'] == 'capped':
            t['cervix']['ref'] += 1
            continue
        k, d = classify(cur[x], x, False, TOL)
        t['cervix'][k] += 1
        t['cervix']['n'] += 1
        if d is not None:
            t['cervix']['alld'].append(d)
        if k == 'miss':
            t['cervix']['dists'].append(d)
    # sides
    for sd, edge in (('left', cols[0]), ('right', cols[-1])):
        tr = f'{sd} side'
        for (ff, ss, y), col in sorted(side.items()):
            if ff != f or ss != sd or col <= 0 or not (cur[edge] <= y <= bot):
                continue
            c = claim(f, tr, y)
            if c is None:
                t[tr]['undecl'] += 1
                und_list.append((f, tr, y))
                continue
            if c['state'] == 'capped':
                t[tr]['ref'] += 1
                continue
            k, d = classify(col, y, True, TOL)
            t[tr][k] += 1
            t[tr]['n'] += 1
            if d is not None:
                t[tr]['alld'].append(d)
            if k == 'miss':
                t[tr]['dists'].append(d)
    # incisal
    for x in cols:
        c = claim(f, 'incisal edge', x)
        if c is None:
            t['incisal edge']['undecl'] += 1
            und_list.append((f, 'incisal edge', x))
            continue
        if c['state'] == 'capped':
            t['incisal edge']['ref'] += 1
            continue
        k, d = classify(LINE[f], x, False, WIN[f])
        t['incisal edge'][k] += 1
        t['incisal edge']['n'] += 1
        if d is not None:
            t['incisal edge']['alld'].append(d)
    res[f] = t

print()
hdr = f"{'fdi':>3} | {'cervical d/a/m/r':>17} | {'left d/a/m/r':>15} | {'right d/a/m/r':>15} | {'incisal d/a/m/r':>16}"
print(hdr)
P = {k: dict(n=0, agree=0, miss=0, ref=0, nostroke=0, undecl=0, dists=[], alld=[])
     for k in ('cervix', 'left side', 'right side', 'incisal edge')}
for f, t in res.items():
    cells = []
    for k in ('cervix', 'left side', 'right side', 'incisal edge'):
        s = t[k]
        cells.append(f"{s['n']:>3}/{s['agree']:>3}/{s['miss']:>2}/{s['ref']:>3}")
        for kk in ('n', 'agree', 'miss', 'ref', 'nostroke', 'undecl'):
            P[k][kk] += s[kk]
        P[k]['dists'] += s['dists']
        P[k]['alld'] += s['alld']
    print(f"{f:>3} | {cells[0]:>17} | {cells[1]:>15} | {cells[2]:>15} | {cells[3]:>16}")

drawn = sum(P[k]['n'] for k in P)
miss = sum(P[k]['miss'] for k in P)
ref = sum(P[k]['ref'] for k in P)
nost = sum(P[k]['nostroke'] for k in P)
und = sum(P[k]['undecl'] for k in P)
print()
print(f"drawn units {drawn}, agree {drawn-miss}, miss {miss} = {100*miss/max(1,drawn):.2f}%   (fail line 2.00%)")
print(f"refused units {ref} of {drawn+ref} declared = {100*ref/max(1,drawn+ref):.1f}%")
print(f"a drawn unit with no stroke within {WIDE} px: {nost}   units in no declared stretch: {und}")
for k in ('cervix', 'left side', 'right side', 'incisal edge'):
    s = P[k]
    print(f"  {k:<13} drawn {s['n']:>4}  miss {s['miss']:>3} = {100*s['miss']/max(1,s['n']):5.2f}%  refused {s['ref']:>4}")
    alld = sorted(s['alld'])
    if alld:
        print(f"                |centre - trace|: median {statistics.median(alld):.2f}, p90 {alld[int(0.9*(len(alld)-1))]:.2f}, max {alld[-1]:.2f} px")
d = sorted(P['cervix']['dists'] + P['left side']['dists'] + P['right side']['dists'])
if d:
    print(f"miss distances (source px, cervical+sides): median {statistics.median(d):.1f}, "
          f"p90 {d[int(0.9*(len(d)-1))]:.1f}, max {d[-1]:.1f}")

# sensitivity on the same drawn units
for tol in (2, 5):
    m = 0
    n = 0
    for f in res:
        cur = {int(k): int(v) for k, v in margin[f]['curve'].items()}
        cols = sorted(cur)
        for x in cols:
            c = claim(f, 'cervix', x)
            if c and c['state'] == 'drawn':
                n += 1
                k, _ = classify(cur[x], x, False, tol)
                m += (k == 'miss')
        for sd, edge in (('left', cols[0]), ('right', cols[-1])):
            tr = f'{sd} side'
            for (ff, ss, y), col in sorted(side.items()):
                if ff != f or ss != sd or col <= 0 or not (cur[edge] <= y <= LINE[f]):
                    continue
                c = claim(f, tr, y)
                if c and c['state'] == 'drawn':
                    n += 1
                    k, _ = classify(col, y, True, tol)
                    m += (k == 'miss')
    print(f"  at {tol} px (cervical+sides): {m} miss of {n} drawn = {100*m/max(1,n):.2f}%")

# refusal justification
print()
print("refusal justification, against the trace's own readability")
sup = unj = 0
unjust_cols = []
for f in res:
    cur = {int(k): int(v) for k, v in margin[f]['curve'].items()}
    for c in claims[f]:
        if c['state'] != 'capped':
            continue
        if c['trace'] in ('left side', 'right side'):
            for y in range(c['a'], c['b'] + 1):
                k = (f, c['trace'].split()[0], y)
                if k not in meta:
                    continue
                typ, con = meta[k]
                if typ == 'unreadable' or con < CONTRAST_MIN:
                    sup += 1
                else:
                    unj += 1
                    unjust_cols.append((f, c['trace'], y, typ, con))
        elif c['trace'] == 'cervix':
            for x in range(c['a'], c['b'] + 1):
                if x not in cur:
                    continue
                y = cur[x]
                sl = -(RG[y + SLOPE_WINDOW, x] - RG[y - SLOPE_WINDOW, x]) / (2 * SLOPE_WINDOW)
                if sl < SLOPE_GATE:
                    sup += 1
                else:
                    unj += 1
                    unjust_cols.append((f, 'cervix', x, round(float(sl), 2)))
print(f"  supported {sup}, unjustified {unj}")
for row in unjust_cols[:15]:
    print("   unjustified:", row)
inc_caps = sum(c['b'] - c['a'] + 1 for f in claims for c in claims[f]
               if c['state'] == 'capped' and c['trace'] == 'incisal edge')
print(f"  incisal caps {inc_caps} columns, reason 'no incisal fall' (the drawing's own measurement, no trace to check against)")

# failure criterion 2: a stroke where the trace has no value, beyond the excluded extension.
# A stroke is attributed to a unit when it lies within WIDE px of that unit's trace value, drawn or capped;
# anything else is a phantom.
mask = np.zeros(stroke.shape, bool)
for f in claims:
    if LINE[f] is None:
        continue
    cur = {int(k): int(v) for k, v in margin[f]['curve'].items()}
    for x in cur:
        mask[int(round(cur[x] * SCALE)), int(round(x * SCALE))] = True
        mask[int(round((LINE[f] - WIN[f]) * SCALE)):int(round((LINE[f] + WIN[f]) * SCALE)) + 1,
             int(round(x * SCALE))] = True
    for (ff, ss, y), col in side.items():
        if ff == f and col > 0:
            mask[int(round(y * SCALE)), int(round(col * SCALE))] = True
dil = mask.copy()
for _ in range(WIDE * SCALE):
    d2 = dil.copy()
    d2[1:, :] |= dil[:-1, :]
    d2[:-1, :] |= dil[1:, :]
    d2[:, 1:] |= dil[:, :-1]
    d2[:, :-1] |= dil[:, 1:]
    dil = d2
phant = stroke & ~dil
ys, xs = np.nonzero(phant)
ext = 0
other = []
for y, x in zip(ys, xs):
    sy, sx = y / SCALE, x / SCALE
    isext = False
    for f in claims:
        if LINE[f] is None:
            continue
        cur = {int(k): int(v) for k, v in margin[f]['curve'].items()}
        cols = sorted(cur)
        if not (cols[0] - 40 <= sx <= cols[-1] + 40):
            continue
        for sd in ('left', 'right'):
            rows = sorted(k[2] for k in side if k[0] == f and k[1] == sd)
            if rows and (sy < rows[0] or sy > rows[-1]):
                isext = True
    if isext:
        ext += 1
    else:
        other.append((int(sx), int(sy)))
print()
print(f"criterion 2, strokes where no trace has a value within {WIDE} px: {int(phant.sum())} px of "
      f"{int(stroke.sum())} stroke px, {ext} of them in the excluded side extension")
if other:
    other.sort()
    cl = [[other[0]]]
    for p in other[1:]:
        if p[0] - cl[-1][-1][0] > 30:
            cl.append([])
        cl[-1].append(p)
    for c in cl[:8]:
        print(f"   x {min(q[0] for q in c)}..{max(q[0] for q in c)}, y {min(q[1] for q in c)}..{max(q[1] for q in c)} source, {len(c)} px")
else:
    print("   none outside the extension")

print()
print("units with a trace value that the printed list neither draws nor caps")
by = {}
for f, tr, u in und_list:
    by.setdefault((f, tr), []).append(u)
for k in sorted(by):
    us = sorted(by[k])
    spans = [[us[0], us[0]]]
    for u in us[1:]:
        if u - spans[-1][1] <= 2:
            spans[-1][1] = u
        else:
            spans.append([u, u])
    print(f"  {k[0]:>3} {k[1]:<13} {len(us):>3} units in {len(spans)} run(s): "
          + ", ".join(f"{a}..{b}" if a != b else str(a) for a, b in spans[:6]))

# criterion 3 (rubric amendment 3, test corrected here): does the line pass through the refused stretch?
# A stroke counts as passing through a unit only if its coordinate along the trace's own axis is within 1 px of
# the unit, so the perpendicular cap at a terminus (which crosses the axis) is out of scope by construction.
def passes(axis_x, u, expected):
    if axis_x:
        band = stroke[max(0, (expected - WIDE) * SCALE):(expected + WIDE) * SCALE,
                      max(0, (u - 1) * SCALE):(u + 1) * SCALE + 1]
    else:
        band = stroke[max(0, (u - 1) * SCALE):(u + 1) * SCALE + 1,
                      max(0, (expected - WIDE) * SCALE):(expected + WIDE) * SCALE]
    return bool(band.any())


def side_column(f, u, row):
    """True where any tooth's side trace passes within TOL of (u, row). A side is diagonal, so a fixed column meets
    it in only a few rows, and the sides of two neighbouring teeth are two traces of the same contact, a few pixels
    apart: 13's incisal at column 388 sits on 12's left side, which is drawn from 12's own trace."""
    for (ff, ss, y), col in side.items():
        if col > 0 and abs(y - row) <= WIDE and abs(col - u) <= TOL:
            return True
        # The perpendicular cap at a side's terminus reaches about 5 px either side of the side's own column, so a
        # stroke within that reach at the side's own row is the cap, not an incisal or cervical mark.
        if col > 0 and abs(y - row) <= 2 and abs(col - u) <= 6:
            return True
    return False


viol = []
for f in res:
    cur = {int(k): int(v) for k, v in margin[f]['curve'].items()}
    for c in claims[f]:
        if c['state'] != 'capped' or c['b'] - c['a'] < 8:
            continue
        for u in range(c['a'] + 4, c['b'] - 3):
            if c['trace'] == 'cervix' and u in cur:
                if not side_column(f, u, cur[u]) and passes(True, u, cur[u]):
                    viol.append((f, 'cervix', u))
            elif c['trace'] == 'incisal edge' and u in cur:
                if not side_column(f, u, LINE[f]) and passes(True, u, LINE[f]):
                    viol.append((f, 'incisal edge', u))
            elif c['trace'] in ('left side', 'right side'):
                k = (f, c['trace'].split()[0], u)
                if k in side and side[k] > 0 and passes(False, u, side[k]):
                    viol.append((f, c['trace'], u))
print()
print(f"criterion 3, interior units of a capped run carrying a stroke: {len(viol)}")
for v in viol[:10]:
    print("   violation:", v)
print()
print("verdict, against the three pre-registered criteria")
print(f"  1. pooled drawn-miss {100*miss/max(1,drawn):.2f}% of {drawn}, fail above 2.00%: "
      f"{'FAIL' if 100*miss/max(1,drawn) > 2.0 else 'PASS'}")
print(f"  2. strokes where no trace has a value: {int(phant.sum())} px, of which {ext} in the excluded "
      f"extension: {'FAIL' if int(phant.sum()) - ext > 0 else 'PASS'} ({int(phant.sum())-ext} px outside it)")
print(f"  3. refused units carrying a stroke: {len(viol)}: {'FAIL' if viol else 'PASS'}")
