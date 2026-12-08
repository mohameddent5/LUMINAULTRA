"""The walk below the mask bottom: UNVERIFIED, not scored, because nothing row-by-row exists there.

WHY. The reference file stops at the contour's bottom row, so the score in script/side-walk.py
covers rows 236-355 on 13 and 224-312 on 23 and says nothing about the canines' lower sides, where
the crown continues to the incisal edge. The renderer's extension measured that stretch and reports
contrast against the enamel 8 px inside: 23 right 74 to 97 levels, an unambiguous dark line;
23 left 0 to 34, intermittent; 13 left 33 to 41 then fading to 8; 13 right 4 to 9 and negative
below row 384.

WHAT THIS PRINTS. The same walk, same anchor, same window, run past the mask bottom for the rows the
renderer reports, with the contrast measured the renderer's way (V 8 px inside the boundary minus
V at the boundary). No reference exists here, so nothing is scored: the output is a column per row,
labelled unverified, and the contrast it carries, so a reader can see whether the walk found a line
or merely the darkest pixel in a window with no line in it.
"""
import json
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
TRACE = '/downloads/gum-margin-trace-9541337b.json'
WIN, FAR_A, FAR_B, ENAMEL_RG, ENAMEL_V, GUM_RG, GUM_V = 16, 4, 8, 72, 120, 72, 100
# rows past the mask bottom the renderer's extension covers, per tooth and side
EXT = {('13', 'left'): 39, ('13', 'right'): 47, ('23', 'left'): 36, ('23', 'right'): 41}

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
    vs = [(V(c, y), c) for c in win]
    dark = min(vs)[0]; b = min(c for v, c in vs if v == dark)
    far = [b + d * k for k in range(FAR_A, FAR_B + 1) if 0 <= b + d * k < W]
    if any(is_gum(x, y) for x in far): t = 'papilla'
    elif any(is_enamel(x, y) for x in far): t = 'contact minimum'
    else: t = 'embrasure shadow'
    xin = b - d * 8
    con = (V(xin, y) - V(b, y)) if 0 <= xin < W else None
    return b, t, con

tr = json.load(open(TRACE))
print('SIDE WALK PAST THE MASK BOTTOM, UNVERIFIED: no row-by-row reference exists below the contour')
print('contrast = V(8 px inside the boundary) - V(boundary), the renderer\'s definition, in levels\n')
for (fdi, side), n in sorted(EXT.items(), key=lambda kv: (-int(kv[0][0]), kv[0][1])):
    d = tr[fdi]; bot = int(d['bot']); anchor = int(round(float(d['X0'] if side == 'left' else d['X1'])))
    rows = []
    for y in range(bot + 1, bot + 1 + n):
        if y >= H: break
        b, t, con = walk(anchor, side, y)
        rows.append((y, b, t, con))
    cons = [c for _, _, _, c in rows if c is not None]
    cons.sort()
    print('%s %-5s mask bottom %d, rows %d-%d (%d rows)' % (fdi, side, bot, rows[0][0], rows[-1][0], len(rows)))
    print('   columns found %d of %d   contrast: min %+.1f  p10 %+.1f  median %+.1f  p90 %+.1f  max %+.1f'
          % (len(rows), len(rows), cons[0], cons[int(0.1 * (len(cons) - 1))], cons[len(cons) // 2],
             cons[int(0.9 * (len(cons) - 1))], cons[-1]))
    print('   rows with contrast <= 0 (no line to find): %d of %d' % (sum(1 for c in cons if c <= 0), len(cons)))
    print('   columns, every 6th row: ' + ' '.join('%d:%d(%+.0f)' % (y, b, c) for y, b, t, c in rows[::6]))
    print('   types: ' + ', '.join('%s %d' % (k, sum(1 for _, _, tt, _ in rows if tt == k))
                                   for k in ('contact minimum', 'papilla', 'embrasure shadow')))
    print()
print('13 right below row 384, where the renderer measures no line:')
d = tr['13']; anchor = int(round(float(d['X1'])))
for y in range(384, min(385 + 47 - (384 - int(d['bot'])), H)):
    if y <= int(d['bot']): continue
    b, t, con = walk(anchor, 'right', y)
    print('   row %d  column %d  type %-18s contrast %+.1f' % (y, b, t, con))
