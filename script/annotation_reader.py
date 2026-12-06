"""Read a hand annotation drawn in the annotator's own convention.

His convention: cyan along the cervical, red along the incisal, blue or black vertical strokes at
the contacts, one closed contour per tooth. He draws one cyan segment per tooth, so the segments
themselves are the teeth: the segment's own width is the tooth's width and its extent is the span.

This is a reader for the annotator's palette and not a change to the chain's ink masks. Measured
on image-0affac0a.jpg: his red is a crimson at median RGB (195, 72, 75), which the chain's red
test rejects because it requires green and blue under 60, so the reader's red test is looser and
is written here rather than edited into contact_finder.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy import ndimage


def masks(a):
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    sat = (mx - mn) / (mx + 1e-9)
    cyan = (B > 110) & (G > 110) & (R < 120) & (B - R > 45) & (G - R > 35)
    red = (R > 140) & (R - G > 80) & (R - B > 80) & (sat > 0.5)   # his crimson; R-G>45 caught skin
    blue = (B > 90) & (B - R > 35) & (B - G > 25)
    dt = ndimage.distance_transform_edt(mx < 95)
    lab, _ = ndimage.label(mx < 95)
    pen = np.zeros_like(mx < 95)
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        part = (lab[sl] == i)
        if part.sum() < 120:
            continue
        h = sl[0].stop - sl[0].start
        w = sl[1].stop - sl[1].start
        thick = 2 * float(dt[sl][part].max())
        if thick <= 9 and max(h, w) / max(1, thick) >= 4 and h >= 1.2 * w:
            pen[sl] |= part
    return cyan, blue, red, pen


def segments(mask, min_area=150, gap=5):
    """One entry per stroke segment: x span, y span, area."""
    d = ndimage.binary_dilation(mask, np.ones((gap, gap)))
    lab, _ = ndimage.label(d)
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        part = mask[sl] & (lab[sl] == i)
        if part.sum() < min_area:
            continue
        out.append({"x0": int(sl[1].start), "x1": int(sl[1].stop),
                    "y0": int(sl[0].start), "y1": int(sl[0].stop), "area": int(part.sum())})
    return sorted(out, key=lambda s: s["x0"])


def read(path):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(float)
    cyan, blue, red, pen = masks(a)
    cy = segments(cyan)
    rd = segments(red, min_area=120)
    strokes = segments(blue | pen, min_area=120, gap=3)
    teeth = []
    for c in cy:
        # his incisal line under this segment: the red segment that overlaps it most
        best = None
        for r in rd:
            ov = min(c["x1"], r["x1"]) - max(c["x0"], r["x0"])
            if ov > 0.5 * (c["x1"] - c["x0"]) and (best is None or ov > best[0]):
                best = (ov, r)
        t = {"span_px": [c["x0"], c["x1"]], "width_px": c["x1"] - c["x0"],
             "cervical_y": c["y0"], "cervical_y_median": None, "incisal_y": None,
             "incisal_y_median": None, "height_px": None, "columns_read": None}
        ysb = np.where(cyan[:, c["x0"]:c["x1"]])[0]
        if len(ysb):
            t["cervical_y_median"] = round(float(np.median(ysb)), 1)
        if best:
            r = best[1]
            t["incisal_y"] = r["y1"]
            ysr = np.where(red[:, max(c["x0"], r["x0"]):min(c["x1"], r["x1"])])[0]
            if len(ysr):
                t["incisal_y_median"] = round(float(np.median(ysr)), 1)
        if t["cervical_y_median"] is not None and t["incisal_y_median"] is not None:
            t["height_px"] = round(t["incisal_y_median"] - t["cervical_y_median"], 1)
        teeth.append(t)
    return {"size": list(im.size), "teeth": teeth,
            "contact_strokes_px": [round((s["x0"] + s["x1"]) / 2.0, 1) for s in strokes],
            "counts": {"cyan_segments": len(cy), "red_segments": len(rd), "contact_strokes": len(strokes)}}


if __name__ == "__main__":
    import json
    print(json.dumps(read(sys.argv[1] if len(sys.argv) > 1 else "/downloads/image-0affac0a.jpg"), indent=1))


# ---- reader 2: a red segment pairs only with the cyan segment between the same two contacts ------

CLUSTER_PX = 25        # his blue and black bracket one embrasure about this far apart
MIN_COVER = 0.35       # a line is truncated unless it covers this fraction of the tooth's columns


def contact_clusters(strokes, gap=CLUSTER_PX):
    """His blue and black strokes bracket one embrasure, so strokes within `gap` are one contact."""
    if not strokes:
        return []
    out = []
    cur = [strokes[0]]
    for s in strokes[1:]:
        if (s["x0"] + s["x1"]) / 2.0 - (cur[-1]["x0"] + cur[-1]["x1"]) / 2.0 <= gap:
            cur.append(s)
        else:
            out.append(cur)
            cur = [s]
    out.append(cur)
    return [{"x": round(float(np.mean([(s["x0"] + s["x1"]) / 2.0 for s in c])), 1),
             "n": len(c), "spread": round(float(max((s["x0"] + s["x1"]) / 2.0 for s in c)
                                               - min((s["x0"] + s["x1"]) / 2.0 for s in c)), 1)}
            for c in out]


def line_in(mask, x0, x1, inset=3):
    """The line's y for a tooth, plus the fraction of the tooth's own columns that carry it.

    A median over columns that happen to have ink reads a truncated line as a short tooth, which is
    how a 119 px wide tooth came out with a 47 px height. So the coverage is measured too, and a line
    that covers too few of the tooth's columns is refused rather than reported short.
    """
    a, b = int(round(x0)) + inset, int(round(x1)) - inset
    if b - a < 6:
        return None, 0.0
    sub = mask[:, a:b]
    have = sub.any(axis=0)
    cov = float(have.mean())
    if not have.any():
        return None, 0.0
    rows = np.where(sub[:, have])[0]
    return round(float(np.median(rows)), 1), round(cov, 2)


def read2(path, min_width=40):
    """Teeth are the intervals between contact clusters, and each tooth's lines must lie inside it."""
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(float)
    cyan, blue, red, pen = masks(a)
    strokes = segments(blue | pen, min_area=100, gap=3)
    clusters = contact_clusters(strokes)
    teeth, unreadable = [], []
    for c0, c1 in zip(clusters[:-1], clusters[1:]):
        w = c1["x"] - c0["x"]
        if w < min_width:
            unreadable.append({"span_px": [c0["x"], c1["x"]], "why": "narrower than the resolution floor"})
            continue
        cy, cyc = line_in(cyan, c0["x"], c1["x"])
        ry, ryc = line_in(red, c0["x"], c1["x"])
        why = []
        if cy is None:
            why.append("no cervical line inside the tooth")
        elif cyc < MIN_COVER:
            why.append("cervical line covers only %d percent of the tooth's columns" % round(100 * cyc))
        if ry is None:
            why.append("no incisal line inside the tooth")
        elif ryc < MIN_COVER:
            why.append("incisal line covers only %d percent of the tooth's columns" % round(100 * ryc))
        if why:
            unreadable.append({"span_px": [c0["x"], c1["x"]], "why": "; ".join(why)})
            continue
        teeth.append({"span_px": [c0["x"], c1["x"]], "width_px": round(w, 1),
                      "cervical_y": cy, "incisal_y": ry, "height_px": round(ry - cy, 1),
                      "cervical_coverage": cyc, "incisal_coverage": ryc})
    # a missing contact stroke merges two teeth into one interval, which inflates the width and
    # deflates height over width. Flag any interval much wider than the frame's own median tooth.
    if teeth:
        med = float(np.median([t["width_px"] for t in teeth]))
        for t in teeth:
            t["width_over_median"] = round(t["width_px"] / med, 2)
            t["merged"] = bool(t["width_px"] > 1.45 * med)
    return {"size": list(im.size), "contacts": clusters, "teeth": teeth, "unreadable": unreadable,
            "median_width_px": (round(float(np.median([t["width_px"] for t in teeth])), 1) if teeth else None)}
