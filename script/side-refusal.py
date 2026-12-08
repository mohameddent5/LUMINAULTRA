"""Does the dark-pixel measure separate anything, and does it catch the walk's own errors?

TWO QUESTIONS, ASKED SEPARATELY, because a refusal arm can pass the first and fail the second.

  Q1 SEPARATION. The 26 rows side-boundaries-1a28acda.csv refuses against the 1742 it reads.
     If every refused row's measure is below every read row's, then any cut inside the gap
     selects the same set and the threshold is a consequence, not a choice. If the ranges
     overlap, no cut reproduces the file and the arm cannot be justified from this data.

  Q2 ERROR. The rows this walk gets wrong (|column - reference| > 2) against the rows it gets
     right. If the measure is low on the wrong rows, the arm protects the drawing. If not,
     reproducing the 26 would be a coincidence and the sides have placement with no refusal.

THE MEASURE, stated before it is used. Two definitions, both principled, both reported:
  D1  V(enamel 10 px inside the bbox column) - V(darkest pixel in the window)
      the txt's own definition of contrast, in levels below the enamel.
  D2  max V in the window - V(darkest pixel in the window)
      the enamel peak in the same window, which is the brightest reference the window contains.
No other definition is tried, and neither is tuned: the numbers below are the distributions
as they fall.
"""
import json, csv, statistics, collections
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
REF = '/downloads/side-boundaries-1a28acda.csv'
TRACE = '/downloads/gum-margin-trace-9541337b.json'
WIN, FAR_A, FAR_B, ENAMEL_RG, ENAMEL_V, GUM_RG, GUM_V = 16, 4, 8, 72, 120, 72, 100

im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
def V(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0
def RG(x, y):
    r, g, _ = px[x, y]; return r - g
def is_enamel(x, y): return RG(x, y) <= ENAMEL_RG and V(x, y) >= ENAMEL_V
def is_gum(x, y): return RG(x, y) > GUM_RG and V(x, y) >= GUM_V

def measure(anchor, side, y):
    d = -1 if side == 'left' else +1
    win = [anchor + k for k in range(-WIN, WIN + 1) if 0 <= anchor + k < W]
    vs = [(V(c, y), c) for c in win]
    dark = min(vs)[0]; b = min(c for v, c in vs if v == dark)
    peak = max(v for v, _ in vs)
    xr = anchor - d * 10
    d1 = (V(xr, y) - dark) if 0 <= xr < W else None
    return b, d1, peak - dark

trace = json.load(open(TRACE))
ref = list(csv.DictReader(open(REF)))
rows = []
for r in ref:
    fdi, side, y = r['fdi'], r['side'], int(r['row'])
    anchor = int(round(float(trace[fdi]['X0'] if side == 'left' else trace[fdi]['X1'])))
    b, d1, d2 = measure(anchor, side, y)
    rows.append(dict(k=(fdi, side, y), b=b, d1=d1, d2=d2,
                     rt=r['type'], rc=int(r['boundary_column'])))

def dist(name, vals):
    v = sorted(x for x in vals if x is not None)
    if not v: return '%s: none' % name
    q = lambda f: v[min(len(v) - 1, int(f * (len(v) - 1)))]
    return ('%s n=%d min %6.1f p10 %6.1f p25 %6.1f med %6.1f p75 %6.1f p90 %6.1f max %6.1f'
            % (name, len(v), v[0], q(0.1), q(0.25), statistics.median(v), q(0.75), q(0.9), v[-1]))

refused = [r for r in rows if r['rt'] == 'unreadable']
read = [r for r in rows if r['rt'] != 'unreadable']

print('Q1  THE FILE\'S 26 REFUSED ROWS AGAINST THE 1742 IT READS')
for m in ('d1', 'd2'):
    a = [r[m] for r in refused]; b = [r[m] for r in read]
    print('  ' + ('D1' if m == 'd1' else 'D2'))
    print('    ' + dist('refused', a))
    print('    ' + dist('read   ', b))
    hi = max(x for x in a if x is not None); lo = min(x for x in b if x is not None)
    print('    highest refused %.1f   lowest read %.1f   -> %s'
          % (hi, lo, 'SEPARATED, any cut in (%.1f, %.1f] selects the same set' % (hi, lo)
             if hi < lo else 'OVERLAP of %.1f levels, no cut reproduces the 26' % (hi - lo)))
print()

print('Q2  THE ROWS THIS WALK GETS WRONG AGAINST THE ROWS IT GETS RIGHT (|dcol| > 2)')
wrong = [r for r in read if abs(r['b'] - r['rc']) > 2]
right = [r for r in read if abs(r['b'] - r['rc']) <= 2]
print('  wrong rows %d of %d (%.1f per cent)' % (len(wrong), len(read), 100.0 * len(wrong) / len(read)))
for m in ('d1', 'd2'):
    print('  ' + ('D1' if m == 'd1' else 'D2'))
    print('    ' + dist('wrong', [r[m] for r in wrong]))
    print('    ' + dist('right', [r[m] for r in right]))
    hi = max((x for x in [r[m] for r in wrong] if x is not None), default=None)
    lo = min((x for x in [r[m] for r in right] if x is not None), default=None)
    if hi is not None and lo is not None:
        print('    highest wrong %.1f   lowest right %.1f   -> %s'
              % (hi, lo, 'SEPARATED' if hi < lo else 'OVERLAP of %.1f levels' % (hi - lo)))
    # how the error rate behaves with the measure: quintiles of D, error share in each
    vals = sorted([r[m] for r in read if r[m] is not None])
    cuts = [vals[int(f * (len(vals) - 1))] for f in (0.2, 0.4, 0.6, 0.8)]
    print('    error share by quintile of %s (cuts at %s):' % (m.upper(), ', '.join('%.0f' % c for c in cuts)))
    edges = [-1e9] + cuts + [1e9]
    for i in range(len(edges) - 1):
        grp = [r for r in read if r[m] is not None and edges[i] < r[m] <= edges[i + 1]]
        w = sum(1 for r in grp if abs(r['b'] - r['rc']) > 2)
        print('      %7.1f..%7.1f  n %4d  wrong %3d  %5.1f%%' % (edges[i] if edges[i] > -1e8 else vals[0], edges[i + 1] if edges[i + 1] < 1e8 else vals[-1], len(grp), w, 100.0 * w / max(1, len(grp))))
print()
print('TAIL: rows beyond 2 px by signed difference bucket')
tail = collections.Counter()
for r in wrong:
    d = r['b'] - r['rc']
    tail['<=-10' if d <= -10 else ('-9..-3' if d < -2 else '3..9' if d <= 9 else '>=10')] += 1
for k in ('<=-10', '-9..-3', '3..9', '>=10'):
    print('  %-7s %3d' % (k, tail[k]))
