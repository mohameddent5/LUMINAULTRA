#!/usr/bin/env python3
"""The lip line as a contour, not a region: trace the one curve that is already there.

Classifying tissue per pixel as lip or gum failed on these frames, and so did counting edges. What
has not been tried is tracing a single curve. The junction between the lip and the gum or enamel
below it is a real edge with a real gradient, running across the frame; the aperture's top and
bottom edges are that curve and its counterpart under the lower lip.

Method, per column inside the arch span:
  1. search a bounded window above the enamel band for the strongest vertical gradient: the lip's
     inner edge, in that column;
  2. reject columns whose edge is far from the rest (median absolute deviation) and fit one smooth
     curve through what survives;
  3. do the same below the band for the lower lip;
  4. the aperture is the region between the two curves, over the arch span.

A frame where too few columns carry a real gradient reports no aperture rather than a guessed one.
Erring low is the safe direction: a too-low aperture clips gum and the gate says cannot-judge, a
too-high one turns lip into tissue and passes a crown with no gum in the frame.

    python3 research/dsd/lip_line.py --frame IMG [--write MASK.png] [--score-against REF.png]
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


HERE = os.path.dirname(os.path.abspath(__file__))
em = _load("extract_marks", os.path.join(HERE, "extract_marks.py"))
ar = _load("aperture_ref", os.path.join(HERE, "aperture_ref.py"))
aph = _load("aperture_photo", os.path.join(HERE, "aperture_photo.py"))

MIN_COLUMNS = 40          # columns that must carry a real gradient before a curve is claimed
WINDOW_FRACTION = 0.55    # how far above or below the band the lip edge may lie, in band heights


def trace_edge(L, xs, y_from, direction, window):
    """The strongest vertical gradient per column, searched from y_from outward."""
    h, w = L.shape
    gy = np.abs(ndimage.sobel(ndimage.uniform_filter(L, size=2), axis=0))
    pts = []
    for x in xs:
        if not (0 <= x < w):
            continue
        rows = []
        for k in range(1, window):
            y = y_from + direction * k
            if 0 <= y < h:
                rows.append((gy[y, x], y))
        if not rows:
            continue
        strength, y = max(rows)
        if strength >= 8.0:
            pts.append((x, y, strength))
    return pts


def fit_curve(pts):
    """A quadratic through the columns that agree, with outliers dropped by MAD."""
    if len(pts) < 8:
        return None
    xs = np.array([p[0] for p in pts], float)
    ys = np.array([p[1] for p in pts], float)
    keep = np.ones(len(xs), bool)
    for _ in range(3):
        if keep.sum() < 6:
            return None
        co = np.polyfit(xs[keep], ys[keep], 2)
        resid = ys - np.polyval(co, xs)
        mad = np.median(np.abs(resid[keep])) + 1e-6
        keep = np.abs(resid) <= 2.5 * 1.4826 * mad
    if keep.sum() < 6:
        return None
    return np.polyfit(xs[keep], ys[keep], 2), int(keep.sum()), float(np.median(np.abs(ys[keep] - np.polyval(np.polyfit(xs[keep], ys[keep], 2), xs[keep]))))


def enamel_band(rgb):
    """The bright band with vertical continuity, the finder that worked on the lip-up frames."""
    L, _, _ = em.to_lab(rgb)
    h, w = L.shape
    band = np.zeros_like(L, bool)
    band[int(0.15 * h):int(0.95 * h), int(0.08 * w):int(0.92 * w)] = True
    cut = aph.otsu(L[band])
    bright = (L > cut) & band
    enamel = aph.vertical_runs(bright, max(20, int(0.05 * h)))
    enamel = ndimage.binary_opening(enamel, structure=np.ones((3, 3), bool))
    lab, n = ndimage.label(enamel)
    if n == 0:
        return None
    areas = ndimage.sum(enamel, lab, np.arange(1, n + 1))
    enamel = lab == (int(np.argmax(areas)) + 1)
    rows = enamel.sum(axis=1)
    if rows.max() == 0:
        return None
    strong = rows >= 0.55 * rows.max()
    k = int(np.argmax(rows))
    a = k
    while a > 0 and strong[a - 1]:
        a -= 1
    b = k
    while b < h - 1 and strong[b + 1]:
        b += 1
    enamel[:a, :] = False
    enamel[b + 1:, :] = False
    if enamel.sum() < 0.001 * h * w:
        return None
    return enamel


def aperture(rgb):
    band_region = enamel_band(rgb)
    if band_region is None:
        return None, "no enamel band to trace from"
    ys, xs = np.nonzero(band_region)
    ey0, ey1, ex0, ex1 = int(ys.min()), int(ys.max()), int(xs.min()), int(xs.max())
    bh = ey1 - ey0
    window = max(20, int(WINDOW_FRACTION * bh))
    L, _, _ = em.to_lab(rgb)
    cols = list(range(ex0, ex1 + 1))
    upper = fit_curve(trace_edge(L, cols, ey0, -1, window))
    lower = fit_curve(trace_edge(L, cols, ey1, +1, window))
    if upper is None or lower is None:
        side = "upper" if upper is None else "lower"
        return None, f"the {side} lip edge could not be traced: too few columns carry a real gradient"
    (cu, nu, ru), (cl, nl, rl) = upper, lower
    h, w = L.shape
    yy, xx = np.mgrid[0:h, 0:w]
    top = np.polyval(cu, np.clip(xx, ex0, ex1))
    bot = np.polyval(cl, np.clip(xx, ex0, ex1))
    inside_x = (xx >= ex0) & (xx <= ex1)
    region = inside_x & (yy >= top) & (yy <= bot)
    region = ndimage.binary_fill_holes(region)
    if region.sum() < 3000:
        return None, f"the two traced curves enclose only {int(region.sum())} px"
    ys2, xs2 = np.nonzero(region)
    note = (f"source: photograph, lip line traced (upper {nu} columns, residual {ru:.1f} px; lower {nl}, "
            f"{rl:.1f} px). aperture {int(region.sum())} px, bbox x{xs2.min()}-{xs2.max()} "
            f"y{ys2.min()}-{ys2.max()}")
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
        s = ar.score(region, ref)
        print(f"against the drawn aperture: IoU {s['iou']} | boundary median {s['boundary_median_px']} px, "
              f"p75 {s['boundary_p75_px']} px | {s['outside_share'] * 100:.1f}% of the predicted aperture is "
              f"outside the mouth")
        print("one annotator drew the reference: a diagnostic of the model, not validation.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
