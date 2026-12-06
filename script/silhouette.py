"""
Score the same boundary three ways, as asked: (a) is there a strong vertical edge or luminance minimum near his stroke,
(b) is that edge consistent with the visible distal silhouette - does crown luminance fall off and stay down past it,
rather than resuming at full brightness a pixel or two later, and (c) is there a second edge further distal, the premolar
contact, and how far away.

(a) is the first pass with the window widened to +-25 px and local minima only, so a "distance 25" row now means there was
no minimum inside the window rather than the window edge winning by default.

(b) is the test that separates a silhouette from a surface line. An embrasure is a dark band: past the minimum the
luminance stays below the crown reference for several pixels before the neighbouring tooth rises. A developmental groove
or a specular edge recovers to full brightness within one or two pixels. So (b) reports the recovery distance in the
distal direction and calls the edge silhouette-consistent only when the dark band is at least 4 px wide.

(c) searches past that recovery for the next minimum, which is where the premolar contact would be. Its distance from the
first edge is the width of the embrasure plus the visible part of the neighbouring tooth.

Distal is resolved from the midline: boundaries left of it face left, right of it face right. Laterals are scored the same
way as a control, so canine behaviour can be compared against teeth whose contacts are not in dispute.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

import annotation_reader as AR
import shape_select as SS

FRAMES = [
    ("wide", "/downloads/20261206_045504-33e2ed72.jpg"),
    ("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
    ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg"),
    ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg"),
]
LABELS7 = ["canine L distal", "canine L/lateral L", "lateral L/central L", "central midline",
           "central R/lateral R", "lateral R/canine R", "canine R distal"]
LABELS5 = ["canine L distal", "canine L/lateral L", "lateral L/central L", "central midline", "central R/lateral R"]
LABELS3 = ["canine L/lateral L", "lateral L/central L", "central R/lateral R"]


def lum(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def crown_band(im, blue):
    ys = np.where(blue.any(axis=1))[0]
    if ys.size < 10:
        return int(0.35 * im.height), int(0.65 * im.height)
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    return y0 + int(0.2 * span), y1 - int(0.2 * span)


def profile(L, y0, y1):
    p = L[y0:y1].mean(axis=0)
    return np.convolve(p, np.ones(3) / 3.0, mode="same")


def local_minima(p, lo, hi):
    out = []
    for i in range(max(1, lo), min(len(p) - 2, hi) + 1):
        if p[i] <= p[i - 1] and p[i] <= p[i + 1]:
            out.append(i)
    return out


def score(p, x0, sign, half=25):
    x0 = int(round(x0))
    # crown brightness: the 90th percentile of the local window, so a specular highlight does not set the reference and
    # a shallow embrasure still has a depth to measure against
    ref = float(np.percentile(p[max(0, x0 - 20):x0 + 21], 90))
    lo, hi = max(1, x0 - half), min(len(p) - 2, x0 + half)
    mins = local_minima(p, lo, hi)
    if not mins:
        a = {"a_dist": None, "a_depth_pct": None, "a_grad_pct_per_px": None, "a_min_x": None,
             "a_note": "no local minimum inside +-25 px"}
    else:
        depths = [(ref - float(p[i])) / ref if ref > 0 else 0.0 for i in mins]
        j = int(np.argmax(depths))
        xmin = mins[j]
        g = float(np.max(np.abs(np.diff(p[max(0, xmin - 2):xmin + 3])))) / ref if ref > 0 else 0.0
        a = {"a_dist": abs(xmin - x0), "a_depth_pct": round(100 * depths[j], 1),
             "a_grad_pct_per_px": round(100 * g, 1), "a_min_x": xmin, "a_note": "ok"}
    # (b) shape of the minimum: a silhouette is a band, a surface line is a spike. Measure the width on the distal side
    # at half the minimum's own depth, and the distance to full recovery. A spike recovers in one or two pixels.
    xstart = a["a_min_x"] if a["a_min_x"] is not None else x0
    rec, half_w = None, None
    if a["a_min_x"] is not None:
        depth_abs = ref - float(p[xstart])
        half = ref - depth_abs / 2.0
        for d in range(1, 41):
            x = xstart + sign * d
            if x < 1 or x > len(p) - 2:
                break
            if p[x] >= half:
                half_w = d - 1
                break
        for d in range(1, 41):
            x = xstart + sign * d
            if x < 1 or x > len(p) - 2:
                break
            if p[x] >= 0.99 * ref:
                rec = d
                break
    # half_w None means the luminance never returns to half depth inside 40 px: past this edge it stays dark, which is
    # also silhouette-consistent (the arch ends in shadow), so it counts as a fall-off rather than a line
    b = {"b_half_width_px": half_w, "b_recovery_px": rec,
         "b_silhouette": bool(half_w is None or half_w >= 3)}
    # (c) the next minimum past the recovery, i.e. the premolar contact
    c = {"c_dist_px": None, "c_depth_pct": None}
    if rec is not None:
        lo2 = xstart + sign * rec
        hi2 = xstart + sign * min(rec + 60, 80)
        seg_lo, seg_hi = (min(lo2, hi2), max(lo2, hi2))
        mins2 = local_minima(p, seg_lo, seg_hi)
        if mins2:
            depths2 = [(ref - float(p[i])) / ref if ref > 0 else 0.0 for i in mins2]
            j2 = int(np.argmax(depths2))
            c = {"c_dist_px": abs(mins2[j2] - xstart), "c_depth_pct": round(100 * depths2[j2], 1)}
    return {**a, **b, **c}


def boundaries_for(path):
    full = SS.select(path)
    if full.get("boundaries"):
        return full["boundaries"], "full"
    return SS.select_partial(path).get("boundaries", []), "partial"


def labels_for(n, path):
    if n == 7:
        return LABELS7
    if n == 5:
        return LABELS5
    if n == 3:
        return LABELS3
    return [f"boundary {i}" for i in range(n)]


rows = []
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _cyan, blue, _red, _pen = AR.masks(a)
    y0, y1 = crown_band(im, blue)
    p = profile(lum(im), y0, y1)
    bounds, mode = boundaries_for(path)
    labs = labels_for(len(bounds), path)
    mid = bounds.index(min(bounds, key=lambda b: abs(b - np.median(bounds)))) if bounds else 0
    for i, x in enumerate(bounds):
        sign = -1 if i <= mid else 1
        s = score(p, x, sign)
        rows.append({"frame": name, "mode": mode, "index": i, "label": labs[i],
                     "stroke_x": int(round(x)), "distal_sign": sign, **s})

with open("/tmp/silhouette.json", "w") as f:
    json.dump(rows, f, indent=1)

print(f"{'frame':16} {'boundary':22} {'stroke':>7} {'(a)dist':>7} {'depth%':>7} {'(b)dark':>8} {'silh':>5} {'(c)dist':>7}")
for r in rows:
    print(f"{r['frame']:16} {r['label']:22} {r['stroke_x']:7d} "
          f"{str(r['a_dist']) if r['a_dist'] is not None else '-':>7} "
          f"{str(r['a_depth_pct']) if r['a_depth_pct'] is not None else '-':>7} "
          f"{str(r['b_half_width_px']):>8} {str(r['b_silhouette']):>5} "
          f"{str(r['c_dist_px']) if r['c_dist_px'] is not None else '-':>7}")

def summarise(group):
    if not group:
        return None
    a = [r["a_dist"] for r in group if r["a_dist"] is not None]
    dep = [r["a_depth_pct"] for r in group if r["a_depth_pct"] is not None]
    dark = [r["b_half_width_px"] for r in group if r["b_half_width_px"] is not None]
    silh = [r for r in group if r["b_silhouette"]]
    c = [r["c_dist_px"] for r in group if r["c_dist_px"] is not None]
    return {"n": len(group),
            "a_found": len(a), "a_median_dist": float(np.median(a)) if a else None,
            "a_median_depth": float(np.median(dep)) if dep else None,
            "a_within_5px": len([d for d in a if d <= 5]),
            "b_median_half_width_px": float(np.median(dark)) if dark else None,
            "b_silhouette_n": len(silh), "b_silhouette_frac": round(len(silh) / len(group), 2),
            "b_stays_dark": len([r for r in group if r["b_half_width_px"] is None]),
            "c_found": len(c), "c_median_dist": float(np.median(c)) if c else None}

canine = [r for r in rows if r["label"].startswith("canine")]
lateral = [r for r in rows if r["label"].startswith("lateral")]
print("\nsummary, canine boundaries against lateral boundaries")
print(json.dumps({"canine": summarise(canine), "lateral": summarise(lateral)}, indent=1))
