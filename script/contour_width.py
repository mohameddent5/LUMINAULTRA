"""
The second measurement mode: width at the height of contour.

The contact-based mode asks for the distal contact of each tooth, which on a canine is often not visible in a frontal
photograph. The Korean study measured at the mesiodistal height of contour instead - the widest visible point of the
crown - which is a feature the image does have, because it is the maximum of the tooth's own silhouette and needs no
knowledge of where the neighbouring tooth's contact is.

Method, per tooth interval between two selected boundary strokes, over the rows spanned by his blue strokes:
  - for each row, the left and right walls of the interval are the darkest column within +-15 px of each stroke, since an
    embrasure is a shadow at every height while a contact is a point;
  - the interval's width at that row is the distance between those two walls;
  - the height of contour is the row where that width is largest, and because a frontal outline has a broad plateau
    rather than a sharp maximum, the plateau is every row within 0.25 px of the maximum and its extent is reported.

A narrow plateau means the argmax is noise; a wide one means the tooth really is widest there. The width printed is the
median over the plateau rows, not the single argmax row.

Luminance is Rec.601 over RGB, the same as script/silhouette.py, so the two modes read the same pixels.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

import annotation_reader as AR
import shape_select as SS

FRAMES = [("wide", "/downloads/20261206_045504-33e2ed72.jpg"),
          ("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
          ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg"),
          ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg")]
SIX = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"]


def lum(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def band_rows(blue, im):
    ys = np.where(blue.any(axis=1))[0]
    if ys.size < 10:
        return int(0.35 * im.height), int(0.65 * im.height)
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    return y0 + int(0.2 * span), y1 - int(0.2 * span)


def walls(L, y0, y1, x, half=15):
    """For every row, the darkest column within +-half of x: the embrasure at that height."""
    lo, hi = max(0, int(x) - half), min(L.shape[1] - 1, int(x) + half)
    seg = L[y0:y1, lo:hi + 1]
    idx = np.argmin(seg, axis=1) + lo
    return idx


def fit_k(path):
    full = SS.select(path)
    if full.get("k"):
        return float(full["k"]), full.get("boundaries"), "full"
    part = SS.select_partial(path)
    return float(part["k"]), part.get("boundaries", []), "partial"


out = []
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _cyan, blue, _red, _pen = AR.masks(a)
    L = lum(im)
    y0, y1 = band_rows(blue, im)
    k, bounds, mode = fit_k(path)
    if len(bounds) < 2:
        continue
    names = SIX if len(bounds) == 7 else [f"interval {i}" for i in range(len(bounds) - 1)]
    rows = []
    for i in range(len(bounds) - 1):
        wl = walls(L, y0, y1, bounds[i])
        wr = walls(L, y0, y1, bounds[i + 1])
        width = (wr - wl).astype(float)
        wmax = float(width.max())
        plateau = width >= wmax - 0.25
        n_plateau = int(plateau.sum())
        # the median width over the plateau rows, so one noisy row does not set the number
        w_hoc = float(np.median(width[plateau]))
        contact_w = float(bounds[i + 1] - bounds[i])
        rows.append({"tooth": names[i] if i < len(names) else f"interval {i}",
                     "contact_px": round(contact_w, 1), "hoc_px": round(w_hoc, 1),
                     "plateau_rows": n_plateau, "band_rows": int(y1 - y0),
                     "hoc_contact_ratio": round(w_hoc / contact_w, 3) if contact_w else None,
                     "plateau_y": [int(np.where(plateau)[0].min() + y0), int(np.where(plateau)[0].max() + y0)]})
    out.append({"frame": name, "mode": mode, "k_px_per_mm": k, "band_y": [y0, y1], "teeth": rows})
    print(json.dumps({"frame": name, "mode": mode, "k": k, "teeth": len(rows)}))

with open("/tmp/contour.json", "w") as f:
    json.dump(out, f, indent=1)

print("\nper tooth: width between the row-wise embrasure walls at the height of contour, against the contact-based width")
print(f"{'frame':16} {'tooth':12} {'contact px':>10} {'hoc px':>7} {'hoc mm':>7} {'contact mm':>10} {'plateau':>8} {'of rows':>7}")
for f in out:
    for t in f["teeth"]:
        print(f"{f['frame']:16} {t['tooth']:12} {t['contact_px']:10.1f} {t['hoc_px']:7.1f} "
              f"{t['hoc_px'] / f['k_px_per_mm']:7.2f} {t['contact_px'] / f['k_px_per_mm']:10.2f} "
              f"{t['plateau_rows']:8d} {t['band_rows']:7d}")
