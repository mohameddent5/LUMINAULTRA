"""The mouth region from the lips, for frames where no face is found.

Lips are chromatically red, teeth are not, and skin sits between. So the mouth aperture is the hole
enclosed by the largest red region: threshold the red-green axis in Lab, take the largest connected
component, fill it, and the non-red area inside it is the aperture. This needs no face model and no
registration, and it works on a frame that carries only a mouth.

It refuses on a frame with no red region big enough to be lips, which is what a retracted intraoral
plate is, and that is correct: a plate carries no lips and its band comes from its own ink.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

try:
    import cv2
except Exception:      # pragma: no cover
    cv2 = None

MIN_LIP_AREA_FRAC = 0.002     # lips are at least this much of a frame that has lips
MIN_APERTURE_FRAC = 0.0008    # a mouth opening is at least this much of the frame
APERTURE_ASPECT_MIN = 1.5     # a mouth opening is wider than it is tall


def _lab(im):
    a = np.asarray(im.convert("RGB")).astype(np.uint8)
    return cv2.cvtColor(a, cv2.COLOR_RGB2LAB).astype(float)


def aperture(im, a_cut=None, min_area_frac=MIN_LIP_AREA_FRAC):
    """The mouth opening enclosed by the lips, with the numbers needed to judge it."""
    if cv2 is None:
        return {"ok": False, "reason": "no OpenCV in this box"}
    L = _lab(im)
    a = L[:, :, 1] - 128.0
    H, W = a.shape
    cut = float(np.percentile(a, 80)) if a_cut is None else float(a_cut)
    cut = max(cut, 14.0)                     # a* of 14 above neutral is red, not merely warm
    red = (a >= cut).astype(np.uint8)
    red = cv2.morphologyEx(red, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(red, connectivity=8)
    if n <= 1:
        return {"ok": False, "a_cut": round(cut, 1), "reason": "no red region large enough to be lips"}
    i = int(np.argmax(stats[1:, cv2.CC_STAT_AREA])) + 1
    lip_area = int(stats[i, cv2.CC_STAT_AREA])
    lip_frac = lip_area / float(H * W)
    out = {"a_cut": round(cut, 1), "lip_area_frac": round(lip_frac, 4),
           "lip_bbox": [int(stats[i, cv2.CC_STAT_LEFT]), int(stats[i, cv2.CC_STAT_TOP]),
                        int(stats[i, cv2.CC_STAT_LEFT] + stats[i, cv2.CC_STAT_WIDTH]),
                        int(stats[i, cv2.CC_STAT_TOP] + stats[i, cv2.CC_STAT_HEIGHT])]}
    if lip_frac < min_area_frac:
        out.update({"ok": False,
                    "reason": ("the largest red region is %.2f percent of the frame, too small to be lips: "
                               "this frame has no lips in it" % (100.0 * lip_frac))})
        return out
    ring = (lab == i).astype(np.uint8)
    filled = ring.copy()
    ff = np.zeros((H + 2, W + 2), np.uint8)
    cv2.floodFill(filled, ff, (0, 0), 1)          # fill the outside, so the holes stay 0
    holes = ((filled == 0) & (ring == 0)).astype(np.uint8)
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(holes, connectivity=8)
    if n2 <= 1:
        out.update({"ok": False, "reason": "the lips enclose no opening: the mouth is closed in this frame"})
        return out
    j = int(np.argmax(st2[1:, cv2.CC_STAT_AREA])) + 1
    ap = int(st2[j, cv2.CC_STAT_AREA])
    ap_frac = ap / float(H * W)
    bx = [int(st2[j, cv2.CC_STAT_LEFT]), int(st2[j, cv2.CC_STAT_TOP]),
          int(st2[j, cv2.CC_STAT_LEFT] + st2[j, cv2.CC_STAT_WIDTH]),
          int(st2[j, cv2.CC_STAT_TOP] + st2[j, cv2.CC_STAT_HEIGHT])]
    aspect = (bx[2] - bx[0]) / float(max(1, bx[3] - bx[1]))
    out.update({"aperture_area_frac": round(ap_frac, 4), "aperture_bbox": bx,
                "aperture_aspect": round(aspect, 2)})
    if ap_frac < MIN_APERTURE_FRAC:
        out.update({"ok": False,
                    "reason": ("the opening enclosed by the lips is %.2f percent of the frame, too small to "
                               "hold a tooth row" % (100.0 * ap_frac))})
        return out
    if bx[0] <= 1 or bx[1] <= 1 or bx[2] >= W - 2 or bx[3] >= H - 2:
        out.update({"ok": False,
                    "reason": ("the enclosed opening runs to the edge of the frame at %s, so it is the shadow "
                               "under a jaw or a dark background and not a mouth opening" % bx)})
        return out
    if aspect < APERTURE_ASPECT_MIN:
        out.update({"ok": False,
                    "reason": ("the enclosed opening is %s, which is taller than it is wide: that is not a "
                               "mouth opening" % out["aperture_aspect"])})
        return out
    out.update({"ok": True, "mask": (lab2 == j),
                "reason": "the mouth opening enclosed by the lips"})
    return out
