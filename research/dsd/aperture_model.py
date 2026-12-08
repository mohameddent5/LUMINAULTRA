#!/usr/bin/env python3
"""First-pass aperture model: the mouth opening found from the image alone.

No annotation is used as input. Where a frame carries hand-drawn strokes, they are removed first
(inpainted from their surroundings) so the model sees what a clean capture would give it. The
purple contour is used only afterwards, to score.

Method, deliberately simple and stated so its failures are readable:
  1. lip tissue is the saturated pink band on the lower face;
  2. close that band until it forms a ring;
  3. the aperture is the largest region enclosed by the ring.

    python3 research/dsd/aperture_model.py --frame IMG [--write MASK.png]
    python3 research/dsd/aperture_model.py --frame IMG --score-against REF_MASK.png

A frame where the model finds no enclosed region is reported as no aperture, not as a small one.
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


def strip_strokes(rgb):
    """Remove any hand-drawn stroke by inpainting it from its neighbourhood.

    The stroke colours are the same saturated keys the extraction uses. Nothing about where the
    strokes are is carried into the model: they are deleted and replaced by the surrounding
    tissue, so the model only ever sees the photograph.
    """
    L, A, B = em.to_lab(rgb)
    resid = np.hypot(A - ndimage.uniform_filter(A, size=25), B - ndimage.uniform_filter(B, size=25))
    h, s, v = em.hue_sat_val(rgb)
    stroke = np.zeros(rgb.shape[:2], bool)
    for k, spec in em.KEYS.items():
        lo, hi = spec["h"]
        hue = ((h >= lo) & (h < hi)) if hi <= 360 else ((h >= lo) | (h < hi - 360))
        stroke |= hue & (s >= spec["s"]) & (resid >= spec["resid"])
    if not stroke.any():
        return rgb, 0
    out = rgb.astype(np.float32).copy()
    known = ~stroke
    for _ in range(12):
        if not stroke.any():
            break
        fill = np.zeros_like(out)
        wsum = np.zeros(rgb.shape[:2], np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            sh = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            kn = np.roll(np.roll(known, dy, axis=0), dx, axis=1).astype(np.float32)
            fill += sh * kn[:, :, None]
            wsum += kn
        todo = stroke & (wsum > 0)
        if not todo.any():
            break
        out[todo] = fill[todo] / wsum[todo][:, None]
        known = known | todo
        stroke = stroke & ~todo
    return out.clip(0, 255).astype(np.uint8), int((~known).sum())


def aperture(rgb):
    L, A, B = em.to_lab(rgb)
    h, s, v = em.hue_sat_val(rgb)
    pink = (((h < 25) | (h > 335)) & (s >= 0.32) & (L >= 35) & (L <= 175))
    # keep the biggest lip band: the mouth is the largest pink structure on the frame
    lab, n = ndimage.label(pink)
    if n == 0:
        return None, "no pink tissue on this frame"
    areas = ndimage.sum(pink, lab, np.arange(1, n + 1))
    lip = lab == (int(np.argmax(areas)) + 1)
    for grow in (6, 10, 14, 18, 24, 30):
        closed = ndimage.binary_closing(lip, structure=np.ones((3, 3), bool), iterations=grow // 3)
        filled = ndimage.binary_fill_holes(closed)
        hole = filled & ~closed
        if hole.any():
            hl, hn = ndimage.label(hole)
            if hn:
                ha = ndimage.sum(hole, hl, np.arange(1, hn + 1))
                big = int(np.argmax(ha)) + 1
                region = hl == big
                if region.sum() >= 5000:
                    ys, xs = np.nonzero(region)
                    return region, (f"closed with {grow // 3} closing steps, {int(region.sum())} px, "
                                    f"bbox x{xs.min()}-{xs.max()} y{ys.min()}-{ys.max()}")
    return None, "the lip band never closes into a ring, so no aperture was found"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frame", required=True)
    ap.add_argument("--write", default="")
    ap.add_argument("--score-against", default="")
    ap.add_argument("--no-strip", action="store_true")
    args = ap.parse_args()
    if not os.path.isfile(args.frame):
        print(f"frame absent at {args.frame}. Skipping cleanly.")
        return 0
    rgb = np.asarray(Image.open(args.frame).convert("RGB"))
    if not args.no_strip:
        rgb, npx = strip_strokes(rgb)
        print(f"strokes removed before the model ran: {npx} px inpainted")
    region, note = aperture(rgb)
    name = os.path.basename(args.frame)
    if region is None:
        print(f"{name}: NO APERTURE ({note})")
        return 0
    print(f"{name}: aperture found, {note}")
    if args.write:
        Image.fromarray((region * 255).astype(np.uint8)).save(args.write)
        print(f"mask written to {args.write}")
    if args.score_against:
        ref = np.asarray(Image.open(args.score_against).convert("L")) > 127
        if ref.shape != region.shape:
            print(f"shape mismatch: {region.shape} vs reference {ref.shape}. Not scored.")
            return 1
        r = ar.score(region, ref)
        print(f"against the drawn aperture: IoU {r['iou']} | boundary median {r['boundary_median_px']} px, "
              f"p75 {r['boundary_p75_px']} px | {r['outside_share'] * 100:.1f}% of the predicted aperture is "
              f"outside the mouth")
        print("one annotator drew the reference: a diagnostic of the model, not validation.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
