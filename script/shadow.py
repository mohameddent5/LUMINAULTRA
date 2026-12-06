"""The interproximal shadow: find the contact by the dark vertical line, not by the enamel mask.

A dentist finds a contact by the shadow in the embrasure, and a shadow is visible in a photograph
because it is a shadow. The enamel mask is the wrong instrument on a phone frame: measured on his
own annotated photograph it calls 49 percent of the tooth band enamel and reads 202 to 208 px of
thickness in a band 207 px tall, so the whole crown is "enamel" and there is no minimum to find.

So each column is scored by how much darker it is than the columns either side of it, and by how
much of the crown height that darkness persists over: a contact line runs most of the crown, a
stain or a crack does not. Candidates are then thinned by spacing, because two contacts cannot be
closer than a tooth, and the accepted set is required to be roughly evenly spaced, which is what
makes it anatomy rather than line hunting.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from finder4 import medf

NEAR = 2          # half width of the ridge itself, px
SIDE = (6, 20)    # the flanking windows the ridge is measured against
MIN_SPACING_FRAC = 0.45   # two contacts cannot be closer than this fraction of the median spacing
MAX_SPACING_FRAC = 2.2


def profile(clean, top, bot):
    """Per column: ridge depth, the fraction of the crown it persists over, and their product."""
    g = np.asarray(clean.convert("L")).astype(float)
    band = g[top:bot + 1, :]
    if band.shape[0] < 20:
        return None
    rowmed = np.median(band, axis=1, keepdims=True)
    d = rowmed - band                      # positive where the column is darker than its row median
    W = band.shape[1]
    depth = np.zeros(W)
    ext = np.zeros(W)
    for x in range(SIDE[1], W - SIDE[1]):
        near = d[:, x - NEAR:x + NEAR + 1].mean(axis=1)
        left = d[:, x - SIDE[1]:x - SIDE[0]].mean(axis=1)
        right = d[:, x + SIDE[0]:x + SIDE[1]].mean(axis=1)
        dip = near - (left + right) / 2.0
        depth[x] = float(dip.mean())
        hi = np.percentile(dip, 90)
        ext[x] = float((dip > max(3.0, 0.5 * hi)).mean()) if hi > 0 else 0.0
    score = medf(depth, 3) * medf(ext, 3)
    return {"depth": depth, "extent": ext, "score": score, "rows": [top, bot]}


def candidates(prof, min_spacing=40, floor_frac=0.0):
    s = prof["score"]
    W = len(s)
    top = float(s.max())
    if top <= 0:
        return []
    out = []
    for x in range(SIDE[1], W - SIDE[1]):
        if s[x] <= 0 or s[x] < floor_frac * top:
            continue
        if s[x] != s[max(0, x - min_spacing // 2):x + min_spacing // 2 + 1].max():
            continue
        if out and x - out[-1]["x"] <= min_spacing:
            if s[x] > out[-1]["score"]:
                out[-1] = {"x": x, "score": float(s[x]), "depth": float(prof["depth"][x]),
                           "extent": float(prof["extent"][x])}
            continue
        out.append({"x": x, "score": float(s[x]), "depth": float(prof["depth"][x]),
                    "extent": float(prof["extent"][x])})
    return out


def consistent(cands, n=3):
    """Keep the best run of candidates whose spacing is regular, which is what teeth look like.

    Returns (kept, dropped) so a caller can name what it threw away instead of silently trimming.
    """
    if len(cands) < n:
        return [], list(cands)
    best = None
    for i in range(len(cands)):
        for j in range(i + n - 1, len(cands)):
            run = cands[i:j + 1]
            sp = [b["x"] - a["x"] for a, b in zip(run[:-1], run[1:])]
            med = float(np.median(sp))
            if med <= 0:
                continue
            ok = all(MIN_SPACING_FRAC * med <= s <= MAX_SPACING_FRAC * med for s in sp)
            if not ok:
                continue
            tot = sum(c["score"] for c in run)
            if best is None or tot > best[0]:
                best = (tot, run)
    if best is None:
        return [], list(cands)
    kept = best[1]
    return kept, [c for c in cands if c not in kept]


if __name__ == "__main__":
    import glob
    import json
    from PIL import Image
    import annotation_reader as AR
    from contact_finder import clean_image, photo_for
    for p in sorted(glob.glob("/downloads/labels/*.label.json")):
        lab = json.load(open(p))
        im = Image.open("/downloads/" + lab["source"]).convert("RGB")
        a = np.asarray(im).astype(float)
        cyan, blue, red, pen = AR.masks(a)
        clean, _ = clean_image(im)
        ys = np.where(cyan.any(axis=1))[0]
        yr = np.where(red.any(axis=1))[0]
        prof = profile(clean, int(ys.min()), int(yr.max()))
        cands = candidates(prof, min_spacing=40, floor_frac=0.15)
        kept, dropped = consistent(cands, n=3)
        his = sorted(set(int(t["span_px"][0]) for t in lab["teeth"]) |
                     set(int(t["span_px"][1]) for t in lab["teeth"]))
        hits = [h for h in his if any(abs(c["x"] - h) <= 12 for c in kept)]
        print("==", lab["source"], "his", his)
        print("   kept", [c["x"] for c in kept], "-> %d/%d" % (len(hits), len(his)),
              "| dropped %d" % len(dropped))
    # the plate control: the same locator must not break a plate
    im = Image.open("/downloads/" + photo_for("c4278a6f")).convert("RGB")
    clean, _ = clean_image(im)
    prof = profile(clean, 192, 490)
    kept, _ = consistent(candidates(prof, min_spacing=40, floor_frac=0.15), n=3)
    print("== plate c4278a6f kept", [c["x"] for c in kept], "truth 260, 594, 922")


# ---- one locator that scores both signals, geometry voting ------------------------------

def locate(clean, top, bot, min_spacing=40):
    """Contacts from the shadow and the enamel-thickness minimum together, with geometry voting.

    Each signal is normalised by its own 95th percentile in this frame, so a frame's own photometry
    sets the scale and no absolute threshold travels between a plate and a phone photograph.
    """
    from enamel_band import enamel_mask
    prof = profile(clean, top, bot)
    if prof is None:
        return {"contacts": [], "reason": "band too short to score"}
    em = enamel_mask(clean)
    band = em[top:bot + 1, :]
    h = float(band.shape[0])
    thick = medf(band.sum(axis=0).astype(float), 5)
    W = len(thick)
    prom = np.zeros(W)
    for x in range(60, W - 60):
        lm = thick[max(0, x - 55):x - 10].max()
        rm = thick[x + 10:x + 55].max()
        prom[x] = min(lm, rm) - thick[x]
    sh = prof["score"]
    s95 = np.percentile(sh[sh > 0], 95) if (sh > 0).any() else 1.0
    p95 = np.percentile(prom[prom > 0], 95) if (prom > 0).any() else 1.0
    combined = 0.5 * (sh / (s95 + 1e-9)) + 0.5 * (np.clip(prom, 0, None) / h) / (p95 / h + 1e-9)
    cands = []
    for x in range(60, W - 60):
        if combined[x] <= 0:
            continue
        if combined[x] != combined[max(0, x - min_spacing // 2):x + min_spacing // 2 + 1].max():
            continue
        if cands and x - cands[-1]["x"] <= min_spacing:
            if combined[x] > cands[-1]["score"]:
                cands[-1] = {"x": x, "score": float(combined[x])}
            continue
        cands.append({"x": x, "score": float(combined[x])})
    kept, dropped = consistent(cands, n=3)
    return {"contacts": [c["x"] for c in kept], "dropped": [c["x"] for c in dropped],
            "n_candidates": len(cands),
            "basis": ("shadow depth times vertical extent, and the enamel-thickness minimum, each "
                      "normalised by its own 95th percentile in this frame, thinned by spacing and "
                      "kept only as a regularly spaced run")}
