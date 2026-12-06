"""Why his contacts are missed: no candidate at all, or a candidate the chain refuses.

Two questions, measured separately, because they need different fixes. If the shadow score has no peak at
his contact, the signal is absent and no selection rule will recover it. If a peak exists but the chain
drops it, the fix is in the selection. A third test asks whether a contact can be judged without segmenting
the teeth first: enamel on both sides of the candidate, which is the local version of "a gap between two
crowns", scored per candidate.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

import annotation_reader as AR
import shadow
from contact_finder import clean_image
from enamel_band import enamel_mask


def band_from_ink(im):
    a = np.asarray(im).astype(float)
    cyan, blue, red, pen = AR.masks(a)
    ys = np.where(cyan.any(axis=1))[0]
    yr = np.where(red.any(axis=1))[0]
    return int(ys.min()), int(yr.max())


def both_sides(em, top, bot, x, near=8, far=40):
    """Fraction of crown rows with enamel within `far` px on each side, minimum of the two sides."""
    x = int(round(float(x)))
    band = em[top:bot + 1, :]
    L = band[:, max(0, x - far):max(0, x - near)]
    R = band[:, x + near:x + far]
    if L.size == 0 or R.size == 0:
        return 0.0
    return float(min(L.any(axis=1).mean(), R.any(axis=1).mean()))


def diagnose(path):
    im = Image.open(path).convert("RGB")
    top, bot = band_from_ink(im)
    clean, _ = clean_image(im)
    prof = shadow.profile(clean, top, bot)
    s = prof["score"]
    s95 = np.percentile(s[s > 0], 95) if (s > 0).any() else 1.0
    v = shadow.locate(clean, top, bot)
    em = enamel_mask(clean)
    his = [c["x"] for c in AR.read2(path)["contacts"]]
    rows = []
    for h in his:
        lo, hi = int(max(0, h - 12)), int(min(len(s) - 1, h + 12))
        peak = lo + int(np.argmax(s[lo:hi + 1]))
        strength = float(s[peak] / s95)
        found = any(abs(c - h) <= 12 for c in v["contacts"])
        rows.append({"his": h, "peak": peak, "offset": peak - h, "strength": round(strength, 2),
                     "in_chain": found,
                     "state": ("in chain" if found else
                               ("candidate exists" if strength > 0.15 else "no candidate")),
                     "both_sides": round(both_sides(em, top, bot, h), 2)})
    return {"path": os.path.basename(path), "band": [top, bot],
            "chain_n": len(v["contacts"]), "his_n": len(his), "rows": rows,
            "his_both_sides_median": round(float(np.median([r["both_sides"] for r in rows])), 2) if rows else None}


if __name__ == "__main__":
    import json
    for p in sys.argv[1:]:
        print(json.dumps(diagnose(p), indent=1))
