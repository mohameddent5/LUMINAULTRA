"""Contacts as thickness minima of the crown row, with no enamel mask at all.

The two-sided enamel test is blocked on a mask. This asks a different question of the same geometry: the crown
row is a tooth-coloured region found by the route that holds the plate at 3 of 3, and at a true contact the
region's vertical thickness drops because the embrasure cuts into it. So the signal is a 1-D thickness profile
of the region, and its minima are candidate contacts. Nothing here decides which pixels are enamel; the region
is already the claim, and this reads its shape.

Every cut is a percentile of the frame's own band photometry, as everywhere else.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
try:
    import cv2
except Exception:
    cv2 = None

LUM = np.array([0.299, 0.587, 0.114])


def region(im, top, bot, l_pct=50, c_pct=60, close=(9, 25), min_aspect=1.3):
    a = np.asarray(im.convert("RGB")).astype(np.uint8)
    band = a[top:bot + 1]
    lab = cv2.cvtColor(band, cv2.COLOR_RGB2LAB).astype(float)
    L, A, B = lab[:, :, 0], lab[:, :, 1] - 128, lab[:, :, 2] - 128
    chroma = np.sqrt(A ** 2 + B ** 2)
    m = ((L >= np.percentile(L, l_pct)) & (chroma <= np.percentile(chroma, c_pct))).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones(close, np.uint8))
    n, lab_, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    H, W = m.shape
    best = None
    for i in range(1, n):
        area = int(stats[i, cv2.CC_STAT_AREA])
        bx, by, bw, bh = (int(stats[i, cv2.CC_STAT_LEFT]), int(stats[i, cv2.CC_STAT_TOP]),
                          int(stats[i, cv2.CC_STAT_WIDTH]), int(stats[i, cv2.CC_STAT_HEIGHT]))
        if area < 0.002 * H * W or bw / float(max(1, bh)) < min_aspect:
            continue
        if best is None or area > best[0]:
            best = (area, (lab_ == i))
    if best is None:
        return None
    return best[1]


def thickness(reg, top, bot, smooth=9):
    """Per-column vertical thickness of the region, smoothed. A contact is a minimum of this profile."""
    if reg is None:
        return None
    t = reg.sum(axis=0).astype(float)
    if smooth:
        t = cv2.GaussianBlur(t.reshape(1, -1), (0, 0), smooth).ravel()
    return t


def contacts_from_thickness(t, frac=0.55, min_spacing=40):
    """Minima of the thickness profile that are at most `frac` of the local ridge height."""
    if t is None or t.max() <= 0:
        return []
    out = []
    for x in range(1, len(t) - 1):
        if t[x] <= t[x - 1] and t[x] < t[x + 1]:
            lo, hi = max(0, x - min_spacing), min(len(t), x + min_spacing)
            if t[lo:hi].max() <= 0:
                continue
            if t[x] <= frac * t[lo:hi].max():
                out.append((x, float(t[x])))
    out.sort(key=lambda p: p[1])
    keep = []
    for x, v in out:
        if all(abs(x - k) >= min_spacing for k, _ in keep):
            keep.append((x, v))
    return sorted(k for k, _ in keep)
