"""Gridded crops for a hand trace of the incisal edge.

Nothing here detects anything. It draws the frame at a chosen zoom with the row and column numbers printed
on it, so a person can read the edge off the picture and write the row down. The rows it prints are frame
rows, the same rows the detectors report, so a hand trace and a detector can be compared without conversion.

  python3 script/make-incisal-grid.py 21 3 735 980 220 480
  python3 script/make-incisal-grid.py 21 8 745 865 330 430

Arguments: label, zoom, x0, x1, y0, y1 (frame coordinates, inclusive-exclusive).
Writes /downloads/incisal-grid-<label>-<zoom>x.png.
"""
import sys

from PIL import Image, ImageDraw

FRAME = 'client/public/samples/clinical-sample.png'

label, zoom = sys.argv[1], int(sys.argv[2])
x0, x1, y0, y1 = (int(v) for v in sys.argv[3:7])

im = Image.open(FRAME).convert('RGB')
crop = im.crop((x0, y0, x1, y1))
w, h = crop.size
big = crop.resize((w * zoom, h * zoom), Image.NEAREST)
d = ImageDraw.Draw(big)

for x in range(x0, x1):
    if x % 10 == 0:
        X = (x - x0) * zoom
        d.line([(X, 0), (X, h * zoom)], fill=(0, 160, 255) if x % 50 else (255, 0, 255), width=1)
        d.text((X + 2, 2), str(x), fill=(0, 0, 0))
for y in range(y0, y1):
    if y % 5 == 0:
        Y = (y - y0) * zoom
        d.line([(0, Y), (w * zoom, Y)], fill=(0, 160, 255) if y % 25 else (255, 0, 255), width=1)
        d.text((2, Y + 1), str(y), fill=(0, 0, 0))

out = f'/downloads/incisal-grid-{label}-{zoom}x.png'
big.save(out)
print(f'{out}  frame x{x0}-{x1} y{y0}-{y1} at {zoom}x, {w * zoom}x{h * zoom} px')
print(f'  vertical lines every 10 columns (magenta every 50), horizontal every 5 rows (magenta every 25)')
