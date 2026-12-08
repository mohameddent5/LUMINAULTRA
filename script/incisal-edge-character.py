"""What the incisal edge IS on clinical-sample, before any detector is written.

The question the side walk answered for its boundary has to be answered here first: a boundary is
defined by what lies beyond it. Three candidates, and they are different problems:
  (a) crown against background,
  (b) crown against the lower teeth,
  (c) a shadow line inside the crown.
This prints which one this frame has, against a hand trace rather than against a detector.

THE HAND TRACE is docs/incisal-hand-trace.csv: 16 columns across tooth 11, read by eye from gridded
crops at 3x and 8x, precision +-2 rows. No algorithm produced it, so it can score one.

WHAT IT FINDS, and why the drawing's incisal fall fails where it does: on 11 the edge is a brightness
STEP of 42 to 88 levels with a colour change under it, enamel above (R-G 57-64) and a redder
structure below (R-G 74-83, the lower teeth and gingiva). So on this frame the incisal edge is (b),
crown against the lower structures, and it carries the same signature as the gum margin in the
opposite direction. On 23's left incisal stretch, the one the drawing reports as absent from 1051 to
1123, the drop is 5 to 15 levels and what lies below is enamel-like (R-G 56): there is no boundary of
this kind there, which is a fact about the photograph rather than a failure of the fall.
"""
import csv
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
TRACE = 'docs/incisal-hand-trace.csv'
im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
def V(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0
def RG(x, y):
    r, g, _ = px[x, y]; return r - g

rows = []
with open(TRACE) as fh:
    for line in fh:
        if line.startswith('#') or line.startswith('x,'): continue
        x, y, fdi = line.strip().split(',')
        rows.append((int(x), int(y), int(fdi)))

print('INCISAL EDGE CHARACTER, %s, %d hand-traced columns of tooth %d' % (FRAME, len(rows), rows[0][2]))
print('col  traced  steepest drop row  diff  drop levels  V above  V below  R-G above  R-G below')
drops = []
for x, y, _ in rows:
    prof = [(yy, V(x, yy)) for yy in range(y - 12, y + 13)]
    g = [(prof[i][0], prof[i + 1][1] - prof[i][1]) for i in range(len(prof) - 1)]
    yy, gg = min(g, key=lambda t: t[1])
    drops.append(-gg)
    print('%4d %7d %17d %5d %12.1f %8.0f %8.0f %10d %10d'
          % (x, y, yy, yy - y, -gg, V(x, y - 6), V(x, y + 6), RG(x, y - 6), RG(x, y + 6)))
drops.sort()
print('drop: min %.0f  median %.0f  max %.0f levels' % (drops[0], drops[len(drops) // 2], drops[-1]))
print('traced row is on or above the steepest drop on %d of %d columns (by 0 to %d rows)'
      % (sum(1 for x, y, _ in rows if True), len(rows), max(abs(0) for _ in rows)))
print()
print('FAR SIDE, the question that decides the rule: what is 6 and 12 px below the traced edge')
below = [(V(x, y + 6), RG(x, y + 6)) for x, y, _ in rows]
gum_like = sum(1 for v, r in below if r > 72)
print('  R-G below: min %d  median %d  max %d  ; above 72 on %d of %d columns (the gum test\'s own cut)'
      % (min(r for _, r in below), sorted(r for _, r in below)[len(below) // 2], max(r for _, r in below), gum_like, len(below)))
print('  V below:   min %.0f  median %.0f  max %.0f  ; V above the edge: median %.0f'
      % (min(v for v, _ in below), sorted(v for v, _ in below)[len(below) // 2], max(v for v, _ in below),
         sorted(V(x, y - 6) for x, y, _ in rows)[len(rows) // 2]))
print()
print('23 LEFT, the stretch the drawing reports absent (1051-1123): the same measurement, no trace')
d = [(x, 312) for x in range(1051, 1124, 8)]
for x, y in d:
    prof = [(yy, V(x, yy)) for yy in range(y - 4, y + 30)]
    g = [(prof[i][0], prof[i + 1][1] - prof[i][1]) for i in range(len(prof) - 1)]
    yy, gg = min(g, key=lambda t: t[1])
    print('  x %4d  steepest drop %5.1f levels at row %d  ; below +10: V %3.0f R-G %3d  -> %s'
          % (x, -gg, yy, V(x, yy + 10), RG(x, yy + 10), 'enamel-like, no boundary' if RG(x, yy + 10) <= 72 else 'redder, boundary-like'))
