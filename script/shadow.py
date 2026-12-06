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


# ---- one locator that scores both signals, with geometry voting ------------------------

def _dp_chain(cands, min_gap=40, max_gap=420):
    """The best chain of candidates whose spacings stay inside a tooth's plausible range.

    A plain "longest run" rule accepts fourteen contacts on a plate where there are three, because
    every extra candidate makes the run longer. This maximises the chain's own mean score under a
    hard spacing gate instead, so an extra weak candidate has to earn its place.
    """
    if not cands:
        return []
    n = len(cands)
    best = [None] * n
    prev = [-1] * n
    for i in range(n):
        best[i] = (cands[i]["score"], 1)
        for j in range(i):
            gap = cands[i]["x"] - cands[j]["x"]
            if not (min_gap <= gap <= max_gap):
                continue
            if best[j] is None:
                continue
            tot, cnt = best[j]
            cand = (tot + cands[i]["score"], cnt + 1)
            if cand[0] > best[i][0]:        # total score, not mean: a mean prefers one strong contact
                best[i] = cand
                prev[i] = j
    end = max(range(n), key=lambda i: best[i][0])
    chain = []
    while end != -1:
        chain.append(cands[end])
        end = prev[end]
    return sorted(chain, key=lambda c: c["x"])


def locate(clean, top, bot, min_spacing=40, include_strong=0.30):
    """Contacts from the shadow and the enamel-thickness minimum together, with geometry voting.

    Each signal is normalised by its own 95th percentile in this frame, so the frame's own photometry
    sets the scale and no absolute threshold travels between a plate and a phone photograph. The
    accepted set is a chain under a hard spacing gate, and the midline is placed as the symmetry axis
    between the outermost accepted contacts.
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
    p95 = np.percentile(np.clip(prom, 0, None)[prom > 0], 95) if (prom > 0).any() else 1.0
    combined = 0.5 * (sh / (s95 + 1e-9)) + 0.5 * (np.clip(prom, 0, None) / (p95 + 1e-9))
    cands = []
    for x in range(60, W - 60):
        if combined[x] <= 0:
            continue
        if combined[x] != combined[max(0, x - min_spacing // 2):x + min_spacing // 2 + 1].max():
            continue
        if cands and x - cands[-1]["x"] <= min_spacing:
            if combined[x] > cands[-1]["score"]:
                cands[-1] = {"x": x, "score": float(combined[x]),
                             "shadow": float(sh[x] / (s95 + 1e-9)),
                             "mask": float(np.clip(prom[x], 0, None) / (p95 + 1e-9))}
            continue
        cands.append({"x": x, "score": float(combined[x]),
                      "shadow": float(sh[x] / (s95 + 1e-9)),
                      "mask": float(np.clip(prom[x], 0, None) / (p95 + 1e-9))})
    if cands:
        top = max(c["score"] for c in cands)
        cands = [c for c in cands if c["score"] >= 0.15 * top]
    chain = _dp_chain(cands)
    # the chain maximises total score under a spacing gate, so a strong candidate that does not fit the
    # gate's idea of regular spacing is discarded even when the shadow clearly shows a contact there.
    # Those are detected-and-discarded, not missed: keep any candidate above `include_strong` of the
    # frame's own scale that respects the minimum spacing against what the chain already holds.
    if include_strong and chain:
        kept = sorted(chain, key=lambda c: c["x"])
        for c in sorted(cands, key=lambda c: -c["score"]):
            if any(abs(c["x"] - k["x"]) < min_spacing for k in kept):
                continue
            if c["score"] >= include_strong:
                kept.append(c)
        chain = sorted(kept, key=lambda c: c["x"])
    if len(chain) < 3:
        return {"contacts": [], "candidates": [c["x"] for c in cands], "chain": [c["x"] for c in chain],
                "reason": ("only %d contacts survive the spacing gate, and three are needed to anchor a "
                           "ladder" % len(chain))}
    mid = midline_between(clean, top, bot, chain[0]["x"], chain[-1]["x"])
    return {"contacts": [c["x"] for c in chain],
            "confidence": [round(c["score"], 3) for c in chain],
            "shadow_only": [c["x"] for c in chain if c["shadow"] > 2 * c["mask"]],
            "mask_only": [c["x"] for c in chain if c["mask"] > 2 * c["shadow"]],
            "midline": (None if mid is None else {"x": mid[1], "correlation": round(mid[0], 3)}),
            "n_candidates": len(cands),
            "basis": ("shadow depth times vertical extent and the enamel-thickness minimum, each "
                      "normalised by its own 95th percentile in this frame, thinned by spacing, then a "
                      "chain under a hard spacing gate; the midline is the symmetry axis between the "
                      "outermost accepted contacts")}


def midline_between(clean, top, bot, x0, x1):
    """The axis that minimises the difference between the crown region and its own reflection."""
    x0, x1, top, bot = int(x0), int(x1), int(top), int(bot)
    g = np.asarray(clean.convert("L")).astype(float)
    col = medf(np.median(g[top:bot + 1, :], axis=0), 5)
    span = x1 - x0
    half = int(0.25 * span)
    if half < 10:
        return None
    best = None
    for m in range(int(x0 + 0.25 * span), int(x1 - 0.25 * span)):
        L = col[m - half:m][::-1]
        R = col[m:m + half]
        if len(L) != len(R) or len(L) < 10:
            continue
        L = L - L.mean()
        R = R - R.mean()
        c = float((L * R).sum() / ((np.linalg.norm(L) * np.linalg.norm(R)) + 1e-9))
        if best is None or c > best[0]:
            best = (c, m)
    return best


def verdict(clean, top, bot, min_spacing=40, tol=14):
    """Run each signal as its own locator and let them agree, or refuse and name the disagreement.

    The instruction this implements: where the two signals disagree the output is the refusal with the
    disagreement named, not the average of two opinions. A contact both signals place is reported as
    agreed; a contact only one signal places is reported with the signal that placed it and its x; the
    midline is reported only when the two chains agree on the same outermost contacts, because the
    midline is computed from them.
    """
    from enamel_band import enamel_mask
    prof = profile(clean, top, bot)
    if prof is None:
        return {"verdict": "refuse", "reason": "band too short to score"}
    em = enamel_mask(clean)
    band = em[top:bot + 1, :]
    thick = medf(band.sum(axis=0).astype(float), 5)
    W = len(thick)
    prom = np.zeros(W)
    for x in range(60, W - 60):
        lm = thick[max(0, x - 55):x - 10].max()
        rm = thick[x + 10:x + 55].max()
        prom[x] = min(lm, rm) - thick[x]

    def chain_of(score):
        cands = []
        for x in range(60, W - 60):
            if score[x] <= 0:
                continue
            if score[x] != score[max(0, x - min_spacing // 2):x + min_spacing // 2 + 1].max():
                continue
            if cands and x - cands[-1]["x"] <= min_spacing:
                if score[x] > cands[-1]["score"]:
                    cands[-1] = {"x": x, "score": float(score[x])}
                continue
            cands.append({"x": x, "score": float(score[x])})
        if cands:
            hi = max(c["score"] for c in cands)
            cands = [c for c in cands if c["score"] >= 0.15 * hi]
        return _dp_chain(cands)

    sh = prof["score"]
    s95 = np.percentile(sh[sh > 0], 95) if (sh > 0).any() else 1.0
    pc = np.clip(prom, 0, None)
    p95 = np.percentile(pc[pc > 0], 95) if (pc > 0).any() else 1.0
    a = chain_of(sh / (s95 + 1e-9))
    b = chain_of(pc / (p95 + 1e-9))
    agreed, shadow_only = [], []
    for c in a:
        if any(abs(c["x"] - d["x"]) <= tol for d in b):
            agreed.append(c["x"])
        else:
            shadow_only.append(c["x"])
    mask_only = [d["x"] for d in b if not any(abs(d["x"] - c["x"]) <= tol for c in a)]
    out = {"shadow": [c["x"] for c in a], "mask": [d["x"] for d in b],
           "agreed": agreed, "shadow_only": shadow_only, "mask_only": mask_only}
    if len(agreed) < 3:
        out.update({"verdict": "refuse",
                    "reason": ("the two signals place only %d contacts in common, and three are needed to "
                               "anchor a ladder" % len(agreed))})
        return out
    if shadow_only or mask_only:
        parts = []
        if shadow_only:
            parts.append("the shadow places %s and the enamel thickness does not"
                         % ", ".join(str(x) for x in shadow_only))
        if mask_only:
            parts.append("the enamel thickness places %s and the shadow does not"
                         % ", ".join(str(x) for x in mask_only))
        out.update({"verdict": "refuse",
                    "reason": "the two signals agree on %s but disagree elsewhere: %s"
                              % (", ".join(str(x) for x in agreed), "; ".join(parts))})
        return out
    lo, hi = min(agreed), max(agreed)
    mid = midline_between(clean, top, bot, lo, hi)
    out.update({"verdict": "accept", "contacts": agreed,
                "midline": (None if mid is None else {"x": mid[1], "correlation": round(mid[0], 3)}),
                "reason": "both signals place the same %d contacts" % len(agreed)})
    return out


def midline_tilted(clean, top, bot, x0, x1, tilt_deg=12.0, step=1.0):
    """The dental midline as the axis of near symmetry, allowing the smile to be canted.

    A vertical mirror search cannot find the axis of a smile that is rolled or canted, and his are: the
    plate's axis is vertical and the search finds it to 1 px, while on his frames the axis of symmetry
    of the band is the face's, not the teeth's. So the band is sheared over a range of tilts and the
    best (tilt, axis) is kept, and the profile is detrended first so a lighting gradient across the
    mouth cannot pass for symmetry.
    """
    g = np.asarray(clean.convert("L")).astype(float)
    x0, x1, top, bot = int(x0), int(x1), int(top), int(bot)
    if x1 - x0 < 60 or bot - top < 20:
        return None
    band = g[top:bot + 1, :]
    rows = np.arange(band.shape[0], dtype=float)
    ymid = band.shape[0] / 2.0
    best = None
    for t in np.arange(-tilt_deg, tilt_deg + 0.5, step):
        shift = np.tan(np.radians(t)) * (rows - ymid)
        prof = np.zeros(band.shape[1])
        cnt = np.zeros(band.shape[1])
        for r in range(band.shape[0]):
            s = shift[r]
            lo = max(0, int(np.floor(s)))
            frac = s - lo
            xs = np.arange(band.shape[1])
            src = np.clip(xs - lo, 0, band.shape[1] - 1)
            vals = band[r, src]
            if lo + 1 < band.shape[1]:
                vals2 = band[r, np.clip(xs - lo - 1, 0, band.shape[1] - 1)]
                vals = vals * (1 - frac) + vals2 * frac
            prof += vals
            cnt += 1
        prof = prof / np.maximum(cnt, 1)
        # detrend so a lighting gradient cannot look like symmetry
        k = 41
        if len(prof) > k:
            trend = np.convolve(prof, np.ones(k) / k, mode="same")
            prof = prof - trend
        half = int(0.22 * (x1 - x0))
        if half < 12:
            continue
        for m in range(x0 + int(0.3 * (x1 - x0)), x1 - int(0.3 * (x1 - x0))):
            L = prof[m - half:m][::-1]
            R = prof[m:m + half]
            if len(L) != len(R) or len(L) < 12:
                continue
            L = L - L.mean()
            R = R - R.mean()
            d = (np.linalg.norm(L) * np.linalg.norm(R)) + 1e-9
            c = float((L * R).sum() / d)
            if best is None or c > best[0]:
                best = (c, m, float(t))
    if best is None:
        return None
    return {"x": int(best[1]), "tilt_deg": round(best[2], 1), "correlation": round(best[0], 3)}
