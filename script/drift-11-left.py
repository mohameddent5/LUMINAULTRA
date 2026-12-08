"""How far the darkest column sits outside the crown's own edge, per row, on 11's left boundary.

The search is bounded to the gap between the two crowns, so it cannot find a shadow on the neighbour's
crown and call it the interproximal line. The offset is signed: negative means the dark column is outside the
crown (to the left of 11's left edge).

  python3 script/drift-11-left.py
"""
import json
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
TRACE = '/downloads/gum-margin-trace-9541337b.json'

im = Image.open(FRAME).convert('RGB')
px = im.load()
trace = json.load(open(TRACE))


def V(x, y):
    r, g, b = px[x, y]
    return (r + g + b) / 3.0


def scan(poly):
    rows = {}
    ys = [y for _, y in poly]
    for y in range(int(min(ys)), int(max(ys)) + 1):
        xs = []
        for i in range(len(poly)):
            x1, y1 = poly[i]
            x2, y2 = poly[(i + 1) % len(poly)]
            if (y1 <= y < y2) or (y2 <= y < y1):
                xs.append(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1))
        if len(xs) >= 2:
            rows[y] = (min(xs), max(xs))
    return rows


a = scan(trace['11']['poly'])
b = scan(trace['12']['poly'])

print("11's left boundary against 12, gap-bounded dark minimum")
print('row  outline edge  12 edge   gap  darkest  offset')
for row in (280, 300, 310, 330, 360, 390):
    if row not in a or row not in b:
        print(f'{row:>3}  no edge on one side')
        continue
    lo = a[row][0]
    nr = b[row][1]
    gap = lo - nr - 1
    if gap <= 0:
        print(f'{row:>3}  {lo:12.1f}  {nr:7.1f}  {gap:4.0f}  crowns touch, no gap to search')
        continue
    best = None
    for x in range(int(nr) + 1, int(lo)):
        v = V(x, row)
        if best is None or v < best[1]:
            best = (x, v)
    print(f'{row:>3}  {lo:12.1f}  {nr:7.1f}  {gap:4.0f}  {best[0]:7d}  {best[0] - lo:+6.0f}')
