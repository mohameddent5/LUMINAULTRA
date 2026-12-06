"""The band, defined by tooth colour and connectivity instead of by rows.

The old band was a pair of rows taken from the ink on a reference plate, and it was wrong on a phone
photograph for a reason that repeats: a median taken across the full width of each row says a forehead
is a mouth and a mouth is not. So the band is not defined by rows here at all. Each pixel is classified
on its own colour, tooth pixels are joined into one connected region, and the largest region's bounding
box is the band. The band becomes a result of the photograph rather than an assumption about it.

The colour test is tooth, not brightness: high value, low saturation, hue in the white to yellow-white
range. Lip, skin and beard fail on saturation or hue even when they are as bright as enamel, which is
the failure the row median could not see. The thresholds are not fixed absolute numbers: the saturation
and value cuts are taken from the frame's own distributions, so a darker photograph moves its own cut.
Hue is the one cut that stays absolute, because white-to-yellow is a property of enamel and not of the
lighting.

Three guards, because a colour region is a new way to be confidently wrong: the region's coverage of
the frame is reported every run, a region that is absent, tiny or fragmented is a refusal with its own
words, and nothing here falls back to the row band, because the row band is what produced a midline
130 px wrong.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

try:
    import cv2
except Exception:      # pragma: no cover
    cv2 = None

MIN_COVERAGE = 0.004     # below this the teeth are a few hundred pixels: too small to place contacts
MAX_COVERAGE = 0.55      # above this the "tooth" region is the frame: skin, wall, or a white background
MIN_PURITY = 0.45        # largest component as a fraction of all tooth-coloured pixels
MAX_EDGE = 0.25          # fraction of the region's boundary that may lie on the frame border


def _hsv(rgb):
    a = np.asarray(rgb)
    if cv2 is not None:
        hsv = cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2HSV)
        return (hsv[:, :, 0].astype(float) * 2.0,      # OpenCV hue is 0-179; degrees are 0-358
                hsv[:, :, 1].astype(float) / 255.0,
                hsv[:, :, 2].astype(float) / 255.0)
    from PIL import Image
    hsv = np.asarray(Image.fromarray(a.astype(np.uint8)).convert("HSV")).astype(float)
    return hsv[:, :, 0] * 360.0 / 255.0, hsv[:, :, 1] / 255.0, hsv[:, :, 2] / 255.0


def classify(rgb, sat_frac=0.35, val_frac=0.45, hue_max=70.0):
    """Per pixel: tooth-coloured. Saturation and value cuts are this frame's own percentiles."""
    h, s, v = _hsv(rgb)
    s_cut = float(np.percentile(s, sat_frac * 100.0))
    v_cut = float(np.percentile(v, val_frac * 100.0))
    m = (s <= s_cut) & (v >= v_cut) & (h <= hue_max)
    return m, {"s_cut": round(s_cut, 4), "v_cut": round(v_cut, 4), "hue_max": hue_max}


def largest_region(mask, close_px=5, min_area=200):
    """The largest connected component of the tooth-coloured mask, closed so a contact gap does not split it."""
    if cv2 is None or not mask.any():
        return mask, 0, 0
    k = np.ones((close_px, close_px), np.uint8)
    m = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, k)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    if n <= 1:
        return np.zeros_like(mask), 0, int(mask.sum())
    areas = stats[1:, cv2.CC_STAT_AREA]
    i = int(np.argmax(areas)) + 1
    comp = (lab == i)
    total = int(mask.sum())
    if int(areas[i - 1]) < min_area:
        return np.zeros_like(mask), 0, total
    return comp, int(areas[i - 1]), total


def _border_fraction(comp):
    """How much of the region's own boundary is the frame border. Teeth sit inside the mouth, walls do not."""
    H, W = comp.shape
    e = np.zeros_like(comp)
    e[0, :] = e[-1, :] = True
    e[:, 0] = e[:, -1] = True
    b = comp & ~_erode(comp)
    nb = int(b.sum())
    if nb == 0:
        return 1.0
    return float((b & e).sum()) / nb


def _erode(m):
    out = m.copy()
    out[1:, :] &= m[:-1, :]
    out[:-1, :] &= m[1:, :]
    out[:, 1:] &= m[:, :-1]
    out[:, :-1] &= m[:, 1:]
    return out


def find(clean):
    """The band as a tooth-coloured region: its mask, bounding box, coverage and a verdict."""
    a = np.asarray(clean.convert("RGB")).astype(np.uint8)
    H, W = a.shape[:2]
    mask, cuts = classify(a)
    comp, area, total = largest_region(mask)
    cov = area / float(H * W)
    purity = (area / float(total)) if total else 0.0
    out = {"coverage": round(cov, 4), "purity": round(purity, 3), "cuts": cuts,
           "frame": [W, H], "area_px": area}
    if area == 0:
        out.update({"ok": False,
                    "reason": ("no tooth-coloured region in this frame: no connected area of low-saturation, "
                               "high-value, white-to-yellow pixels large enough to be teeth")})
        return out
    ys, xs = np.where(comp)
    bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
    out["bbox"] = bbox
    edge = _border_fraction(comp)
    out["border_fraction"] = round(edge, 3)
    if cov < MIN_COVERAGE:
        out.update({"ok": False,
                    "reason": ("the tooth-coloured region covers %.2f percent of the frame, and at that size the "
                               "crowns are a few hundred pixels: too small to place contacts on, so the honest "
                               "answer is that this frame is a smile and not a measurement" % (100.0 * cov))})
        return out
    if cov > MAX_COVERAGE:
        out.update({"ok": False,
                    "reason": ("the tooth-coloured region covers %.1f percent of the frame, which is not teeth: at "
                               "that coverage the classifier has taken skin, a wall or a white background as enamel"
                               % (100.0 * cov))})
        return out
    if edge > MAX_EDGE:
        out.update({"ok": False,
                    "reason": ("the region runs off the edge of the frame: %.0f percent of its boundary is the frame "
                               "border, so it is a wall, a sheet or a background and not a region enclosed by lip and "
                               "skin" % (100.0 * edge))})
        return out
    if purity < MIN_PURITY:
        out.update({"ok": False,
                    "reason": ("the tooth-coloured pixels are fragmented: the largest region is %.0f percent of them, "
                               "so there is no single tooth region to take a band and an axis from" % (100.0 * purity))})
        return out
    out.update({"ok": True, "reason": "tooth-coloured region found", "mask": comp})
    return out


# ---- absolute cuts, measured on a plate and applied unchanged elsewhere -------------------------

def _lab(rgb):
    import cv2
    return cv2.cvtColor(np.asarray(rgb).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(float)


def cuts_from_plate(clean, rows, cols):
    """Enamel's own lightness, chroma and hue inside a plate's known teeth, as absolute numbers."""
    L = _lab(clean)
    band = L[rows[0]:rows[1], cols[0]:cols[1]]
    Lv, av, bv = band[:, :, 0].ravel(), band[:, :, 1].ravel() - 128, band[:, :, 2].ravel() - 128
    chroma = np.sqrt(av ** 2 + bv ** 2)
    hue = (np.degrees(np.arctan2(bv, av)) + 360.0) % 360.0
    return {"L_min": float(np.percentile(Lv, 5)), "chroma_max": float(np.percentile(chroma, 95)),
            "hue_lo": float(np.percentile(hue, 2)), "hue_hi": float(np.percentile(hue, 98)),
            "L_med": float(np.median(Lv)), "chroma_med": float(np.median(chroma))}


def find_absolute(clean, cuts):
    """The tooth-coloured region under absolute cuts, with the same four reported numbers."""
    L = _lab(clean)
    Lv, av, bv = L[:, :, 0], L[:, :, 1] - 128, L[:, :, 2] - 128
    chroma = np.sqrt(av ** 2 + bv ** 2)
    hue = (np.degrees(np.arctan2(bv, av)) + 360.0) % 360.0
    m = ((Lv >= cuts["L_min"]) & (chroma <= cuts["chroma_max"]) &
         (hue >= cuts["hue_lo"]) & (hue <= cuts["hue_hi"]))
    comp, area, total = largest_region(m)
    H, W = m.shape
    out = {"coverage": round(area / float(H * W), 4),
           "purity": round(area / float(total), 3) if total else 0.0, "cuts": cuts}
    if area:
        ys, xs = np.where(comp)
        out["bbox"] = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
        out["border_fraction"] = round(_border_fraction(comp), 3)
        out["mask"] = comp
    return out
