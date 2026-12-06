"""
Independent crown walls from redness rather than luminance.

Luminance failed on these frames: the row luminance inside his band averages about 75 of 255 and the brightest row in the
whole photograph averages 142, so a crown is not a bright object against a dark embrasure and the detector locked onto
shallow dips a fixed distance outboard of every stroke.

Enamel and gingiva differ far more in redness than in brightness. Redness is R - (G + B) / 2, smoothed along the row. The
interproximal papilla is the reddest thing between two crowns, so for each row the wall of a tooth is the local maximum of
redness within 20 px outboard of each stroke, and the tooth's width at that row is the distance between its two walls. The
height of contour is the row where that width is largest, and the printed width is the median over rows within 0.5 px of
the maximum.

Validation is the same as for the luminance attempt and is the point of it: signed offsets of each segmented wall from his
stroke, per tooth, in millimetres. A correct independent segmentation should reproduce his central and lateral strokes and
pull the canine's distal wall mesially. Nothing here is tuned to produce that; the window and the redness measure are fixed
before the offsets are read.

RESULT, also negative, and with the same tell as the luminance attempt: every tooth on the wide frame comes out 1.83 mm
wider than his interval, the left wall sits 0.92 mm outboard on five of six teeth and the right wall exactly 0.00 on four
of six. 0.92 mm is 18 px against a 20 px window: the argmax is landing on the window edge, which means there is no local
extremum of redness inside the window either. Both channels are monotone within a millimetre of his strokes on these
frames, which is the same fact the three-way image test found from the other direction.

The consequence is the useful part: a one-dimensional row profile cannot find these walls in either channel, so the
height-of-contour mode has to take its outline from a two-dimensional crown segmentation - the app's own finder path - and
not from profiling a row.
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
WINDOW = 20


def redness(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return a[..., 0] - 0.5 * (a[..., 1] + a[..., 2])


def band_rows(blue, im):
    ys = np.where(blue.any(axis=1))[0]
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    return y0 + int(0.2 * span), y1 - int(0.2 * span)


def red_peaks(row, lo, hi, k=5):
    """Local maxima of the smoothed redness in [lo, hi]."""
    lo, hi = max(2, lo), min(len(row) - 3, hi)
    if hi - lo < 5:
        return []
    s = np.convolve(row[lo:hi + 1], np.ones(k) / k, mode="same")
    out = []
    for i in range(2, len(s) - 2):
        if s[i] >= s[i - 1] and s[i] >= s[i + 1]:
            out.append((lo + i, float(s[i])))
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
    R = redness(im)
    y0, y1 = band_rows(blue, im)
    items = sorted(strokes.get(name, {}).items(), key=lambda kv: kv[1])
    xs = [x for _l, x in items]
    labels = [l for l, _x in items]
    k = ks[name]
    teeth = []
    for i in range(len(xs) - 1):
        xl, xr = xs[i], xs[i + 1]
        widths, ol, orr = [], [], []
        for y in range(y0, y1):
            pl = red_peaks(R[y], xl - WINDOW, xl + 2)
            pr = red_peaks(R[y], xr - 2, xr + WINDOW)
            if not pl or not pr:
                continue
            lw = max(pl, key=lambda t: t[1])[0]
            rw = max(pr, key=lambda t: t[1])[0]
            if rw - lw <= 0:
                continue
            widths.append(rw - lw)
            ol.append(lw - xl)
            orr.append(rw - xr)
        if not widths:
            continue
        w = np.array(widths, dtype=float)
        wmax = float(w.max())
        plateau = w >= wmax - 0.5
        teeth.append({"tooth": SIX[i] if len(xs) == 7 and i < 6 else labels[i] + " / " + labels[i + 1],
                      "contact_px": float(xr - xl), "hoc_px": round(float(np.median(w[plateau])), 1),
                      "plateau_rows": int(plateau.sum()), "rows_found": len(widths), "band_rows": int(y1 - y0),
                      "left_off_mm": round(float(np.median(ol)) / k, 2),
                      "right_off_mm": round(float(np.median(orr)) / k, 2)})
    for t in teeth:
        t["hoc_mm"] = round(t["hoc_px"] / k, 2)
        t["contact_mm"] = round(t["contact_px"] / k, 2)
        t["diff_mm"] = round(t["hoc_mm"] - t["contact_mm"], 2)
    out.append({"frame": name, "k_px_per_mm": k, "band_y": [y0, y1], "teeth": teeth})

with open("/tmp/crown_redness.json", "w") as f:
    json.dump(out, f, indent=1)

print(f"{'frame':16} {'tooth':12} {'contact':>7} {'hoc':>6} {'diff':>6} {'plateau':>8} {'left mm':>8} {'right mm':>9}")
for f in out:
    for t in f["teeth"]:
        print(f"{f['frame']:16} {t['tooth']:12} {t['contact_mm']:7.2f} {t['hoc_mm']:6.2f} {t['diff_mm']:6.2f} "
              f"{t['plateau_rows']:8d} {t['left_off_mm']:8.2f} {t['right_off_mm']:9.2f}")

print("\nratios at the height of contour, from redness")
for f in out:
    by = {t["tooth"]: t for t in f["teeth"]}
    r = {}
    for a_, b_ in (("canine L", "lateral L"), ("lateral L", "central L"),
                   ("central R", "lateral R"), ("lateral R", "canine R")):
        if a_ in by and b_ in by:
            r[f"{a_}/{b_}"] = round(by[a_]["hoc_px"] / by[b_]["hoc_px"], 3)
    print(f["frame"], json.dumps(r))
