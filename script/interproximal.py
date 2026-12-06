"""
Does his stroke sit on interproximal evidence in the pixels, or where he knows the contact to be?

For every boundary in the selected set on every annotated frame: search a window of plus or minus 15 px for the deepest
local luminance minimum (an embrasure is a shadow), and report three numbers - the distance from his stroke to that
minimum, how deep the minimum is relative to the local crown luminance, and how strong the horizontal gradient is there.

Why it matters: if his canine boundaries sit on real minima with depth, he drew what he saw, and a photo-based ratio
measured on casts does not transfer to his capture conditions. If they sit in flat enamel with no minimum inside the
window, he drew where he knows the contact to be rather than where he can see it, and a ratio built from those strokes is
measuring his priors. Nothing here decides which; it measures the pixels and reports per boundary.

Luminance is Rec.601 over RGB. The crown band is the vertical middle of his blue strokes' own extent, so the band comes
from where he marked rather than from a guess about the frame.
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


def lum(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def crown_band(im, blue):
    """Rows between the top and bottom of his blue strokes, trimmed to the middle 60 percent."""
    ys = np.where(blue.any(axis=1))[0]
    if ys.size < 10:
        return int(0.35 * im.height), int(0.65 * im.height)
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    return y0 + int(0.2 * span), y1 - int(0.2 * span)


def profile(L, y0, y1):
    band = L[y0:y1]
    p = band.mean(axis=0)
    k = np.ones(3) / 3.0
    return np.convolve(p, k, mode="same")


def measure(p, x0, half=15):
    lo, hi = max(0, int(x0) - half), min(len(p) - 1, int(x0) + half)
    win = p[lo:hi + 1]
    ref = float(np.median(win))
    i = int(np.argmin(win))
    xmin = lo + i
    depth = (ref - float(win[i])) / ref if ref > 0 else 0.0
    grad = float(np.max(np.abs(np.diff(win)))) / ref if ref > 0 and win.size > 1 else 0.0
    return {"stroke_x": round(float(x0), 1), "min_x": xmin, "dist_px": abs(xmin - round(float(x0))),
            "depth_pct": round(100 * depth, 1), "grad_pct_per_px": round(100 * grad, 1)}


def boundaries_for(path):
    full = SS.select(path)
    if full.get("boundaries"):
        return full["boundaries"], full.get("n_subsets", 0), "full"
    part = SS.select_partial(path)
    return part.get("boundaries", []), 0, "partial"


rows = []
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _cyan, blue, _red, _pen = AR.masks(a)
    y0, y1 = crown_band(im, blue)
    p = profile(lum(im), y0, y1)
    bounds, n_subsets, mode = boundaries_for(path)
    for i, x in enumerate(bounds):
        m = measure(p, x)
        label = LABELS7[i] if len(bounds) == 7 else f"boundary {i}"
        rows.append({"frame": name, "mode": mode, "index": i, "label": label, **m})
    print(json.dumps({"frame": name, "mode": mode, "boundaries": len(bounds), "band_y": [y0, y1]}))

with open("/tmp/interproximal.json", "w") as f:
    json.dump(rows, f, indent=1)

print("\nper boundary: distance from his stroke to the deepest luminance minimum in +-15 px, depth of that minimum, "
      "horizontal gradient there")
print(f"{'frame':16} {'boundary':22} {'stroke':>7} {'min':>6} {'dist':>5} {'depth%':>7} {'grad%/px':>9}")
for r in rows:
    print(f"{r['frame']:16} {r['label']:22} {r['stroke_x']:7.1f} {r['min_x']:6d} {r['dist_px']:5d} "
          f"{r['depth_pct']:7.1f} {r['grad_pct_per_px']:9.1f}")

def summarise(group):
    if not group:
        return None
    d = [r["dist_px"] for r in group]
    dep = [r["depth_pct"] for r in group]
    g = [r["grad_pct_per_px"] for r in group]
    on_edge = [r for r in group if r["dist_px"] <= 5 and r["depth_pct"] >= 2.0]
    return {"n": len(group), "median_dist": float(np.median(d)), "median_depth": float(np.median(dep)),
            "median_grad": float(np.median(g)), "on_edge": len(on_edge)}

canine = [r for r in rows if r["label"].startswith("canine")]
middle = [r for r in rows if r["label"] in ("lateral L/central L", "central midline", "central R/lateral R")]
print("\nsummary: canine-related boundaries against the rest")
print(json.dumps({"canine_boundaries": summarise(canine), "central_and_lateral": summarise(middle)}, indent=1))
