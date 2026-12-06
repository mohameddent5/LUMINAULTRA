"""
The second measurement mode: width at the height of contour, from each tooth's own visible silhouette.

The contact mode asks for the distal contact, which on a canine is often not visible in a frontal photograph. The Korean
study measured at the mesiodistal height of contour instead, the widest visible point of the crown, which is the maximum
of the tooth's own silhouette and needs no knowledge of where the neighbouring contact is.

Per tooth interval between two boundary strokes, over the rows spanned by his blue strokes:
  - the interval is split from its neighbours by thresholding the luminance at Otsu's value for that interval's own pixels,
    so the threshold is derived from the image and not chosen: the tooth is the bright region, the embrasures and the
    shadowed margins are dark;
  - the tooth's run is the bright run containing the interval's centre column, so a bright patch on the neighbouring tooth
    cannot join it;
  - the width at a row is that run's extent; the height of contour is where the extent is largest;
  - the top of a frontal outline is a broad plateau, not a sharp maximum, so the printed width is the median extent over the
    rows within 0.5 px of the maximum, and two flatness measures are reported: how many rows are inside that band, and how
    many rows reach 95 percent of the maximum. A wide top means the number is stable; a single row means it is noise.

The first attempt at this used the darkest column within +-15 px of each stroke as a wall and produced exactly 30 px of
extra width on every tooth, which is two window edges: the argmin sat on the window boundary and the "width" was the window.
That is why the walls now come from the tooth's own thresholded run instead.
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


def lum(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def otsu(v):
    """Otsu's threshold over the values given: the split that minimises within-class variance. No absolute level enters."""
    hist, edges = np.histogram(v, bins=64)
    centres = (edges[:-1] + edges[1:]) / 2.0
    total = hist.sum()
    if total == 0:
        return float(np.median(v))
    w0 = np.cumsum(hist)
    w1 = total - w0
    m0 = np.cumsum(hist * centres)
    mt = m0[-1]
    with np.errstate(invalid="ignore", divide="ignore"):
        between = (mt * w0 / total - m0) ** 2 / (w0 * w1 / total)
    between[~np.isfinite(between)] = -1
    return float(centres[int(np.argmax(between))])


def band_rows(blue, im):
    ys = np.where(blue.any(axis=1))[0]
    if ys.size < 10:
        return int(0.35 * im.height), int(0.65 * im.height)
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    return y0 + int(0.2 * span), y1 - int(0.2 * span)


def run_extent(row_mask, centre):
    """Extent of the bright run containing centre, as (left, right), or None."""
    n = len(row_mask)
    if not row_mask[centre]:
        # nearest bright pixel to the centre, so a tooth with a dark specular line at its centre still measures
        idx = np.where(row_mask)[0]
        if idx.size == 0:
            return None
        centre = int(idx[np.argmin(np.abs(idx - centre))])
    l = centre
    while l > 0 and row_mask[l - 1]:
        l -= 1
    r = centre
    while r < n - 1 and row_mask[r + 1]:
        r += 1
    return l, r


strokes = {}
for r in json.load(open("/tmp/silhouette_mm.json")):
    strokes.setdefault(r["frame"], {})[r["label"]] = r["stroke_x"]
ks = {f: None for f, _ in FRAMES}
for r in json.load(open("/tmp/silhouette_mm.json")):
    ks[r["frame"]] = r["k"]

out = []
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _cyan, blue, _red, _pen = AR.masks(a)
    L = lum(im)
    y0, y1 = band_rows(blue, im)
    lab = strokes.get(name, {})
    ordered = sorted(lab.items(), key=lambda kv: kv[1])
    xs = [x for _l, x in ordered]
    labels = [l for l, _x in ordered]
    k = ks[name]
    teeth = []
    for i in range(len(xs) - 1):
        xl, xr = xs[i], xs[i + 1]
        centre = (xl + xr) // 2
        seg = L[y0:y1, max(0, xl - 2):min(L.shape[1], xr + 3)]
        thr = otsu(seg.ravel())
        widths = []
        for row in range(y0, y1):
            line = L[row, max(0, xl - 2):min(L.shape[1], xr + 3)]
            ext = run_extent(line > thr, centre - max(0, xl - 2))
            widths.append(ext[1] - ext[0] if ext else np.nan)
        w = np.array(widths, dtype=float)
        if np.all(np.isnan(w)):
            continue
        wmax = float(np.nanmax(w))
        plateau = np.abs(w - wmax) <= 0.5
        near95 = w >= 0.95 * wmax
        w_hoc = float(np.nanmedian(w[plateau]))
        contact = float(xr - xl)
        teeth.append({"tooth": SIX[i] if len(xs) == 7 and i < 6 else labels[i] + " / " + labels[i + 1],
                      "contact_px": contact, "hoc_px": round(w_hoc, 1),
                      "hoc_mm": round(w_hoc / k, 2), "contact_mm": round(contact / k, 2),
                      "plateau_rows": int(plateau.sum()), "rows_95pct": int(near95.sum()),
                      "band_rows": int(y1 - y0), "otsu": round(thr, 1)})
    out.append({"frame": name, "k_px_per_mm": k, "band_y": [y0, y1], "teeth": teeth})

with open("/tmp/contour.json", "w") as f:
    json.dump(out, f, indent=1)

print(f"{'frame':16} {'tooth':12} {'contact mm':>10} {'hoc mm':>7} {'diff mm':>8} {'plateau':>8} {'95% rows':>9} {'of':>5}")
for f in out:
    for t in f["teeth"]:
        print(f"{f['frame']:16} {t['tooth']:12} {t['contact_mm']:10.2f} {t['hoc_mm']:7.2f} "
              f"{t['hoc_mm'] - t['contact_mm']:8.2f} {t['plateau_rows']:8d} {t['rows_95pct']:9d} {t['band_rows']:5d}")

def ratios(teeth):
    by = {t["tooth"]: t for t in teeth}
    out = {}
    for a_, b_ in (("canine L", "lateral L"), ("lateral L", "central L"),
                   ("central R", "lateral R"), ("lateral R", "canine R")):
        if a_ in by and b_ in by:
            out[f"{a_} / {b_}"] = round(by[a_]["hoc_px"] / by[b_]["hoc_px"], 3)
    return out

print("\nratios at the height of contour, against the contact-based ones where both teeth are in the same frame")
for f in out:
    print(f["frame"], json.dumps(ratios(f["teeth"])))
