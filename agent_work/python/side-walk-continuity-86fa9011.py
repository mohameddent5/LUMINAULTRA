#!/usr/bin/env python3
"""PROPOSAL, NOT THE PIPELINE. The recovered side walk (script/side-walk.py at ced0fbf) with a continuity
rule added: a side boundary may not move more than THR px between adjacent rows; where the darkest column
would go further, the row is refused (column -1, the drawing's own "no measurement here" encoding).

Usage: python3 script/side-walk-continuity.py THR OUT.csv [DARK] [strict|lenient]
THR 8 comes from the median of the fourteen per-side p99 row-to-row steps (7.5). Strict is the only
form that refuses: the lenient fallback (nearest local minimum within THR) refuses 0 of 1768 rows.
"""
FRAME = 'client/public/samples/clinical-sample.png'
REF = '/downloads/side-boundaries.csv'
TRACE = '/downloads/gum-margin-trace.json'
WIN, ENAMEL_RG, ENAMEL_V, GUM_RG, GUM_V, FAR_A, FAR_B = 16, 72, 120, 72, 100, 4, 8
import csv, json, sys, statistics, collections
from PIL import Image

THR = float(sys.argv[1]) if len(sys.argv) > 1 else 8.0
DARK = float(sys.argv[3]) if len(sys.argv) > 3 else 10.0
MODE = sys.argv[4] if len(sys.argv) > 4 else 'lenient'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/sides-cont.csv'

im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
def V(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0
def RG(x, y):
    r, g, _ = px[x, y]; return r - g
def is_enamel(x, y): return RG(x, y) <= ENAMEL_RG and V(x, y) >= ENAMEL_V
def is_gum(x, y): return RG(x, y) > GUM_RG and V(x, y) >= GUM_V

trace = json.load(open(TRACE))
ref = list(csv.DictReader(open(REF)))

def profile(anchor, side, y):
    win = [anchor + k for k in range(-WIN, WIN + 1) if 0 <= anchor + k < W]
    return {c: V(c, y) for c in win}

def local_minima(vs):
    cs = sorted(vs); out = []
    for i, c in enumerate(cs):
        l = vs[cs[i - 1]] if i > 0 else None
        r = vs[cs[i + 1]] if i + 1 < len(cs) else None
        if (l is None or vs[c] <= l) and (r is None or vs[c] <= r):
            if not out or c - out[-1] > 1:
                out.append(c)
    return out

def type_of(b, side, y):
    d = -1 if side == 'left' else 1
    far = [b + d * k for k in range(FAR_A, FAR_B + 1) if 0 <= b + d * k < W]
    if any(is_gum(x, y) for x in far): return 'papilla'
    if any(is_enamel(x, y) for x in far): return 'contact minimum'
    return 'embrasure shadow'

def smooth(types):
    if not types: return []
    runs = []; start = 0
    for i in range(1, len(types) + 1):
        if i == len(types) or types[i] != types[start]:
            runs.append([start, i - 1, types[start]]); start = i
    out = list(types)
    for j, (a, b, t) in enumerate(runs):
        if b - a + 1 < 5:
            rep = runs[j - 1][2] if j > 0 else (runs[j + 1][2] if j + 1 < len(runs) else t)
            for i in range(a, b + 1): out[i] = rep
    return out

rows = {}
for r in ref:
    rows.setdefault((r['fdi'], r['side']), []).append(int(r['row']))

out = []
stats = {}
for (fdi, side), ys in sorted(rows.items()):
    anchor = int(round(float(trace[fdi]['X0'] if side == 'left' else trace[fdi]['X1'])))
    ys = sorted(ys)
    prev = None; res = []; refused = []
    for y in ys:
        vs = profile(anchor, side, y)
        if not vs:
            res.append((y, -1, 'unreadable', 'refused')); refused.append(y); continue
        dark = min(vs, key=lambda c: (vs[c], c))
        if prev is None:
            b = dark
        elif abs(dark - prev) <= THR:
            b = dark
        else:
            vmin = min(vs.values())
            near = [] if MODE == 'strict' else [c for c in local_minima(vs) if abs(c - prev) <= THR and vs[c] <= vmin + DARK]
            b = min(near, key=lambda c: (abs(c - prev), vs[c])) if near else None
        if b is None:
            res.append((y, -1, 'unreadable', 'refused')); refused.append(y)
        else:
            res.append((y, b, type_of(b, side, y), 'read')); prev = b
    types = [t for _, _, t, s in res if s == 'read']
    sm = iter(smooth(types))
    final = []
    for y, b, t, s in res:
        final.append((y, b, (next(sm) if s == 'read' else 'unreadable'), s))
    cols = [b for _, b, _, s in final if s == 'read']
    rev = 0; direction = 0; last = None
    for c in cols:
        if last is None: last = c; continue
        dd = c - last
        if abs(dd) < 1: continue
        sg = 1 if dd > 0 else -1
        if direction and sg != direction: rev += 1
        direction = sg; last = c
    runs = []
    for y in refused:
        if runs and y == runs[-1][1] + 1: runs[-1][1] = y
        else: runs.append([y, y])
    stats[(fdi, side)] = dict(n=len(cols), rev=rev, refused=len(refused), runs=[tuple(r) for r in runs],
                              steps=[abs(cols[i] - cols[i - 1]) for i in range(1, len(cols))])
    for y, b, t, s in final:
        out.append(dict(fdi=fdi, side=side, row=y, boundary_column=b, type=t, type_smoothed=t,
                        contrast_levels=('99.0' if s == 'read' else '0.0'), state=s))

with open(OUT, 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=['fdi', 'side', 'row', 'boundary_column', 'type', 'type_smoothed',
                                      'contrast_levels', 'state'])
    w.writeheader(); w.writerows(out)

print('THR %.1f -> %s  (%d rows, %d refused)' % (THR, OUT, len(out), sum(1 for r in out if r['state'] == 'refused')))
print('%-13s %5s %6s %8s  %s' % ('tooth/side', 'read', 'rev', 'refused', 'refusal runs (row ranges)'))
for k in sorted(stats):
    s = stats[k]
    st = s['steps']
    p99 = sorted(st)[min(len(st) - 1, int(round(0.99 * (len(st) - 1))))] if st else 0
    print('%-13s %5d %6d %8d  %s' % (k[0] + ' ' + k[1], s['n'], s['rev'], s['refused'],
                                     ', '.join('%d..%d' % r for r in s['runs']) or '-'))
