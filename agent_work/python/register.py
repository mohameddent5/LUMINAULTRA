"""Registration from a photo alone: no face landmarks, no iris scale.

Returns the gingival margin polyline, the incisal edge polyline, the
interproximal valleys, the midline, and px/mm taken from the central
incisor width (8.5 mm, the stated anchor).
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import (binary_opening, binary_closing, label,
                           gaussian_filter1d, minimum_filter1d, maximum_filter1d)

ANCHOR_MM = 8.5   # stated anchor for the central incisor width, not a measurement

def tooth_mask(im):
    # measured on a real smile: teeth L~205 sat~0.13, gum L~146 sat~0.28,
    # lip L~162 sat~0.24, skin L~98. Brightness and low saturation together
    # separate teeth from all three.
    L = np.asarray(im.convert('LAB')).astype(np.float32)[:, :, 0]
    rgb = np.asarray(im).astype(np.float32) / 255.0
    mx, mn = rgb.max(2), rgb.min(2)
    sat = (mx - mn) / (mx + 1e-6)
    return (L > 175) & (sat < 0.22)

def register(path, debug=None):
    im = Image.open(path).convert('RGB')
    W, H = im.size
    m = binary_closing(binary_opening(tooth_mask(im), np.ones((5, 5))), np.ones((9, 9)))
    lab, n = label(m)
    if n == 0:
        raise SystemExit('no tooth region found')
    best, area = None, 0
    for i in range(1, n + 1):
        a = int((lab == i).sum())
        if a < area:
            continue
        ys, _ = np.nonzero(lab == i)
        if ys.mean() < H * 0.15:
            continue
        best, area = i, a
    if best is None:
        raise SystemExit('no plausible tooth region')
    m = lab == best
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())

    top = np.full(W, np.nan); bot = np.full(W, np.nan)
    for x in range(x0, x1 + 1):
        col = np.nonzero(m[:, x])[0]
        if col.size < 6:
            continue
        runs = np.split(col, np.nonzero(np.diff(col) > 3)[0] + 1)
        r = max(runs, key=len)
        if len(r) < 6:
            continue
        top[x], bot[x] = r[0], r[-1]
    ok = ~np.isnan(top)
    if ok.sum() < 20:
        raise SystemExit('too few tooth columns')
    xo = np.arange(W)[ok]
    top = gaussian_filter1d(np.interp(np.arange(W), xo, top[ok]), 5)
    bot = gaussian_filter1d(np.interp(np.arange(W), xo, bot[ok]), 5)

    lum = np.asarray(im.convert('L')).astype(np.float32)
    prof = np.zeros(W)
    for x in range(x0, x1 + 1):
        a, b = int(top[x]) + 4, int(bot[x]) - 4
        if b - a >= 8:
            prof[x] = lum[a:b, x].mean()
    valid = np.zeros(W, bool); valid[x0:x1 + 1] = True
    valid &= prof > 0
    if valid.sum() < 20:
        raise SystemExit('profile empty')
    p = np.where(valid, prof, np.nanmedian(prof[valid]))
    p = gaussian_filter1d(p, 3)
    valley = (p == minimum_filter1d(p, 15)) & (p < 0.88 * maximum_filter1d(p, 71)) & valid
    merged = []
    for x in np.nonzero(valley)[0]:
        if merged and x - merged[-1] <= 8:
            continue
        merged.append(int(x))
    vx = np.array(merged)
    if vx.size < 3:
        raise SystemExit('not enough interproximal valleys')

    cx = (x0 + x1) / 2.0
    mid = int(vx[np.argmin(np.abs(vx - cx))])
    left, right = vx[vx < mid], vx[vx > mid]
    if left.size == 0 or right.size == 0:
        raise SystemExit('no valley on one side of the midline')
    cw_px = float((mid - left[-1]) + (right[0] - mid))
    px_per_mm = cw_px / ANCHOR_MM

    band = slice(max(0, mid - 10), mid + 11)
    y_inc = float(np.median(bot[band])); y_gum = float(np.median(top[band]))
    out = dict(pxPerMm=round(px_per_mm, 2), midline=mid, centralWidthPx=round(cw_px, 1),
               centralWidthMm=ANCHOR_MM, crownMm=round((y_inc - y_gum) / px_per_mm, 2),
               incisalY=round(y_inc, 1), gumY=round(y_gum, 1),
               valleys=[int(v) for v in vx], region=[x0, y0, x1, y1])

    if debug:
        d = im.copy(); px = d.load()
        for x in range(x0, x1 + 1):
            px[int(x), int(round(top[x]))] = (0, 220, 255)
            px[int(x), int(round(bot[x]))] = (255, 210, 0)
        for v in vx:
            for y in range(int(top[v]), int(bot[v])):
                px[int(v), y] = (0, 255, 90)
        for y in range(int(y_gum) - 25, int(y_inc) + 25):
            px[mid, y] = (255, 0, 120)
        d.save(debug)
    return out

if __name__ == '__main__':
    r = register(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    for k, v in r.items():
        print(f'{k}: {v}')
