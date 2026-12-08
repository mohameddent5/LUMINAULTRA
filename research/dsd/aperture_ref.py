#!/usr/bin/env python3
"""Score a mouth-aperture prediction against the annotated reference.

The reference is the purple loop a dentist drew round the lip opening on
fixed/aperture_annotated. It is one closed contour, recovered by extract_marks.py and stored here
as a filled mask. Any aperture prediction is scored against it, and three numbers are reported:

  IoU                 overlap of predicted and reference aperture regions
  boundary px         median and p75 distance from the prediction's boundary to the reference's
  outside the mouth   share of the predicted aperture that falls outside the reference. This is the
                      number that matters for the failure we care about: a gum margin invented on
                      lip or skin puts aperture area where the mouth is not.

    python3 research/dsd/aperture_ref.py --frame DIR/aperture_annotated.jpg --write-ref /tmp/ref.png
    python3 research/dsd/aperture_ref.py --frame ... --score /tmp/pred_mask.png

One annotator drew the reference, so this is a diagnostic of a detector, not agreement between
examiners, and no output here is validation. Frames live outside this repository.
"""
import argparse
import importlib.util
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage


def _load_extract():
    here = os.path.dirname(os.path.abspath(__file__))
    spec = importlib.util.spec_from_file_location("extract_marks", os.path.join(here, "extract_marks.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def reference_aperture(frame_path):
    """The filled aperture region of the annotated frame, from the purple loop."""
    em = _load_extract()
    rgb = np.asarray(Image.open(frame_path).convert("RGB"))
    L, A, B = em.to_lab(rgb)
    resid = np.hypot(A - ndimage.uniform_filter(A, size=25), B - ndimage.uniform_filter(B, size=25))
    h, s, v = em.hue_sat_val(rgb)
    spec = em.KEYS["aperture_purple"]
    lo, hi = spec["h"]
    raw = ((h >= lo) & (h < hi)) & (s >= spec["s"]) & (resid >= spec["resid"])
    if not raw.any():
        return None, "no purple aperture stroke on this frame"
    grow_used = None
    for grow in (1, 2, 3, 4, 5):
        ap = em.clean(em.bridge(raw, grow), 400, close_iter=2)
        filled = ndimage.binary_fill_holes(ap)
        if int(filled.sum() - ap.sum()) >= 5000:
            grow_used = grow
            return filled, f"closed with a {grow} px growth"
    return None, "the purple loop does not close even with a 5 px growth"


def score(pred, ref):
    inter = int((pred & ref).sum())
    union = int((pred | ref).sum())
    iou = inter / union if union else float("nan")
    outside = int((pred & ~ref).sum())
    outside_share = outside / max(1, int(pred.sum()))
    # boundary distances, in source pixels
    pb = pred ^ ndimage.binary_erosion(pred, iterations=1)
    rb = ref ^ ndimage.binary_erosion(ref, iterations=1)
    d = ndimage.distance_transform_edt(~rb)[pb] if rb.any() and pb.any() else np.array([np.nan])
    return dict(iou=round(float(iou), 3), outside_share=round(float(outside_share), 3),
                boundary_median_px=round(float(np.nanmedian(d)), 1),
                boundary_p75_px=round(float(np.nanpercentile(d, 75)), 1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frame", required=True, help="annotated frame carrying the purple aperture")
    ap.add_argument("--write-ref", default="", help="save the reference aperture mask here")
    ap.add_argument("--score", default="", help="predicted aperture mask (PNG, non-zero = aperture)")
    args = ap.parse_args()
    if not os.path.isfile(args.frame):
        print(f"frame absent at {args.frame}. Skipping cleanly.")
        return 0
    ref, note = reference_aperture(args.frame)
    if ref is None:
        print(f"reference aperture not recovered: {note}")
        return 1
    print(f"reference aperture: {int(ref.sum())} px, {note}")
    print("one annotator drew it: a diagnostic of a detector, not agreement between examiners, "
          "and not validation.")
    if args.write_ref:
        Image.fromarray((ref * 255).astype(np.uint8)).save(args.write_ref)
        print(f"reference mask written to {args.write_ref}")
    if args.score:
        if not os.path.isfile(args.score):
            print(f"prediction absent at {args.score}. Skipping cleanly.")
            return 0
        pred = np.asarray(Image.open(args.score).convert("L")) > 127
        if pred.shape != ref.shape:
            print(f"shape mismatch: prediction {pred.shape} vs reference {ref.shape}. Not scored.")
            return 1
        r = score(pred, ref)
        print(f"IoU {r['iou']} | boundary median {r['boundary_median_px']} px, p75 {r['boundary_p75_px']} px | "
              f"{r['outside_share'] * 100:.1f}% of the predicted aperture is outside the mouth")
    return 0


if __name__ == "__main__":
    sys.exit(main())
