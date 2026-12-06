"""
Walls read off a projected profile instead of a single row, at three row-window heights.

The contrast measurement settled where the signal lives: an embrasure sits 25 to 66 percent below the crown level in a
horizontally projected profile over a band of rows, while a single row is noisy enough that the nearest deep minimum
wanders and the argmax ends up on the search window's edge. So this reads the walls from the projection.

For a row window of height H centred on row y, the projection is the mean luminance across those rows, smoothed along x.
For each boundary stroke the wall is the NEAREST local minimum within 20 px whose depth is at least 15 percent of the
window's 90th percentile - 15 percent because every embrasure measured on these frames is at least 25 percent deep and the
pen edge is under 3, so the threshold separates them without tuning. A tooth's width at that window is the distance between
its two walls, the height of contour is the window that gives the widest tooth, and the printed width is the median over
windows within 0.5 px of that maximum.

Run at H = 20, 40 and 80 rows because that is the test that decides whether the projection is measuring a wall at all: a
wall that sits in the same place at all three heights is a vertical structure in the image, and a wall that moves with the
window is a curved boundary averaged into a slope, which is a property of the window and not of the tooth. A canine curves,
so this is where it would show.

Validation is the usual one and is the point: signed offsets of each wall from his stroke, per tooth, in millimetres.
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
HEIGHTS = (20, 40, 80)
WINDOW = 20
DEPTH = 0.15


def lum(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def projection(L, y0, y1, x0, x1):
    return np.convolve(L[y0:y1, x0:x1].mean(axis=0), np.ones(5) / 5.0, mode="same")


def wall(p, i, lo_off, hi_off, ref):
    lo, hi = max(1, i + lo_off), min(len(p) - 2, i + hi_off)
    best = None
    for j in range(lo, hi + 1):
        if p[j] <= p[j - 1] and p[j] <= p[j + 1] and (ref - p[j]) / ref >= DEPTH:
            d = abs(j - i)
            if best is None or d < best[0]:
                best = (d, j)
    return None if best is None else best[1]


strokes = {}
for r in json.load(open("/tmp/silhouette_mm.json")):
    strokes.setdefault(r["frame"], {})[r["label"]] = r["stroke_x"]
ks = {r["frame"]: r["k"] for r in json.load(open("/tmp/silhouette_mm.json"))}

out = []
by_height = {}
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _c, blue, _r, _p = AR.masks(a)
    L = lum(im)
    ys = np.where(blue.any(axis=1))[0]
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    by0, by1 = y0 + int(0.2 * span), y1 - int(0.2 * span)
    items = sorted(strokes.get(name, {}).items(), key=lambda kv: kv[1])
    xs = [x for _l, x in items]
    labels = [l for l, _x in items]
    k = ks[name]
    x_lo, x_hi = max(0, xs[0] - 30), min(L.shape[1], xs[-1] + 30)
    for H in HEIGHTS:
        wallpos = {lab: {} for lab, _ in items}
        for yc in range(by0, max(by0 + 1, by1 - H), 8):
            p = projection(L, yc, yc + H, x_lo, x_hi)
            ref = float(np.percentile(p, 90))
            if ref <= 0:
                continue
            for lab, x in items:
                i = x - x_lo
                wallpos[lab][yc] = (wall(p, i, -WINDOW, 2, ref), wall(p, i, -2, WINDOW, ref))
        teeth = []
        for i in range(len(xs) - 1):
            l_lab, r_lab = labels[i], labels[i + 1]
            widths, offs_l, offs_r = [], [], []
            for yc, (wl_l, _wl_r) in wallpos[l_lab].items():
                if r_lab not in wallpos or yc not in wallpos[r_lab]:
                    continue
                _wr_l, wr_r = wallpos[r_lab][yc]
                if wl_l is None or wr_r is None:
                    continue
                left, right = wl_l + x_lo, wr_r + x_lo
                if right - left <= 0:
                    continue
                widths.append(right - left)
                offs_l.append(left - xs[i])
                offs_r.append(right - xs[i + 1])
            if not widths:
                continue
            w = np.array(widths, float)
            wmax = float(w.max())
            plateau = w >= wmax - 0.5
            teeth.append({"tooth": SIX[i] if len(xs) == 7 and i < 6 else labels[i] + " / " + labels[i + 1],
                          "contact_px": float(xs[i + 1] - xs[i]),
                          "hoc_px": round(float(np.median(w[plateau])), 1),
                          "plateau_windows": int(plateau.sum()), "windows": len(widths),
                          "left_off_mm": round(float(np.median(offs_l)) / k, 2),
                          "right_off_mm": round(float(np.median(offs_r)) / k, 2),
                          "hoc_mm": round(float(np.median(w[plateau])) / k, 2),
                          "contact_mm": round(float(xs[i + 1] - xs[i]) / k, 2)})
        for t in teeth:
            t["diff_mm"] = round(t["hoc_mm"] - t["contact_mm"], 2)
        out.append({"frame": name, "k_px_per_mm": k, "height": H, "teeth": teeth})
        by_height.setdefault(name, {})[H] = teeth

with open("/tmp/projected_walls.json", "w") as f:
    json.dump(out, f, indent=1)

print("wall offsets from his strokes, per tooth, at three row-window heights (mm, signed)")
for name, hs in by_height.items():
    teeth = {}
    for H, rows in hs.items():
        for t in rows:
            teeth.setdefault(t["tooth"], {})[H] = t
    print(f"-- {name}")
    for tooth, per in teeth.items():
        cells = []
        for H in HEIGHTS:
            t = per.get(H)
            cells.append(f"H{H} L{t['left_off_mm']:+.2f} R{t['right_off_mm']:+.2f}" if t else f"H{H} -")
        print(f"   {tooth:12} " + "   ".join(cells))

print("\nwidth difference from the contact width, and the ratios, per height")
for name, hs in by_height.items():
    for H, rows in hs.items():
        by = {t["tooth"]: t for t in rows}
        r = {}
        for a_, b_ in (("canine L", "lateral L"), ("lateral L", "central L"),
                       ("central R", "lateral R"), ("lateral R", "canine R")):
            if a_ in by and b_ in by:
                r[f"{a_}/{b_}"] = round(by[a_]["hoc_px"] / by[b_]["hoc_px"], 3)
        print(f"{name:16} H{H:<3} " + ", ".join(f"{t['tooth']} {t['diff_mm']:+.2f}" for t in rows)
              + "  ratios " + json.dumps(r))
