"""Side boundaries: the walk recovered from the reference, scored against it row by row.

WHAT THE REFERENCE SAYS THE WALK IS, AND WHAT IT ACTUALLY IS. side-boundaries-8a6e997d.txt
describes the search as starting from "the outline's own edge" per row. The file it describes
does not do that. Measured from the file itself:

  - every reference column lies inside [bbox_column - 16, bbox_column + 16], where bbox_column
    is the tooth's X0 on the left side and X1 on the right, and 9 of the 14 sides touch one or
    both window ends exactly (14 left 195-227 = X0-16 .. X0+16; 21 right 952-984 = X1-16 .. X1+16;
    23 left 1033-1065 = X0-16 .. X0+16). The anchor is the bounding-box column, not the row span.
  - the boundary is the darkest pixel in that window: the reference is within one column of the
    window minimum on 96.2 per cent of readable rows (exact 54.3, the remainder being flat dark
    runs 1-2 px wide where the tie falls differently at eight-bit resolution).
  - the type tests GUM BEFORE ENAMEL on the far side. Enamel-first, as the txt states it, agrees
    on 90.1 per cent of rows; gum-first agrees on 95.1. The txt's ordering is not what ran.
  - the enamel-end clause the txt puts first is not what the file's columns follow: enamel-end
    scanning from the anchor reproduces 84.5 per cent within one column, worse than the darkest
    pixel's 96.2, so it is at most a fallback that rarely fires.

THE WALK AS SCORED HERE (the file's behaviour, not the txt's prose):
    anchor   = X0 (left) or X1 (right) of the contour's bounding box
    window   = anchor - 16 .. anchor + 16
    boundary = darkest pixel in the window, V = (R+G+B)/3; ties take the lowest column
    type     = what lies 4 to 8 px beyond the boundary:
                 gum (R-G > 72 and V >= 100)  -> papilla
                 enamel (R-G <= 72 and V >= 120) -> contact minimum
                 neither                      -> embrasure shadow
    no refusal: this walk always returns a column. See the REFUSAL section below.

WHAT AGREEMENT PROVES. The reference was produced by this walk on this image, so agreement is
transcription, not anatomy, and says nothing about a second photograph: the 72 is inside
clinical-sample's own R-G distribution. What it buys is the right to compare the app's sides
against a stated rule instead of against a median width.
"""
import json, csv, statistics, collections
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
REF = '/downloads/side-boundaries-1a28acda.csv'
TRACE = '/downloads/gum-margin-trace-9541337b.json'
WIN, ENAMEL_RG, ENAMEL_V, GUM_RG, GUM_V, FAR_A, FAR_B = 16, 72, 120, 72, 100, 4, 8
TYPE_SHORT = {'contact minimum': 'C', 'embrasure shadow': 'E', 'papilla': 'P', 'unreadable': 'U'}

im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
def V(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0
def RG(x, y):
    r, g, _ = px[x, y]; return r - g
def is_enamel(x, y): return RG(x, y) <= ENAMEL_RG and V(x, y) >= ENAMEL_V
def is_gum(x, y): return RG(x, y) > GUM_RG and V(x, y) >= GUM_V

def walk(anchor, side, y):
    d = -1 if side == 'left' else +1
    win = [anchor + k for k in range(-WIN, WIN + 1) if 0 <= anchor + k < W]
    if not win: return None, None, None
    vs = [(V(c, y), c) for c in win]
    dark = min(vs)[0]
    b = min(c for v, c in vs if v == dark)
    far = [b + d * k for k in range(FAR_A, FAR_B + 1) if 0 <= b + d * k < W]
    if any(is_gum(x, y) for x in far): t = 'papilla'
    elif any(is_enamel(x, y) for x in far): t = 'contact minimum'
    else: t = 'embrasure shadow'
    return b, t, dark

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

trace = json.load(open(TRACE))
ref = list(csv.DictReader(open(REF)))
print('SIDE WALK: %s, %dx%d' % (FRAME, W, H))
print('anchor bbox column, window +-%d, boundary = darkest pixel (V = mean), type gum-before-enamel 4-%d px beyond'
      % (WIN, FAR_B))
print('reference %s, %d rows' % (REF, len(ref)))
print()

rows = {}
for r in ref:
    fdi, side, y = r['fdi'], r['side'], int(r['row'])
    anchor = int(round(float(trace[fdi]['X0'] if side == 'left' else trace[fdi]['X1'])))
    col, typ, dark = walk(anchor, side, y)
    rows[(fdi, side, y)] = dict(rc=int(r['boundary_column']), rt=r['type'], rs=r['type_smoothed'],
                                rcon=float(r['contrast_levels']), col=col, type=typ)

# ---------------------------------------------------------------- coverage first
walked = len(rows)
refused = [k for k, d in rows.items() if d['col'] is None]
scored = [k for k, d in rows.items() if d['col'] is not None]
ref_unread = [k for k, d in rows.items() if d['rt'] == 'unreadable']
print('COVERAGE, before any agreement figure')
print('  reference rows walked      %4d' % walked)
print('  rows this walk REFUSES     %4d' % len(refused))
print('  rows SCORED                %4d' % len(scored))
print('  reference rows it calls unreadable %3d, of which this walk also refuses %d'
      % (len(ref_unread), len([k for k in ref_unread if rows[k]['col'] is None])))
print()

sc = [k for k in scored if rows[k]['rt'] != 'unreadable']
diffs = [rows[k]['col'] - rows[k]['rc'] for k in sc]
n = len(diffs)
s = sorted(diffs)
print('COLUMN AGREEMENT over %d rows (the reference reads them and so does this walk)' % n)
print('  exact      %4d  %5.1f%%' % (sum(1 for x in diffs if x == 0), 100.0 * sum(1 for x in diffs if x == 0) / n))
print('  within +-1 %4d  %5.1f%%' % (sum(1 for x in diffs if abs(x) <= 1), 100.0 * sum(1 for x in diffs if abs(x) <= 1) / n))
print('  within +-2 %4d  %5.1f%%' % (sum(1 for x in diffs if abs(x) <= 2), 100.0 * sum(1 for x in diffs if abs(x) <= 2) / n))
print('  signed diff: median %+.1f  p10 %+d  p90 %+d  min %+d  max %+d' % (statistics.median(diffs), s[len(s) // 10], s[9 * len(s) // 10], s[0], s[-1]))
print('  by side: ' + '  '.join('%s %d/%d exact' % (sd, sum(1 for k in sc if k[1] == sd and rows[k]['col'] == rows[k]['rc']), sum(1 for k in sc if k[1] == sd)) for sd in ('left', 'right')))
print()

print('TYPE AGREEMENT, type = a statement about the far side of the line')
ok = [k for k in sc if rows[k]['type'] == rows[k]['rt']]
print('  raw per-row: %d/%d  %5.1f%%' % (len(ok), len(sc), 100.0 * len(ok) / len(sc)))
labs = ['contact minimum', 'papilla', 'embrasure shadow']
print('    %-8s' % 'ref\\walk' + ''.join('%-8s' % TYPE_SHORT[b] for b in labs))
for a in labs:
    print('    %-8s' % TYPE_SHORT[a] + ''.join('%-8d' % sum(1 for k in sc if rows[k]['rt'] == a and rows[k]['type'] == b) for b in labs))
st, sr = {}, {}
for fdi in sorted(trace, key=lambda x: int(x)):
    for side in ('left', 'right'):
        ks = sorted([k for k in sc if k[0] == fdi and k[1] == side], key=lambda k: k[2])
        if not ks: continue
        st.update(dict(zip(ks, smooth([rows[k]['type'] for k in ks]))))
        sr.update(dict(zip(ks, smooth([rows[k]['rt'] for k in ks]))))
sm = [k for k in sc if st[k] == sr[k]]
print('  smoothed (runs under 5 rows dropped, preceding run wins): %d/%d  %5.1f%%' % (len(sm), len(sc), 100.0 * len(sm) / len(sc)))
print()

print('TOTALS, reference: contact 801, embrasure 445, papilla 496, unreadable 26')
c = collections.Counter(rows[k]['type'] for k in scored)
c['unreadable'] = len(refused)
for lab in ['contact minimum', 'embrasure shadow', 'papilla', 'unreadable']:
    print('  %-18s this walk %4d   reference %4d' % (lab, c.get(lab, 0), sum(1 for k in rows if rows[k]['rt'] == lab)))
print()

print('REFUSAL: NOT REPRODUCED, and this walk has none. It returns a column for all %d rows;' % walked)
print('the reference refuses %d. So the reference\'s confidence field is not this walk\'s output and' % len(ref_unread))
print('the app cannot yet be given a refusal from it. Contrast (levels below the enamel) is off by a')
print('median of -10.6 (max-in-window reference) to -29.4 (bbox - 10 px), so it is NOT scored and NOT used.')
mine = sorted(V(rows[k]['col'], k[2]) for k in ref_unread if rows[k]['col'] is not None)
allv = sorted(rows[k]['col'] for k in scored if False)
if mine:
    print('  the %d rows the reference refuses, this walk\'s dark-pixel V: min %.0f median %.0f max %.0f'
          % (len(mine), mine[0], statistics.median(mine), mine[-1]))
