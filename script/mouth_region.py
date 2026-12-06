"""Whether a candidate mouth region is a mouth, judged by what it contains and not by who proposed it.

A face landmark model reports where it believes the lips are from a global fit, and on a cropped face
that fit drifts: measured on image-d3384b8b the inner-lip contour came out as a 32 px sliver at
y 710-743 while the teeth in that frame sit at y 578-681, and on image-5a6a0b05 the contour ran along
the lower lip under the teeth. A model's confidence is provenance, not evidence.

So a region is accepted only if it holds the crown row: tooth-coloured pixels must be a plausible
fraction of it, must span a plausible fraction of its width, and must sit inside it rather than above
or below it. Where the test fails the region is refused and named invalid, and the frame is refused
with it, because a mouth region that is wrong is worse than none.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import tooth_region as TR

MIN_TOOTH_FRAC = 0.06     # tooth-coloured pixels as a fraction of the region
MIN_WIDTH_SPAN = 0.40     # their horizontal span as a fraction of the region's width
MAX_ABOVE_BELOW = 0.35    # fraction of them that may lie outside the region's own rows


def validate(im, box, cuts):
    """Is this box a mouth region? Returns a verdict with the numbers behind it."""
    x0, y0, x1, y1 = [int(v) for v in box]
    W, H = im.size
    x0, y0 = max(0, x0), max(0, y0)
    x1, y1 = min(W - 1, x1), min(H - 1, y1)
    if x1 - x0 < 20 or y1 - y0 < 10:
        return {"ok": False, "reason": "the region is %dx%d, too small to hold a tooth row" % (x1 - x0, y1 - y0)}
    a = np.asarray(im.convert("RGB")).astype(np.uint8)
    L = TR._lab(a)
    Lv, av, bv = L[:, :, 0], L[:, :, 1] - 128, L[:, :, 2] - 128
    chroma = np.sqrt(av ** 2 + bv ** 2)
    hue = (np.degrees(np.arctan2(bv, av)) + 360.0) % 360.0
    tooth = ((Lv >= cuts["L_min"]) & (chroma <= cuts["chroma_max"]) &
             (hue >= cuts["hue_lo"]) & (hue <= cuts["hue_hi"]))
    inside = tooth[y0:y1 + 1, x0:x1 + 1]
    frac = float(inside.mean())
    out = {"tooth_fraction": round(frac, 3), "box": [x0, y0, x1, y1]}
    if frac < MIN_TOOTH_FRAC:
        out.update({"ok": False,
                    "reason": ("only %.1f percent of this region is tooth-coloured, so the region does not "
                               "contain a crown row" % (100.0 * frac))})
        return out
    ys, xs = np.where(inside)
    span = (xs.max() - xs.min()) / float(max(1, x1 - x0))
    out["width_span"] = round(float(span), 2)
    if span < MIN_WIDTH_SPAN:
        out.update({"ok": False,
                    "reason": ("the tooth-coloured pixels span %.0f percent of the region's width, so the region "
                               "is not centred on the crown row" % (100.0 * span))})
        return out
    # does the crown row sit inside the region, or above or below it?
    t_ys = np.where(tooth.any(axis=1))[0]
    t_ys = t_ys[(t_ys >= 0)]
    above = float((t_ys < y0).sum()) / max(1, len(t_ys))
    below = float((t_ys > y1).sum()) / max(1, len(t_ys))
    out["rows_above"] = round(above, 2)
    out["rows_below"] = round(below, 2)
    if above > MAX_ABOVE_BELOW:
        out.update({"ok": False,
                    "reason": ("%.0f percent of the tooth-coloured rows in this frame lie above the region, so the "
                               "region is below the teeth" % (100.0 * above))})
        return out
    if below > MAX_ABOVE_BELOW:
        out.update({"ok": False,
                    "reason": ("%.0f percent of the tooth-coloured rows lie below the region, so the region is "
                               "above the teeth" % (100.0 * below))})
        return out
    out.update({"ok": True, "reason": "the region holds the crown row"})
    return out
