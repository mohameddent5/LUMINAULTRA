"""Draw the tracking proof as a strip of seven equal panels, all at ONE scale.

Reads /tmp/tracking.json (written by script/prove-anchor-tracking.ts, so the picture and the printed numbers come from the
same run) and writes /downloads/tracking-strip.png.

Two things this renderer exists to get right, both of which the earlier ad hoc version got wrong:
  - seven equal panels, each framed on the same constant scale. A per-panel fit would hide exactly what the strip is for: if
    the mouth drifts 12 px, the mouth has to move 12 px in the picture.
  - the mouth is framed, not the whole canvas: the panel is fitted to the union of every pose's landmarks and outlines, so no
    pose can be cropped and no mouth can come out as a sliver.

  python3 script/render-tracking-strip.py
"""
import json
from PIL import Image, ImageDraw

SRC = "/tmp/tracking.json"
OUT = "/downloads/tracking-strip.png"

PW, PH = 330, 280          # one panel
COLS, ROWS = 4, 2
PAD = 10                   # panel inner margin
BG = (18, 20, 24)
PANEL = (32, 36, 42)
INK = (236, 239, 244)      # the design's outlines
LIP = (148, 163, 184)      # the landmarks the design was given
CURVE = (167, 139, 250)    # the smile curve
LABEL = (250, 204, 21)
GRID = (70, 78, 90)

d = json.load(open(SRC))
poses = d["poses"]

# One scale for every panel, from the union of everything that has to be visible in any of them.
xs, ys = [], []
for p in poses:
    for t in p["teeth"]:
        for q in t["outline"]:
            xs.append(q["x"]); ys.append(q["y"])
        for k in ("zenith", "incisal"):
            xs.append(t[k]["x"]); ys.append(t[k]["y"])
    for k in ("cornerR", "cornerL", "midline"):
        xs.append(p["landmarks"][k]["x"]); ys.append(p["landmarks"][k]["y"])
    for q in p["landmarks"]["lowerLip"]:
        xs.append(q["x"]); ys.append(q["y"])
    # The smile curve is NOT in the union box: it is carried well past the teeth, so framing on it would shrink the mouth to
    # fit a line. The panels frame the mouth and the teeth, and the curve is clipped by each panel's own edge.
x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
sx = (PW - 2 * PAD) / (x1 - x0)
sy = (PH - 2 * PAD - 16) / (y1 - y0)   # 16 px reserved for the panel's label
s = min(sx, sy)
# centre the union box in the panel
ox = PAD + ((PW - 2 * PAD) - (x1 - x0) * s) / 2 - x0 * s
oy = PAD + 16 + ((PH - 2 * PAD - 16) - (y1 - y0) * s) / 2 - y0 * s

W = COLS * PW
H = ROWS * PH
im = Image.new("RGB", (W, H), BG)
dr = ImageDraw.Draw(im)

def P(q, cx, cy):
    """A point in the source frame, mapped into the panel whose top-left corner is (cx, cy). One scale for every panel."""
    return (cx + ox + q["x"] * s, cy + oy + q["y"] * s)

for i, p in enumerate(poses):
    cx = (i % COLS) * PW
    cy = (i // COLS) * PH
    # each panel is drawn on its own image and pasted in, so a curve that runs past the teeth is clipped by the panel's edge
    # instead of being painted over its neighbour
    pan = Image.new("RGB", (PW, PH), PANEL)
    dr = ImageDraw.Draw(pan)
    cx = cy = 0
    dr.rectangle([1, 1, PW - 2, PH - 2], outline=GRID)
    dr.text((8, 4), p["name"].upper(), fill=LABEL)
    # the landmarks the design was handed: the two corners and the inner lower lip it sits on
    lm = p["landmarks"]
    dr.line([P(lm["cornerR"], cx, cy), P(lm["cornerL"], cx, cy)], fill=LIP, width=1)
    dr.line([P(q, cx, cy) for q in lm["lowerLip"]], fill=LIP, width=2)
    for k in ("cornerR", "cornerL"):
        q = P(lm[k], cx, cy)
        dr.ellipse([q[0] - 3, q[1] - 3, q[0] + 3, q[1] + 3], fill=LIP)
    # the design itself
    for t in p["teeth"]:
        dr.line([P(q, cx, cy) for q in t["outline"]] + [P(t["outline"][0], cx, cy)], fill=INK, width=2)
    if p.get("curve") and p.get("from") and p.get("to"):
        a, b, c, mx = p["curve"]["a"], p["curve"]["b"], p["curve"]["c"], p["curve"]["mx"]
        # The design carries the curve out to the corners of the smile, which is far wider than a panel framed on the teeth.
        # Here it is drawn only across the mouth plus a margin: the far arms of the parabola would otherwise cross the panel
        # as a stray diagonal and read as a drawing error rather than as the curve running past the teeth.
        xa = min(t["incisal"]["x"] for t in p["teeth"]) - 50
        xb = max(t["incisal"]["x"] for t in p["teeth"]) + 50
        pts = []
        for n in range(49):
            x = xa + (xb - xa) * n / 48
            pts.append(P({"x": x, "y": a * (x - mx) ** 2 + b * (x - mx) + c}, cx, cy))
        for n in range(0, len(pts) - 1, 2):   # dashed
            dr.line([pts[n], pts[n + 1]], fill=CURVE, width=2)
    im.paste(pan, ((i % COLS) * PW, (i // COLS) * PH))

# the eighth cell says what the colours are, and what the strip does and does not prove
cx = cy = 0
pan = Image.new("RGB", (PW, PH), PANEL)
dr = ImageDraw.Draw(pan)
im.paste(pan, ((len(poses) % COLS) * PW, (len(poses) // COLS) * PH))
dr.rectangle([1, 1, PW - 2, PH - 2], outline=GRID)
dr.text((cx + 8, cy + 6), "LEGEND", fill=LABEL)
dr.line([(cx + 8, cy + 26), (cx + 40, cy + 26)], fill=INK, width=2)
dr.text((cx + 46, cy + 20), "design outline", fill=INK)
dr.line([(cx + 8, cy + 44), (cx + 40, cy + 44)], fill=LIP, width=2)
dr.text((cx + 46, cy + 38), "landmarks given", fill=LIP)
dr.line([(cx + 8, cy + 62), (cx + 40, cy + 62)], fill=CURVE, width=2)
dr.text((cx + 46, cy + 56), "smile curve", fill=CURVE)
for n, line in enumerate([
    "ONE SCALE FOR ALL SEVEN.",
    "THE MOUTH IS MOVED BY HAND:",
    "ROLL, TURN, DRIFT, AND 1 PX",
    "OF LANDMARK NOISE.",
    "",
    "THIS IS NOT THE LIVE OVERLAY:",
    "NO CAMERA AND NO FACE.",
    "IT SHOWS THE DRAWING IS A",
    "CLOSED-FORM FUNCTION OF ITS",
    "ANCHORS AND DOES NOT WOBBLE.",
]):
    dr.text((cx + 8, cy + 90 + n * 14), line, fill=(200, 206, 216))

im.paste(pan, ((len(poses) % COLS) * PW, (len(poses) // COLS) * PH))
im.save(OUT)
print(f"wrote {OUT} {W}x{H}, {len(poses)} panels, one scale s={s:.3f} px per px, union box x {x0:.0f}-{x1:.0f} y {y0:.0f}-{y1:.0f}")
