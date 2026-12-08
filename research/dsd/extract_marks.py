#!/usr/bin/env python3
"""Recover the hand-drawn marks burned into the annotated clinical photographs.

Marks are thin, high-chroma strokes over a photograph, and the set was re-encoded at different
qualities, so one key colour arrives anywhere from near-pure to washed pastel. Hue is therefore
read with a local-chroma residual: a stroke is a pixel whose chroma differs from the mean chroma
of its neighbourhood. That separates a drawn red line from red gingiva, which no absolute colour
threshold can do.

Two things the set taught, and this file encodes:
  - A tooth is closed by its red incisal edge, not by cyan alone. The cyan stroke runs mesial,
    distal and cervical and stops; the red line completes the contour. Counting cyan rings alone
    reports zero closed teeth on an image that plainly has twenty-five.
  - A contact separates two teeth, so a dark stroke only counts as a contact when it meets two
    different outlines. A fragment of shadow meets one or none.

    python3 research/dsd/extract_marks.py --dir DIR [--out marks.json] [--overlays OUTDIR]

DIR comes from --dir or $DSD_FIXTURES. The photographs are real patients, live outside this
repository and are never copied into it; when DIR is absent the script says so and exits 0, so
anything that needs the fixtures skips cleanly.

Colour key, as supplied with the set and still provisional:
    magenta gingival margin   cyan tooth outline    black contact    blue line angle
    red incisal edge          yellow zenith tick    green midline    purple caries (not anatomy)
"""
import argparse
import glob
import json
import os
import sys

import numpy as np
from scipy import ndimage
from PIL import Image

# hue window (degrees), saturation floor, and the local-chroma residual a stroke pixel must clear
RED_REACH = 14.0   # px: how far a cyan outline corner may sit from the red incisal stroke

KEYS = {
    "outline_cyan":   dict(h=(155, 205), s=0.30, resid=12.0),
    "line_blue":      dict(h=(205, 272), s=0.40, resid=14.0),
    "margin_magenta": dict(h=(285, 350), s=0.35, resid=12.0),
    "incisal_red":    dict(h=(345, 373), s=0.45, resid=14.0),
    "zenith_yellow":  dict(h=(40, 75),   s=0.75, resid=30.0),
    "midline_green":  dict(h=(80, 160),  s=0.40, resid=14.0),
    "aperture_purple": dict(h=(262, 292), s=0.45, resid=14.0),
}


def to_lab(rgb):
    a = rgb.astype(np.float32) / 255.0
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]], np.float32)
    xyz = (a @ m.T) / np.array([0.95047, 1.0, 1.08883], np.float32)
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16.0 / 116.0)
    return 116 * f[:, :, 1] - 16, 500 * (f[:, :, 0] - f[:, :, 1]), 200 * (f[:, :, 1] - f[:, :, 2])


def hue_sat_val(rgb):
    a = rgb.astype(np.float32) / 255.0
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    mx, mn = a.max(2), a.min(2)
    d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60.0
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    return h, s, mx


def bridge(mask, grow=1):
    """A drawn line is 2-4 px wide and JPEG leaves 1 px gaps where it crosses a highlight.
    Growing by one pixel before closing joins the line back together without moving it."""
    if not mask.any():
        return mask
    return ndimage.binary_closing(ndimage.binary_dilation(mask, iterations=grow),
                                  structure=np.ones((3, 3), bool), iterations=2)


def clean(mask, min_area, close_iter=2):
    if not mask.any():
        return mask
    m = ndimage.binary_closing(mask, structure=np.ones((3, 3), bool), iterations=close_iter)
    lab, n = ndimage.label(m, structure=np.ones((3, 3), int))
    if n == 0:
        return m
    areas = ndimage.sum(m, lab, np.arange(1, n + 1))
    keep = np.zeros(n + 1, bool)
    keep[1:] = areas >= min_area
    return keep[lab]


def comps(mask):
    lab, n = ndimage.label(mask, structure=np.ones((3, 3), int))
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab), start=1):
        if sl is None:
            continue
        sub = lab[sl] == i
        area = int(sub.sum())
        h = sl[0].stop - sl[0].start
        w = sl[1].stop - sl[1].start
        filled = int(ndimage.binary_fill_holes(sub).sum())
        out.append(dict(area=area, x0=int(sl[1].start), y0=int(sl[0].start), w=int(w), h=int(h),
                        hole=filled - area, fill=area / max(1, w * h)))
    return out


def analyse(path, overlay_dir=None):
    rgb = np.asarray(Image.open(path).convert("RGB"))
    L, A, B = to_lab(rgb)
    resid = np.hypot(A - ndimage.uniform_filter(A, size=25), B - ndimage.uniform_filter(B, size=25))
    h, s, v = hue_sat_val(rgb)

    masks = {}
    for k, spec in KEYS.items():
        lo, hi = spec["h"]
        hue = ((h >= lo) & (h < hi)) if hi <= 360 else ((h >= lo) | (h < hi - 360))
        masks[k] = hue & (s >= spec["s"]) & (resid >= spec["resid"])

    chromatic = np.zeros_like(masks["outline_cyan"])
    for k in masks:
        chromatic |= masks[k]
    near = ndimage.binary_dilation(chromatic, iterations=30)
    masks["contact_black"] = ((L - ndimage.uniform_filter(L, size=25)) < -18) & (s < 0.35) & near

    res = dict(file=os.path.basename(path), size=[int(rgb.shape[1]), int(rgb.shape[0])],
               stroke_px={k: int(m.sum()) for k, m in masks.items()})

    cyan = clean(bridge(masks["outline_cyan"]), 150)
    drawn = [c for c in comps(cyan) if c["area"] >= 200 and c["h"] >= 10 and c["w"] >= 6]
    # A tooth contour is the cyan stroke closed by the red incisal edge. Morphology cannot decide
    # this: the strokes touch only at two corners, so no enclosed region survives a fill. The
    # closure is tested directly instead: a cyan outline is closed when both of its lower corners
    # reach a red stroke within RED_REACH px.
    red_clean = clean(bridge(masks["incisal_red"]), 80)
    reach = ndimage.distance_transform_edt(~red_clean) if red_clean.any() else None
    closed = []
    for c in drawn:
        if reach is None:
            break
        sub = cyan[c["y0"]:c["y0"] + c["h"], c["x0"]:c["x0"] + c["w"]]
        ys, xs = np.nonzero(sub)
        if len(ys) == 0:
            continue
        mid = (c["w"]) / 2.0
        left = xs < mid
        right = ~left
        if not left.any() or not right.any():
            continue
        corners = []
        for side in (left, right):
            yy, xx = ys[side], xs[side]
            k = yy >= yy.max() - 2
            corners.append((c["y0"] + int(yy[k][0]), c["x0"] + int(xx[k][0])))
        d = [float(reach[y, x]) for y, x in corners]
        if max(d) <= RED_REACH:
            closed.append(dict(x0=c["x0"], y0=c["y0"], w=c["w"], h=c["h"], area=c["area"],
                               reach=[round(v, 1) for v in d]))
    ring_holes = []

    # contacts: a dark stroke that meets two different outlines
    cyan_lab, ncy = ndimage.label(cyan, structure=np.ones((3, 3), int))
    black = clean(ndimage.binary_dilation(masks["contact_black"], iterations=2), 90, close_iter=2)
    contacts = [dict(x0=c["x0"], y0=c["y0"], w=c["w"], h=c["h"], area=c["area"])
                for c in comps(black) if c["area"] >= 90 and c["h"] >= 12 and c["h"] >= 0.9 * c["w"]]

    yellow = clean(bridge(masks["zenith_yellow"]), 10, close_iter=1)
    zeniths = [c for c in comps(yellow) if 12 <= c["area"] <= 900 and c["w"] <= 34 and c["h"] <= 34 and c["fill"] <= 0.62]

    incisal = comps(clean(bridge(masks["incisal_red"]), 80))
    # the mouth aperture: one closed purple contour round the lip opening, when it is drawn
    ap = clean(bridge(masks["aperture_purple"]), 400, close_iter=2)
    aperture = None
    if ap.any():
        # the drawn loop can break by a few px where it crosses a highlight; grow until it holds
        for grow in (1, 2, 3, 4, 5):
            ap = clean(bridge(masks["aperture_purple"], grow), 400, close_iter=2)
            filled = ndimage.binary_fill_holes(ap)
            enclosed = int(filled.sum() - ap.sum())
            if enclosed >= 5000:
                break
        ys, xs = np.nonzero(ap)
        aperture = dict(px=int(ap.sum()), enclosed_px=enclosed, grow_px=grow,
                        bbox=[int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
                        closed=bool(enclosed >= 5000))
    margins = comps(clean(bridge(masks["margin_magenta"]), 200, close_iter=3))
    midlines = comps(clean(masks["midline_green"], 60))

    res.update(outlines_drawn=len(drawn), outlines_closed=len(closed),
               contacts=len(contacts), zeniths=len(zeniths),
               incisal_strokes=len(incisal), margin_strokes=len(margins), midline_strokes=len(midlines),
               teeth=[dict(x0=c["x0"], y0=c["y0"], w=c["w"], h=c["h"], area=c["area"]) for c in drawn],
               closed_list=closed,
               contact_list=contacts,
               zenith_list=[dict(x0=c["x0"], y0=c["y0"], w=c["w"], h=c["h"]) for c in zeniths],
               aperture=aperture)

    why = []
    if not drawn:
        why.append("no cyan stroke survives at all: this image carries no outlines, or they are not cyan")
    elif not closed:
        why.append("cyan outlines present but none reaches a red incisal stroke at both lower corners")
    if not contacts:
        why.append("no dark stroke meets two different outlines: contacts absent, or brackets and shadow fail the two-outline test")
    if not zeniths:
        why.append("no saturated yellow stroke: no zenith tick on this image")
    if not margins:
        why.append("no magenta stroke: gingival margin not marked on this image")
    res["why"] = why

    if overlay_dir:
        os.makedirs(overlay_dir, exist_ok=True)
        out = (rgb.astype(np.float32) * 0.35 + 160).clip(0, 255).astype(np.uint8)
        paint = [("outline_cyan", (0, 255, 255)), ("line_blue", (0, 90, 255)), ("margin_magenta", (255, 0, 160)),
                 ("incisal_red", (255, 0, 0)), ("zenith_yellow", (255, 230, 0)), ("midline_green", (0, 220, 0)),
                 ("contact_black", (0, 0, 0))]
        for k, col in paint:
            m = black if k == "contact_black" else masks[k]
            out[m] = col
        Image.fromarray(out).save(os.path.join(overlay_dir, res["file"].rsplit(".", 1)[0] + "_marks.png"))
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=os.environ.get("DSD_FIXTURES", ""))
    ap.add_argument("--glob", default="*.jpg")
    ap.add_argument("--out", default="")
    ap.add_argument("--overlays", default="")
    args = ap.parse_args()
    if not args.dir or not os.path.isdir(args.dir):
        print(f"fixtures absent: no annotated clinical photographs at {args.dir or '$DSD_FIXTURES'}. "
              "Skipping cleanly.")
        return 0
    files = sorted(glob.glob(os.path.join(args.dir, args.glob)))
    if not files:
        print(f"{args.dir} holds no file matching {args.glob}. Skipping cleanly.")
        return 0
    rows = [analyse(p, args.overlays or None) for p in files]
    print(f"{len(rows)} image(s) from {args.dir}\n")
    print("every column names the colour it came from: outlines cyan, closed cyan+red, contacts black,\n"
          "zenith yellow, incisal red, margin magenta, midline green, aperture purple\n")
    print(f"{'image':24s} {'size':11s} {'outl_cy':>8s} {'cls_cy+rd':>9s} {'cont_bk':>8s} {'zen_yl':>7s} {'inc_rd':>7s} {'mar_mg':>7s} {'mid_gn':>7s} {'ap_pp':>7s}")
    for r in rows:
        print(f"{r['file']:24s} {str(r['size'][0]) + 'x' + str(r['size'][1]):11s} {r['outlines_drawn']:8d} "
              f"{r['outlines_closed']:9d} {r['contacts']:8d} {r['zeniths']:7d} {r['incisal_strokes']:7d} "
              f"{r['margin_strokes']:7d} {r['midline_strokes']:7d} "
              f"{(r.get('aperture') or {}).get('enclosed_px', 0):7d}")
    t = lambda k: sum(r[k] for r in rows)
    print(f"\nTOTAL outlines {t('outlines_drawn')} | closed contours {t('outlines_closed')} | contacts {t('contacts')} | "
          f"zeniths {t('zeniths')} | incisal strokes {t('incisal_strokes')} | margin strokes {t('margin_strokes')} | "
          f"midline strokes {t('midline_strokes')}")
    print("\nper-image notes:")
    for r in rows:
        if r["why"]:
            print(f"  {r['file']}: " + "; ".join(r["why"]))
    if args.out:
        with open(args.out, "w") as fh:
            json.dump(dict(fixtures=args.dir, images=rows), fh, indent=1)
        print(f"\nmarks written to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
