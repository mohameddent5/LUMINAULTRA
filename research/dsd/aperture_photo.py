#!/usr/bin/env python3
"""Aperture from the photograph, inside out: enamel, the dark cavity beside it, and the region
those bound.

Why not the lip, and why not colour: on these frames the upper lip does not read as pink at any
saturation floor that still keeps the lower lip, and the enamel is yellow so it fails a
neutrality test outright. Both halves of a colour-based lip ring are unavailable, so the aperture
is built from the inside:

  1. enamel is the bright band with tall vertical runs, found by luminance and continuity;
  2. the mouth cavity is the dark region beside it;
  3. the aperture is the low-gradient region those two seed, bounded to the enamel band's own
     neighbourhood so it cannot leak out into the face.

A frame where no enamel band is found reports no aperture and says so. A face landmark ring, when
one exists, is the other source of the same object; the output says which source produced it.

    python3 research/dsd/aperture_photo.py --frame IMG [--write MASK.png] [--score-against REF.png]

Frames are real patients and live outside this repository. One annotator drew the reference, so a
score here is a diagnostic of the model, not validation.
"""
import argparse
import importlib.util
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


UP_FRACTION = 0.35     # of the enamel band height, above it: the gingiva band
DOWN_FRACTION = 0.18   # of the enamel band height, below it: the lower margin

HERE = os.path.dirname(os.path.abspath(__file__))
em = _load("extract_marks", os.path.join(HERE, "extract_marks.py"))
ar = _load("aperture_ref", os.path.join(HERE, "aperture_ref.py"))


def otsu(x):
    hist, edges = np.histogram(x, bins=64)
    hist = hist.astype(np.float64)
    p = hist / max(1.0, hist.sum())
    centres = (edges[:-1] + edges[1:]) / 2
    w0 = np.cumsum(p)
    m0 = np.cumsum(p * centres)
    mt = m0[-1]
    denom = w0 * (1 - w0)
    denom[denom <= 0] = 1e-9
    between = (mt * w0 - m0) ** 2 / denom
    k = int(np.argmax(between))
    return float(centres[k])


def vertical_runs(bright, min_len):
    """Keep bright pixels that belong to a vertical run of at least min_len."""
    h, w = bright.shape
    keep = np.zeros_like(bright)
    for x in range(w):
        col = bright[:, x]
        if not col.any():
            continue
        d = np.diff(np.concatenate(([0], col.astype(np.int8), [0])))
        starts = np.nonzero(d == 1)[0]
        ends = np.nonzero(d == -1)[0]
        for a, b in zip(starts, ends):
            if b - a >= min_len:
                keep[a:b, x] = True
    return keep


def aperture(rgb):
    L, A, B = em.to_lab(rgb)
    h, w = L.shape
    # enamel: bright, with vertical continuity, in the middle of the frame
    band = np.zeros_like(L, bool)
    band[int(0.15 * h):int(0.95 * h), int(0.08 * w):int(0.92 * w)] = True
    cut = otsu(L[band])
    bright = (L > cut) & band
    enamel = vertical_runs(bright, max(20, int(0.05 * h)))
    enamel = ndimage.binary_opening(enamel, structure=np.ones((3, 3), bool))
    lab, n = ndimage.label(enamel)
    if n == 0:
        return None, "no enamel band: no bright region with vertical continuity"
    areas = ndimage.sum(enamel, lab, np.arange(1, n + 1))
    enamel = lab == (int(np.argmax(areas)) + 1)
    # the arch is a horizontal band: keep the contiguous rows that carry most of the enamel
    rows = enamel.sum(axis=1)
    if rows.max() == 0:
        return None, "no row carries enamel"
    strong = rows >= 0.55 * rows.max()
    k = int(np.argmax(rows))
    a = k
    while a > 0 and strong[a - 1]:
        a -= 1
    b = k
    while b < h - 1 and strong[b + 1]:
        b += 1
    band_rows = np.zeros_like(enamel)
    band_rows[a:b + 1, :] = True
    enamel = enamel & band_rows
    if enamel.sum() < 0.001 * h * w:
        return None, "the bright band is too small to be a dental arch"
    ys, xs = np.nonzero(enamel)
    ey0, ey1, ex0, ex1 = ys.min(), ys.max(), xs.min(), xs.max()

    # No growth. A luminance-gradient flood crosses a soft lip edge by construction, so the
    # aperture is a measured extension of the enamel band instead: a fraction of the band's own
    # height above it for the gingiva, a fraction below it for the lower margin, and the band's
    # own horizontal extent. The fractions are per-frame measurements of the band, not fixed px.
    bh = max(1, ey1 - ey0)
    bw = max(1, ex1 - ex0)
    up = int(round(UP_FRACTION * bh))
    down = int(round(DOWN_FRACTION * bh))
    side = int(round(0.02 * bw))
    # the opening is a lens, not a box: an ellipse inscribed in the same measured extent keeps the
    # corners of the box from lying on lip, which is the one direction that must not happen
    x0, x1 = max(0, ex0 - side), min(w - 1, ex1 + side)
    y0, y1 = max(0, ey0 - up), min(h - 1, ey1 + down)
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    rx, ry = max(1.0, (x1 - x0) / 2.0), max(1.0, (y1 - y0) / 2.0)
    yy, xx = np.mgrid[0:h, 0:w]
    region = (((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) <= 1.0
    if region.sum() < 5000:
        return None, f"the region those bound is only {int(region.sum())} px"
    ys, xs = np.nonzero(region)
    note = (f"source: photograph (no landmark ring). enamel band y{ey0}-{ey1} x{ex0}-{ex1} "
            f"(height {bh}), aperture {int(region.sum())} px, bbox x{xs.min()}-{xs.max()} "
            f"y{ys.min()}-{ys.max()}, extension {up} px up / {down} px down")
    return region, note


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frame", required=True)
    ap.add_argument("--write", default="")
    ap.add_argument("--score-against", default="")
    args = ap.parse_args()
    if not os.path.isfile(args.frame):
        print(f"frame absent at {args.frame}. Skipping cleanly.")
        return 0
    rgb = np.asarray(Image.open(args.frame).convert("RGB"))
    region, note = aperture(rgb)
    name = os.path.basename(args.frame)
    if region is None:
        print(f"{name}: NO APERTURE ({note})")
        return 0
    print(f"{name}: {note}")
    if args.write:
        Image.fromarray((region * 255).astype(np.uint8)).save(args.write)
    if args.score_against:
        ref = np.asarray(Image.open(args.score_against).convert("L")) > 127
        if ref.shape != region.shape:
            print(f"shape mismatch {region.shape} vs {ref.shape}. Not scored.")
            return 1
        r = ar.score(region, ref)
        print(f"against the drawn aperture: IoU {r['iou']} | boundary median {r['boundary_median_px']} px, "
              f"p75 {r['boundary_p75_px']} px | {r['outside_share'] * 100:.1f}% of the predicted aperture is "
              f"outside the mouth")
        print("one annotator drew the reference: a diagnostic of the model, not validation.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
