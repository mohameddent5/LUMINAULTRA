"""The crown row proposes the region, instead of a model proposing a region and the teeth being checked against it.

Every route that starts from a face or from lips has drifted on his crops: the landmark mouth sits 100 to
130 px below the teeth, and the lip ring is not closed once the lips are retracted. So the inverse: find
tooth-coloured pixels, join them along the row, take the largest region that is wider than it is tall and
does not run off the frame, and let that region's own rows be the band. The region is then a claim about
where the crowns are, and it is checked against the same things every other region is checked against.

It is allowed to refuse. A frame where no tooth-coloured region is wider than it is tall has no crown row
this system can find, and saying so is better than naming a forehead.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

try:
    import cv2
except Exception:      # pragma: no cover
    cv2 = None

import tooth_region as TR

MIN_ASPECT = 1.3       # a crown row is wider than it is tall
MIN_AREA_FRAC = 0.002  # and is at least this much of the frame
MAX_BORDER = 0.15      # a crown row does not run off the frame


def find(im, cuts, close_px=(9, 25)):
    """The crown row: the largest tooth-coloured region that is wider than tall and does not touch the edge."""
    if cv2 is None:
        return {"ok": False, "reason": "no OpenCV in this box"}
    a = np.asarray(im.convert("RGB")).astype(np.uint8)
    L = TR._lab(a)
    Lv, av, bv = L[:, :, 0], L[:, :, 1] - 128, L[:, :, 2] - 128
    chroma = np.sqrt(av ** 2 + bv ** 2)
    hue = (np.degrees(np.arctan2(bv, av)) + 360.0) % 360.0
    m = ((Lv >= cuts["L_min"]) & (chroma <= cuts["chroma_max"]) &
         (hue >= cuts["hue_lo"]) & (hue <= cuts["hue_hi"])).astype(np.uint8)
    H, W = m.shape
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones(close_px, np.uint8))   # bridge the contacts
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    best = None
    tried = []
    for i in range(1, n):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area < MIN_AREA_FRAC * H * W:
            continue
        bx, by = int(stats[i, cv2.CC_STAT_LEFT]), int(stats[i, cv2.CC_STAT_TOP])
        bw, bh = int(stats[i, cv2.CC_STAT_WIDTH]), int(stats[i, cv2.CC_STAT_HEIGHT])
        aspect = bw / float(max(1, bh))
        comp = (lab == i)
        border = TR._border_fraction(comp)
        tried.append({"bbox": [bx, by, bx + bw, by + bh], "aspect": round(aspect, 2),
                      "area_frac": round(area / float(H * W), 4), "border": round(border, 3)})
        if aspect < MIN_ASPECT or border > MAX_BORDER:
            continue
        if best is None or area > best[0]:
            best = (area, [bx, by, bx + bw, by + bh], comp, aspect, border)
    out = {"considered": tried[:6], "n_considered": len(tried)}
    if best is None:
        out.update({"ok": False,
                    "reason": ("no tooth-coloured region in this frame is both wider than it is tall and inside "
                               "the frame, so there is no crown row to take a band from")})
        return out
    area, bbox, comp, aspect, border = best
    out.update({"ok": True, "bbox": bbox, "aspect": round(aspect, 2),
                "area_frac": round(area / float(H * W), 4), "border": round(border, 3),
                "band": [bbox[1], bbox[3]], "mask": comp,
                "reason": "the crown row proposed the region"})
    return out
