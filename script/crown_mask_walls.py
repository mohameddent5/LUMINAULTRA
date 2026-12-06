"""
Walls from the tooth-colour mask, which is the app's own segmentation and does not read his strokes.

script/tooth_region.py classifies each pixel on its own colour (high value, low saturation, white-to-yellow hue) and joins
tooth pixels into connected regions. That mask is a two-dimensional crown segmentation and it is independent of his strokes,
so the edges it produces are edges the strokes did not choose.

For each row, a stroke's wall is the nearest mask edge - a tooth-to-not-tooth transition - within 25 px of the stroke. The
tooth's width at that row is the distance between its two walls, the height of contour is the row where that width is
largest, and the printed width is the median over the rows within 0.5 px of the maximum, with the plateau and 95-percent
counts reported as flatness.

Validation is the same as every other attempt: signed offsets of each wall from his stroke, per tooth, in millimetres. A
mask that is right should reproduce his central and lateral strokes and pull the canine's distal wall mesially.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

import annotation_reader as AR
import tooth_region as TR

FRAMES = [("wide", "/downloads/20261206_045504-33e2ed72.jpg"),
          ("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
          ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg"),
          ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg")]
SIX = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"]
WINDOW = 25


def mask_of(im):
    rgb = np.asarray(im.convert("RGB")).astype(float)
    clean, _cuts = TR.classify(rgb)
    return clean


strokes = {}
for r in json.load(open("/tmp/silhouette_mm.json")):
    strokes.setdefault(r["frame"], {})[r["label"]] = r["stroke_x"]
ks = {r["frame"]: r["k"] for r in json.load(open("/tmp/silhouette_mm.json"))}

out = []
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _c, blue, _r, _p = AR.masks(a)
    mask = mask_of(im)
    ys = np.where(blue.any(axis=1))[0]
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    by0, by1 = y0 + int(0.2 * span), y1 - int(0.2 * span)
    items = sorted(strokes.get(name, {}).items(), key=lambda kv: kv[1])
    xs = [x for _l, x in items]
    labels = [l for l, _x in items]
    k = ks[name]
    teeth = []
    for i in range(len(xs) - 1):
        widths, ol, orr = [], [], []
        for y in range(by0, by1):
            row = mask[y]
            edges = [x for x in range(1, len(row)) if row[x] != row[x - 1]]
            lefts = [e for e in edges if abs(e - xs[i]) <= WINDOW]
            rights = [e for e in edges if abs(e - xs[i + 1]) <= WINDOW]
            if not lefts or not rights:
                continue
            lw = min(lefts, key=lambda e: abs(e - xs[i]))
            rw = min(rights, key=lambda e: abs(e - xs[i + 1]))
            if rw - lw <= 0:
                continue
            widths.append(rw - lw)
            ol.append(lw - xs[i])
            orr.append(rw - xs[i + 1])
        if not widths:
            continue
        w = np.array(widths, float)
        wmax = float(w.max())
        plateau = w >= wmax - 0.5
        # the offsets at the widest row, not only the median: the median hides where the 1.7 to 2.4 mm excess comes from
        jmax = int(np.argmax(w))
        teeth.append({"tooth": SIX[i] if len(xs) == 7 and i < 6 else labels[i] + " / " + labels[i + 1],
                      "contact_px": float(xs[i + 1] - xs[i]), "hoc_px": round(float(np.median(w[plateau])), 1),
                      "plateau_rows": int(plateau.sum()), "rows_95pct": int((w >= 0.95 * wmax).sum()),
                      "rows_found": len(widths), "band_rows": int(by1 - by0),
                      "left_off_mm": round(float(np.median(ol)) / k, 2),
                      "right_off_mm": round(float(np.median(orr)) / k, 2),
                      "left_off_widest_mm": round(float(ol[jmax]) / k, 2),
                      "right_off_widest_mm": round(float(orr[jmax]) / k, 2)})
    for t in teeth:
        t["hoc_mm"] = round(t["hoc_px"] / k, 2)
        t["contact_mm"] = round(t["contact_px"] / k, 2)
        t["diff_mm"] = round(t["hoc_mm"] - t["contact_mm"], 2)
    cov = float(mask[by0:by1].mean())
    out.append({"frame": name, "k_px_per_mm": k, "mask_coverage_in_band": round(cov, 3), "teeth": teeth})
    print(json.dumps({"frame": name, "mask_coverage_in_band": round(cov, 3), "teeth": len(teeth)}))

with open("/tmp/crown_mask_walls.json", "w") as f:
    json.dump(out, f, indent=1)

print(f"\n{'frame':16} {'tooth':12} {'contact':>7} {'hoc':>6} {'diff':>6} {'plateau':>8} {'95%':>5} {'med L':>7} {'med R':>7} {'wide L':>7} {'wide R':>7}")
for f in out:
    for t in f["teeth"]:
        print(f"{f['frame']:16} {t['tooth']:12} {t['contact_mm']:7.2f} {t['hoc_mm']:6.2f} {t['diff_mm']:6.2f} "
              f"{t['left_off_mm']:7.2f} {t['right_off_mm']:7.2f} "
              f"{t['left_off_widest_mm']:7.2f} {t['right_off_widest_mm']:7.2f}")

print("\nratios at the height of contour, from the mask")
for f in out:
    by = {t["tooth"]: t for t in f["teeth"]}
    r = {}
    for a_, b_ in (("canine L", "lateral L"), ("lateral L", "central L"),
                   ("central R", "lateral R"), ("lateral R", "canine R")):
        if a_ in by and b_ in by:
            r[f"{a_}/{b_}"] = round(by[a_]["hoc_px"] / by[b_]["hoc_px"], 3)
    print(f["frame"], json.dumps(r))
