"""Enclosure: is enamel the bright region that a dark line bounds above and below?

Hypothesis (Main, 5:40): enamel is bright low-chroma pixels BOUNDED by dark -- the gingival shadow above,
the incisal/embrasure shadow below and at the sides -- so the two dark edges of the band ARE the free
gingival margin and the incisal edge, and the band is the tooth face. If that holds, the mask needs no
mouth region and no colour model: it is a ridge/valley test on luminance along vertical scans, connected
across the row.

Every threshold here is a percentile of the frame's own band photometry, never an absolute value.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d, binary_dilation, label

LUM = np.array([0.299, 0.587, 0.114])


def _profile(a, x, top, bot):
    col = a[top:bot + 1, x]
    lum = col @ LUM
    mx, mn = col.max(axis=1), col.min(axis=1)
    chroma = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6) * 100.0, 0.0)
    return lum, chroma


def enamel_enclosed(im, top, bot, bright_pct=60, chroma_pct=55, gap=28, drop=0.85, width_px=80):
    a = np.asarray(im.convert("RGB")).astype(float)
    h, w = a.shape[:2]
    bot = min(bot, h - 1)
    band = a[top:bot + 1]
    lum_all = band @ LUM
    mx, mn = band.max(axis=2), band.min(axis=2)
    chroma_all = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6) * 100.0, 0.0)
    t_lum = np.percentile(lum_all, bright_pct)
    t_chr = np.percentile(chroma_all, chroma_pct)
    mask = np.zeros(band.shape[:2], bool)
    tops, bots = [], []
    for x in range(w):
        lum = gaussian_filter1d(lum_all[:, x], 1.5)
        chr_ = gaussian_filter1d(chroma_all[:, x], 1.5)
        cand = (lum >= t_lum) & (chr_ <= t_chr)
        if not cand.any():
            continue
        # bright runs
        d = np.diff(np.concatenate(([0], cand.view(np.int8), [0])))
        starts, ends = np.where(d == 1)[0], np.where(d == -1)[0] - 1
        ok_rows = []
        for s, e in zip(starts, ends):
            if e - s < 3:
                continue
            m = lum[s:e + 1].mean()
            above = lum[max(0, s - gap):s]
            below = lum[e + 1:e + 1 + gap]
            if above.size < 2 or below.size < 2:
                continue
            # a dark line above and a dark line below, each a real shadow not noise
            if above.min() <= drop * m and below.min() <= drop * m:
                ok_rows.append((s, e))
        for s, e in ok_rows:
            mask[s:e + 1, x] = True
            tops.append(s); bots.append(e)
    if not tops:
        return {"mask": mask, "band": None, "coverage": 0.0, "t_lum": float(t_lum), "t_chr": float(t_chr)}
    # connect across the row: bridge small gaps horizontally, then keep components wide enough to be a face
    m2 = binary_dilation(mask, np.ones((3, 15), bool))
    lab, n = label(m2)
    keep = np.zeros_like(mask)
    for i in range(1, n + 1):
        sel = lab == i
        cols = np.where(sel.any(axis=0))[0]
        if cols.size and cols.ptp() >= width_px:
            keep |= (sel & mask)
    if not keep.any():
        return {"mask": keep, "band": None, "coverage": 0.0, "t_lum": float(t_lum), "t_chr": float(t_chr)}
    rows = np.where(keep.any(axis=1))[0]
    return {"mask": keep, "band": [int(rows.min()) + top, int(rows.max()) + top],
            "coverage": float(keep.mean()), "t_lum": float(t_lum), "t_chr": float(t_chr),
            "cols": float(keep.any(axis=0).mean())}
