#!/usr/bin/env python3
"""Anchor the aperture to the lower lip instead of choosing the brightest region.

The enamel finder's failure on the lip-down frame is not a failure to find anything: it finds the
lower lip and calls it enamel, because the lower lip is the brightest wide structure below the
mouth. So this takes the lower lip first, which is found reliably as the saturated pink band, and
then uses the anatomy: the upper teeth sit immediately above the lower lip's own top edge. The
enamel is the bright band on that edge, bounded above by the upper lip. On a frame where the lip
covers the crowns the band is short, which is correct.

The aperture's floor comes for free and measured: it is the lower lip's top edge, not a fraction of
a band height.

When the lower lip is not visible there is nothing to anchor to, and this says so and returns no
aperture. It never falls back to the brightest region, because that fallback is the defect.

    python3 research/dsd/aperture_lipanchor.py --frame IMG [--write MASK.png] [--score-against REF.png]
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

UP_FRACTION = 0.35     # of the visible crown band, above it: the gingiva band
MIN_LIP_PX = 0.004     # of the frame; below this the lower lip is not in the frame


def lower_lip(rgb):
    """The saturated pink band. On these frames the largest such structure is the lower lip."""
    L, _, _ = em.to_lab(rgb)
    h, s, v = em.hue_sat_val(rgb)
    pink = (((h < 25) | (h > 335)) & (s >= 0.32) & (L >= 35) & (L <= 175))
    lab, n = ndimage.label(pink)
    if n == 0:
        return None, "no saturated pink band at all"
    areas = ndimage.sum(pink, lab, np.arange(1, n + 1))
    i = int(np.argmax(areas)) + 1
    if areas[i - 1] < MIN_LIP_PX * rgb.shape[0] * rgb.shape[1]:
        return None, (f"the largest pink structure is {int(areas[i-1])} px, below the "
                      f"{int(MIN_LIP_PX * rgb.shape[0] * rgb.shape[1])} px a lower lip needs")
    return lab == i, "lower lip"


def aperture(rgb):
    L, _, _ = em.to_lab(rgb)
    h, w = L.shape
    lip, why = lower_lip(rgb)
    if lip is None:
        return None, f"no anchor: {why}"
    ys, xs = np.nonzero(lip)
    ly0, ly1 = int(ys.min()), int(ys.max())
    lx0, lx1 = int(xs.min()), int(xs.max())
    # the lower lip's own top edge, per column, smoothed: this is the aperture's floor
    top = np.full(w, np.nan)
    for x in range(lx0, lx1 + 1):
        col = np.nonzero(lip[:, x])[0]
        if len(col):
            top[x] = col.min()
    ok = ~np.isnan(top)
    if ok.sum() < 20:
        return None, "the lower lip has no usable top edge"
    idx = np.nonzero(ok)[0]
    top_interp = np.interp(np.arange(w), idx, top[idx])
    top_smooth = ndimage.median_filter(top_interp, size=9)

    # the enamel band sits on that edge: the bright run immediately above it, per column
    band = np.zeros_like(L, bool)
    band[int(0.05 * h):int(0.95 * h), int(0.02 * w):int(0.98 * w)] = True
    cut = aph.otsu(L[band])
    bright = (L > cut) & band
    runs = np.zeros(w, int)
    tops = np.full(w, np.nan)
    for x in idx:
        y = int(top_smooth[x]) - 2
        k = 0
        while y >= 0 and bright[y, x] and k < 0.5 * h:
            k += 1
            y -= 1
        runs[x] = k
        if k:
            tops[x] = int(top_smooth[x]) - 2 - k + 1
    cols = [x for x in idx if runs[x] >= 8]
    if len(cols) < 20:
        return None, f"only {len(cols)} columns carry a bright run above the lower lip: no crown band"
    bx0, bx1 = min(cols), max(cols)
    by0 = int(np.nanpercentile(tops[cols], 10))
    by1 = int(np.nanpercentile(top_smooth[cols], 90))
    bh = max(1, by1 - by0)
    up = int(round(UP_FRACTION * bh))

    # the region between the measured floor and the band extended upward for the gingiva
    region = np.zeros_like(L, bool)
    yy = np.arange(h)[:, None]
    inside = (np.arange(w) >= bx0) & (np.arange(w) <= bx1)
    region = (yy >= max(0, by0 - up)) & (yy <= top_smooth[None, :]) & inside[None, :]
    region = ndimage.binary_fill_holes(region)
    if region.sum() < 3000:
        return None, f"the anchored region is only {int(region.sum())} px"
    ys2, xs2 = np.nonzero(region)
    note = (f"source: photograph, anchored on the lower lip (top edge y{int(np.nanmin(top_smooth[idx]))}"
            f"-{int(np.nanmax(top_smooth[idx]))}). crown band y{by0}-{by1} x{bx0}-{bx1}, "
            f"{len(cols)} columns, extension {up} px up, floor measured. aperture {int(region.sum())} px, "
            f"bbox x{xs2.min()}-{xs2.max()} y{ys2.min()}-{ys2.max()}")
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
