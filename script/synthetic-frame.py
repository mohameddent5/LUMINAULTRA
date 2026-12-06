"""
A synthetic stranger frame: six anterior teeth marked in his convention, at widths and a scale that appear on none of
the four plates the fit was checked on. It exists so the browser path (frameStrokes.ts) can be exercised end to end
without putting a patient photograph anywhere near the repository or the test.

The numbers are chosen, not measured: widths are the papers' profile at k = 40 px/mm with a small deliberate error, so
the fit has something to find and the result is arithmetic rather than a claim about a mouth. It is not a photograph
and must never be read as one.
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw

W, H = 2200, 900
K = 40.0
PROFILE = [8.0, 7.0, 9.0, 9.0, 7.0, 8.0]
# a small error per tooth, so the frame is not self-consistent to the last decimal
ERR = [1.020, 0.985, 1.012, 0.978, 1.015, 0.990]
widths_px = [round(PROFILE[i] * ERR[i] * K) for i in range(6)]
x0 = 180
bounds = [x0]
for w in widths_px:
    bounds.append(bounds[-1] + w)

im = Image.new("RGB", (W, H), (198, 148, 128))
d = ImageDraw.Draw(im)
# the arch: a light band where the crowns are, so the frame is not a flat field
top = 260
d.rounded_rectangle([bounds[0] - 120, top - 40, bounds[-1] + 120, top + 330], radius=90, fill=(236, 226, 216))

BLUE = (40, 80, 235)
RED = (205, 30, 45)
CYAN = (30, 210, 225)

# contact strokes: two per embrasure, 12 px apart, which is 0.3 mm at this scale - inside his 1.3-1.8 mm bracket only
# because the pair is drawn at the boundary itself; the clustering gap merges them into one boundary either way
for b in bounds:
    for dx in (0, 12):
        d.rectangle([b + dx - 2, top + 40, b + dx + 2, top + 260], fill=BLUE)

# incisal stroke across the crowns, with a break over the left canine: its incisal edge is off the frame's left edge,
# so the leftmost width is a minimum
d.rectangle([bounds[0] + 6, top + 250, bounds[0] + 150, top + 256], fill=RED)
d.rectangle([bounds[0] + 210, top + 248, bounds[-1] - 6, top + 254], fill=RED)

# gingival margin, high and slightly scalloped
for i in range(len(bounds) - 1):
    a, b = bounds[i] + 8, bounds[i + 1] - 8
    d.arc([a, top - 30, b, top + 30], 200, 340, fill=CYAN, width=5)

out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/stranger_frame.png"
im.save(out)
with open("/tmp/stranger_frame.rgba", "wb") as f:
    f.write(im.convert("RGBA").tobytes())
print(json.dumps({
    "png": out, "width": W, "height": H, "k_px_per_mm": K,
    "widths_px": widths_px,
    "widths_mm": [round(w / K, 2) for w in widths_px],
    "boundaries_px": bounds,
    "note": "synthetic; not a photograph and not a mouth",
}))
