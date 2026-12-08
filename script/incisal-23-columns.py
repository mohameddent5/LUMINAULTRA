"""23's incisal edge, read per column from pixels, with the columns and the window named.

WHY. Two rows circulate for 23's incisal edge: 323 (the older crown-dimensions table's line row) and 357
(the renderer's traced edge). The 33-row gap decides whether 23's crown height is 129 or 127 and whether
its two mask errors cancel by coincidence. The pixels settle it, so this reads them.

THE WINDOW is stated because a fall depends on it: scan starts at top + 0.30 * (bot - top) and runs to
bot + 60, which is 222 to 372 on 23's box (top 183, bot 312). bot + 60 is wider than the 25 the tooth-11
script uses because a canine's cusp tip sits far below its box bottom and a 25-row window cannot see it.

TWO RULES, both reported, because a single rule cannot say whether a residual is the mechanism or the
definition: the largest single-row brightness fall in the window, and the margin rule's enamel test read
downward (last row before four consecutive rows fail R-G <= 72 and V >= 120).
"""
import statistics
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()

TOP, BOT = 183, 312
COLS = list(range(1051, 1198))
Y0, Y1 = int(TOP + 0.30 * (BOT - TOP)), BOT + 60

def v(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0
def rg(x, y):
    r, g, _ = px[x, y]; return r - g

print('23 incisal edge, mask box top %d bottom %d, scan window %d..%d, columns %d..%d (%d columns)'
      % (TOP, BOT, Y0, Y1, COLS[0], COLS[-1], len(COLS)))

fall_rows, fall_sizes = [], []
for x in COLS:
    best, besty = 0, None
    for y in range(Y0, Y1):
        d = v(x, y) - v(x, y + 1)
        if d > best: best, besty = d, y
    if besty is not None:
        fall_rows.append(besty); fall_sizes.append(best)
print('largest-fall rule      rows %d..%d median %d   fall %d..%d median %d  over %d columns'
      % (min(fall_rows), max(fall_rows), statistics.median(fall_rows),
         min(fall_sizes), max(fall_sizes), statistics.median(fall_sizes), len(fall_rows)))

enamel_by_col = {}
for x in COLS:
    got = None
    for y in range(Y0, Y1):
        if not (rg(x, y) <= 72 and v(x, y) >= 120) and not (rg(x, y+1) <= 72 and v(x, y+1) >= 120) \
           and not (rg(x, y+2) <= 72 and v(x, y+2) >= 120) and not (rg(x, y+3) <= 72 and v(x, y+3) >= 120):
            got = y - 1 if y - 1 >= Y0 else None
            break
    if got is not None: enamel_by_col[x] = got
enamel_rows = list(enamel_by_col.values())
print('enamel-test rule       rows %d..%d median %d  over %d columns'
      % (min(enamel_rows), max(enamel_rows), statistics.median(enamel_rows), len(enamel_rows)))

print('\nper column, both rules, and the row 323 that the older table used')
print('col   fall  size   enamel')
for x, fr, fs in zip(COLS, fall_rows, fall_sizes):
    print('%5d %5d %5d  %s' % (x, fr, fs, enamel_by_col.get(x, '-')))
