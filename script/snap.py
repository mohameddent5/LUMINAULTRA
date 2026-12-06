"""His hand decides WHICH contact; the shadow decides WHERE it is exactly.

Each selected boundary is moved to the nearest shadow peak within a tolerance, then the set is re-measured and
re-fitted with the same profile. Reported at 10, 20 and 30 px because his strokes are 19 to 21 px wide and a
12 px tolerance is already known to be too tight.
"""
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import shadow, contact_diagnosis as CD
import shape_select as SS
from contact_finder import clean_image

PROFILE = SS.PROFILE
SMALLEST = SS.SMALLEST


def peaks(path):
    im = Image.open(path).convert("RGB")
    clean, _ = clean_image(im)
    top, bot = CD.band_from_ink(im)
    cands = shadow.candidates(shadow.profile(clean, top, bot))
    return np.array([c["x"] for c in cands], float)


def snap(b, pk, tol):
    out = []
    for x in b:
        if pk.size:
            j = int(np.argmin(np.abs(pk - x)))
            out.append(float(pk[j]) if abs(pk[j] - x) <= tol else float(x))
        else:
            out.append(float(x))
    return out


def refit(b, p0, mlen):
    w = np.diff(np.asarray(b, float))
    prof = PROFILE[p0:p0 + mlen]
    k = float((w * prof).sum() / (prof ** 2).sum())
    mm = w / k
    rms = float(np.sqrt(((mm - prof) ** 2).mean()))
    return k, mm, rms


def run(path, cache):
    im = Image.open(path).convert("RGB")
    kb = SS.k_bounds(im.width)
    key = os.path.basename(path)
    if key in cache:
        sel = cache[key]
    else:
        f = SS.select(path)
        if "error" in f:
            q = SS.select_partial(path)
            sel = {"boundaries": q["boundaries"], "p0": q["profile_from"], "mlen": q["measured"]}
        else:
            sel = {"boundaries": f["boundaries"], "p0": 0, "mlen": 6}
        cache[key] = sel
    pk = peaks(path)
    rows = {}
    for tol in (0, 10, 20, 30):
        b = snap(sel["boundaries"], pk, tol) if tol else sel["boundaries"]
        k, mm, rms = refit(b, sel["p0"], sel["mlen"])
        rows[tol] = {"k": round(k, 2), "mm": [round(float(x), 2) for x in mm],
                     "rms": round(rms, 2), "moved": int(sum(1 for x, y in zip(sel["boundaries"], b) if abs(x - y) > 0.5))}
    return {"p0": sel["p0"], "mlen": sel["mlen"], "rows": rows, "peaks": int(pk.size)}
