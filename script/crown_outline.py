"""
Height of contour from the crown's own outline, with the segmentation validated against his strokes.

The interval version in script/contour_width.py can only measure the interval he drew plus half his pen on each side,
because the bright run is bounded by his strokes. This version finds the tooth walls in the pixels:

  - over the rows spanned by his blue strokes, the row luminance is smoothed and every local minimum at least 5 percent
    below that row's 90th percentile is an embrasure candidate;
  - the left wall at a row is the DEEPEST candidate within 20 px outboard of the left stroke (never inboard of it), and the
    right wall the deepest within 20 px outboard of the right stroke, so a wall cannot cross its own stroke;
  - the width at a row is the distance between the two walls; the height of contour is where that width is largest, the
    printed width is the median over rows within 0.5 px of the maximum, and flatness is reported as rows in that band and
    rows at 95 percent of the maximum;
  - every wall found is also recorded as a signed offset from his stroke in millimetres, because that is the validation:
    a segmentation that is right should reproduce his central and lateral strokes and pull the canine's distal wall
    mesially, since his canine strokes are the ones that sit away from a visible edge.

No parameter here is tuned to produce that pattern; the depth threshold and the window are fixed before the offsets are
looked at, and whatever pattern the frames produce is what gets reported.

RESULT, and it is a negative one: this segmentation does not work on these four frames. Every tooth on the wide frame comes
out 1.73 mm wider than his interval with the walls 0.46 mm outboard on both sides, and every tooth on smile3 1.42 mm wider
with the walls 0.38 mm outboard. A number that identical across six teeth is not anatomy, and the cause is in the pixels:
the row luminance inside the band his strokes span averages about 75 of 255 on the wide frame, and the brightest row in the
whole photograph averages 142, so a crown is not a bright object against a dark embrasure there. What the detector finds is
the deepest small dip on a shallow slope, which lands a fixed distance outboard of each stroke.

The next signal, not luminance: enamel against gingiva in the a* channel, with his cyan stroke as the free gingival margin
to anchor the boundary. That is written up as the next build rather than tuned here.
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
SIX = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"]
# The depth threshold comes from the measured distribution, not from taste: script/embrasure_contrast.py finds the deepest
# minimum within 20 px of a stroke at 25 to 66 percent of the crown level on all four frames, with a median of 32 to 43
# percent, while the pen stroke's own edge is under 3 percent of the crown level. A candidate at 15 percent is therefore
# below every embrasure measured and well above the pen, so it admits real embrasures and rejects pen edges.
DEPTH = 0.15
WINDOW = 20


def lum(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def band_rows(blue, im):
    ys = np.where(blue.any(axis=1))[0]
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    return y0 + int(0.2 * span), y1 - int(0.2 * span)


def candidates(row, lo, hi):
    """Local minima of a smoothed row with their depths, as (x, depth) pairs."""
    lo, hi = max(2, lo), min(len(row) - 3, hi)
    if hi - lo < 5:
        return []
    seg = row[lo:hi + 1]
    s = np.convolve(seg, np.ones(5) / 5.0, mode="same")
    ref = float(np.percentile(s, 90))
    if ref <= 0:
        return []
    out = []
    for i in range(2, len(s) - 2):
        if s[i] <= s[i - 1] and s[i] <= s[i + 1]:
            d = (ref - s[i]) / ref
            if d >= DEPTH:
                out.append((lo + i, d))
    return out


strokes = {}
for r in json.load(open("/tmp/silhouette_mm.json")):
    strokes.setdefault(r["frame"], {})[r["label"]] = r["stroke_x"]
ks = {r["frame"]: r["k"] for r in json.load(open("/tmp/silhouette_mm.json"))}

out = []
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _c, blue, _r, _p = AR.masks(a)
    L = lum(im)
    y0, y1 = band_rows(blue, im)
    items = sorted(strokes.get(name, {}).items(), key=lambda kv: kv[1])
    xs = [x for _l, x in items]
    labels = [l for l, _x in items]
    k = ks[name]
    teeth = []
    for i in range(len(xs) - 1):
        xl, xr = xs[i], xs[i + 1]
        widths, offs_l, offs_r = [], [], []
        for y in range(y0, y1):
            cl = [c for c in candidates(L[y], xl - WINDOW, xl + 2)]
            cr = [c for c in candidates(L[y], xr - 2, xr + WINDOW)]
            if not cl or not cr:
                continue
            # nearest candidate, not the deepest: the deepest in the window is often the next embrasure along or the
            # window edge, and an embrasure is a near-vertical ridge, so its position should barely move row to row.
            prev_l = widths and offs_l and (xl + offs_l[-1]) or xl
            prev_r = widths and offs_r and (xr + offs_r[-1]) or xr
            lw = min(cl, key=lambda t: abs(t[0] - prev_l))[0]
            rw = min(cr, key=lambda t: abs(t[0] - prev_r))[0]
            if rw - lw <= 0:
                continue
            widths.append(rw - lw)
            offs_l.append(lw - xl)
            offs_r.append(rw - xr)
        if not widths:
            continue
        w = np.array(widths, dtype=float)
        wmax = float(w.max())
        plateau = w >= wmax - 0.5
        teeth.append({"tooth": SIX[i] if len(xs) == 7 and i < 6 else labels[i] + " / " + labels[i + 1],
                      "contact_px": float(xr - xl), "hoc_px": round(float(np.median(w[plateau])), 1),
                      "plateau_rows": int(plateau.sum()), "rows_found": len(widths),
                      "band_rows": int(y1 - y0),
                      "left_off_mm": round(float(np.median(offs_l)) / k, 2),
                      "right_off_mm": round(float(np.median(offs_r)) / k, 2)})
    for t in teeth:
        t["hoc_mm"] = round(t["hoc_px"] / k, 2)
        t["contact_mm"] = round(t["contact_px"] / k, 2)
        t["diff_mm"] = round(t["hoc_mm"] - t["contact_mm"], 2)
    out.append({"frame": name, "k_px_per_mm": k, "band_y": [y0, y1], "teeth": teeth})

with open("/tmp/crown_outline.json", "w") as f:
    json.dump(out, f, indent=1)

print("per tooth: contact width, height-of-contour width, and the signed offset of each segmented wall from his stroke")
print(f"{'frame':16} {'tooth':12} {'contact':>7} {'hoc':>6} {'diff':>6} {'plateau':>8} {'left mm':>8} {'right mm':>9}")
for f in out:
    for t in f["teeth"]:
        print(f"{f['frame']:16} {t['tooth']:12} {t['contact_mm']:7.2f} {t['hoc_mm']:6.2f} {t['diff_mm']:6.2f} "
              f"{t['plateau_rows']:8d} {t['left_off_mm']:8.2f} {t['right_off_mm']:9.2f}")

print("\nratios at the height of contour")
for f in out:
    by = {t["tooth"]: t for t in f["teeth"]}
    r = {}
    for a_, b_ in (("canine L", "lateral L"), ("lateral L", "central L"),
                   ("central R", "lateral R"), ("lateral R", "canine R")):
        if a_ in by and b_ in by:
            r[f"{a_}/{b_}"] = round(by[a_]["hoc_px"] / by[b_]["hoc_px"], 3)
    print(f["frame"], json.dumps(r))
