"""
Two contrast numbers per frame, measured on the pixel distribution and not on row means, plus the test of whether the
wall finder was measuring the pen.

1. Embrasure depth: the crown level in the stroke band is the 90th percentile of luminance over the pixels of the band
   between the outermost strokes, and the depth of a minimum is (crown level - minimum) / crown level. Reported as the
   deepest such minimum within 20 px of each boundary stroke, in percent, per boundary and as a median.
2. Pen edge: the peak horizontal gradient of luminance across the pen stroke itself, same normalisation, so the two
   numbers are directly comparable. If the embrasure is a few percent and the pen edge tens of percent, no luminance wall
   finder can work; if the embrasure is in the teens, luminance carries the edge and the finder was at fault.
3. Outboard gradient test: the offset, in px, of the strongest horizontal gradient within 30 px outboard of each stroke.
   A wall finder that can only look outboard will lock onto that. If those offsets cluster at a fixed distance whatever
   the tooth, the finder was measuring the pen's own antialiased edge, not anatomy.

Row means are deliberately not used anywhere here: a row mean over a dental photograph is mostly lips, skin and
background, and it says almost nothing about the teeth.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

import annotation_reader as AR

FRAMES = [("wide", "/downloads/20261206_045504-33e2ed72.jpg"),
          ("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
          ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg"),
          ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg")]


def lum(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


strokes = {}
for r in json.load(open("/tmp/silhouette_mm.json")):
    strokes.setdefault(r["frame"], {})[r["label"]] = r["stroke_x"]

out = {}
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _c, blue, _r, _p = AR.masks(a)
    L = lum(im)
    ys = np.where(blue.any(axis=1))[0]
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    y0, y1 = y0 + int(0.2 * span), y1 - int(0.2 * span)
    items = sorted(strokes.get(name, {}).items(), key=lambda kv: kv[1])
    xs = [x for _l, x in items]
    band = L[y0:y1, xs[0]:xs[-1] + 1]
    crown = float(np.percentile(band, 90))
    p = np.convolve(band.mean(axis=0), np.ones(3) / 3.0, mode="same")
    rows = []
    for lab, x in items:
        i = x - xs[0]
        lo, hi = max(1, i - 20), min(len(p) - 2, i + 20)
        seg = p[lo:hi + 1]
        mins = [j for j in range(1, len(seg) - 1) if seg[j] <= seg[j - 1] and seg[j] <= seg[j + 1]]
        if mins:
            j = min(mins, key=lambda k: seg[k])
            depth = 100 * (crown - float(seg[j])) / crown
            moff = (lo + j) - i
        else:
            depth, moff = 0.0, None
        # the pen's own edge: strongest gradient within +-6 px of the stroke centre
        pen_lo, pen_hi = max(1, i - 6), min(len(p) - 2, i + 6)
        pen_grad = 100 * float(np.max(np.abs(np.diff(p[pen_lo:pen_hi + 1])))) / crown if crown > 0 else 0.0
        # outboard: strongest gradient 2 to 30 px to either side
        cand = []
        for side in (-1, 1):
            r_lo, r_hi = (max(1, i - 30), max(2, i - 2)) if side < 0 else (min(len(p) - 2, i + 2), min(len(p) - 1, i + 30))
            if r_hi - r_lo < 3:
                continue
            g = np.abs(np.diff(p[r_lo:r_hi + 1]))
            j = int(np.argmax(g))
            cand.append((float(g[j]), (r_lo + j + 1) - i))
        best = max(cand, key=lambda t: t[0]) if cand else (0.0, None)
        rows.append({"boundary": lab, "stroke_x": x, "min_offset_px": moff, "depth_pct": round(depth, 1),
                     "pen_grad_pct": round(pen_grad, 1),
                     "outboard_grad_pct": round(100 * best[0] / crown, 1) if crown > 0 else 0.0,
                     "outboard_offset_px": best[1]})
    depths = [r["depth_pct"] for r in rows]
    offs = [abs(r["outboard_offset_px"]) for r in rows if r["outboard_offset_px"] is not None]
    out[name] = {"crown_level_p90": round(crown, 1), "band_y": [y0, y1],
                 "median_embrasure_depth_pct": round(float(np.median(depths)), 1) if depths else None,
                 "max_embrasure_depth_pct": round(float(np.max(depths)), 1) if depths else None,
                 "median_pen_grad_pct": round(float(np.median([r["pen_grad_pct"] for r in rows])), 1) if rows else None,
                 "median_outboard_offset_px": round(float(np.median(offs)), 1) if offs else None,
                 "outboard_offsets_px": offs, "rows": rows}
    print(name, json.dumps({k: v for k, v in out[name].items() if k not in ("rows",)}))

with open("/tmp/embrasure_contrast.json", "w") as f:
    json.dump(out, f, indent=1)

print("\nper boundary: embrasure depth, pen edge gradient, strongest outboard gradient and where it sits")
for name, d in out.items():
    print(f"-- {name}, crown level (90th pct of the band) {d['crown_level_p90']}")
    for r in d["rows"]:
        print(f"   {r['boundary']:22} min {str(r['min_offset_px']):>4} px  depth {r['depth_pct']:5.1f}%  "
              f"pen {r['pen_grad_pct']:5.1f}%  outboard {r['outboard_grad_pct']:5.1f}% at {r['outboard_offset_px']} px")
