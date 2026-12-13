"""Registration v5.
Fixes the two failure modes found in v4:
  A. per-column run chosen by continuity with the band's median top,
     not by size, so a leak onto lip or chin cannot become the band;
  B. midline chosen by symmetry of the crown-height profile, not by the
     middle of the mask;
  C. crown height from the middle 60% of each tooth's columns.
"""
import os, sys, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import (binary_opening, binary_closing, label,
                           gaussian_filter1d, maximum_filter1d, sobel,
                           median_filter)
import reg4

def band_continuous(m, W):
    """Per column, take the run whose start is closest to the band median."""
    runs = [[] for _ in range(W)]
    tops = []
    for x in range(W):
        col = np.nonzero(m[:, x])[0]
        if col.size < 4: continue
        rs = np.split(col, np.nonzero(np.diff(col) > 4)[0] + 1)
        rs = [r for r in rs if len(r) >= 4]
        if not rs: continue
        runs[x] = rs
        tops.append(min(r[0] for r in rs))
    if not tops: return None
    ref = float(np.median(tops))
    top = np.full(W, np.nan); bot = np.full(W, np.nan)
    for x in range(W):
        if not runs[x]: continue
        r = min(runs[x], key=lambda r: abs(r[0] - ref))
        top[x], bot[x] = r[0], r[-1]
        ref = 0.9*ref + 0.1*float(r[0])
    return top, bot

def analyse(path):
    im = Image.open(path).convert('RGB'); W, H = im.size
    box = reg4.mouth_box_face(im, path) or reg4.mouth_box_colour(im)
    if box is None: return None
    got = reg4.teeth_in_box(im, box)
    if got is None: return None
    m0, t = got
    bx0, by0 = box[0], box[1]
    full = np.zeros((H, W), bool)
    full[by0:by0+m0.shape[0], bx0:bx0+m0.shape[1]] = m0
    b = band_continuous(full, W)
    if b is None: return None
    top, bot = b
    ok = np.isfinite(top) & np.isfinite(bot)
    if ok.sum() < 25: return None
    xo = np.arange(W)[ok]
    topf = gaussian_filter1d(np.interp(np.arange(W), xo, top[ok]), 3)
    botf = gaussian_filter1d(np.interp(np.arange(W), xo, bot[ok]), 3)
    x0, x1 = int(xo.min()), int(xo.max())

    hgt = gaussian_filter1d(botf - topf, 3)
    valid = np.zeros(W, bool); valid[x0:x1+1] = True
    valid &= hgt > 0.15*np.nanmax(hgt[x0:x1+1])

    lum = np.asarray(im.convert('L')).astype(np.float32)
    gx = np.abs(sobel(lum, axis=1))
    prof = np.zeros(W); edge = np.zeros(W)
    for x in range(x0, x1+1):
        a, bb = int(topf[x])+4, int(botf[x])-4
        if bb-a >= 8:
            prof[x] = lum[a:bb, x].mean(); edge[x] = gx[a:bb, x].mean()
    prof = np.where(valid, prof, np.median(prof[valid]))
    edge = np.where(valid, edge, np.median(edge[valid]))
    prof = gaussian_filter1d(prof, 2); edge = gaussian_filter1d(edge, 2)

    score = reg4.zs(-prof) + 0.8*reg4.zs(edge) + 0.9*reg4.zs(-hgt)
    score[~valid] = -9
    span = x1-x0+1
    win = max(7, int(span*0.014))
    peaks = (score == maximum_filter1d(score, win)) & (score > 0.30) & valid
    exp_w = span/6.5
    merged = []
    for x in sorted(np.nonzero(peaks)[0], key=lambda v: -score[v]):
        if all(abs(x-y) > 0.45*exp_w for y in merged): merged.append(int(x))
    vx = np.array(sorted(merged))

    # midline by height-profile symmetry
    mid = None; best = 1e18
    lo, hi = x0+0.18*span, x0+0.82*span
    for c in vx:
        if not (lo <= c <= hi): continue
        d = np.arange(1, int(0.30*span))
        L = hgt[np.clip(c-d, 0, W-1)]; R = hgt[np.clip(c+d, 0, W-1)]
        s = np.nanmean(np.abs(L-R))/max(1e-6, np.nanmean(hgt[x0:x1+1]))
        if s < best: best, mid = s, int(c)
    if mid is None: return None

    return dict(file=os.path.basename(path), W=W, H=H, box=box,
                region=[x0, int(np.nanmin(topf[x0:x1+1])), x1, int(np.nanmax(botf[x0:x1+1]))],
                valleys=[int(v) for v in vx], midline=mid, sym=round(best,3),
                top=topf, bot=botf, hgt=hgt, im=im, mask=full)

def fdi_of(r):
    vx = np.array(r['valleys']); x0, y0, x1, y1 = r['region']; mid = r['midline']
    L = vx[vx < mid]; R = vx[vx > mid]
    if L.size == 0 or R.size == 0: return []
    out = [(11, int(L[-1]), mid), (21, mid, int(R[0]))]
    for i, (a, b) in enumerate(zip(L[::-1][1:], L[::-1][:-1])): out.append((12+i, int(b), int(a)))
    for i, (a, b) in enumerate(zip(R[:-1], R[1:])): out.append((22+i, int(a), int(b)))
    res = []
    for k, a, b in out:
        if b-a < 4: continue
        m0 = a + int(0.2*(b-a)); m1 = b - int(0.2*(b-a))
        if m1 <= m0: m0, m1 = a, b
        ya = np.median(r['top'][m0:m1+1]); yb = np.median(r['bot'][m0:m1+1])
        if not (np.isfinite(ya) and np.isfinite(yb)): continue
        h = float(yb-ya)
        if h < 4: continue
        res.append(dict(fdi=k, x0=a, x1=b, w=round(b-a, 1), h=round(h, 1),
                        ratio=round((b-a)/h, 3)))
    return sorted(res, key=lambda d: d['fdi'])

def overlay(r, out):
    im = r['im'].copy(); d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = r['region']
    for x in range(x0, x1+1):
        d.point((x, int(r['top'][x])), fill=(0, 220, 255))
        d.point((x, int(r['bot'][x])), fill=(255, 210, 0))
    for v in r['valleys']:
        d.line([(v, r['top'][v]), (v, r['bot'][v])], fill=(0, 255, 90), width=2)
    d.line([(r['midline'], y0-8), (r['midline'], y1+8)], fill=(255, 0, 120), width=2)
    for t in fdi_of(r):
        cx = (t['x0']+t['x1'])//2; cy = int((r['top'][cx]+r['bot'][cx])/2)
        d.text((cx-8, cy-7), str(t['fdi']), fill=(255, 0, 120))
    im.save(out)

if __name__ == '__main__':
    rows = []
    for f in sys.argv[1:]:
        r = analyse(f)
        if r is None:
            print(f'{os.path.basename(f):24s} FAIL'); continue
        ts = fdi_of(r)
        ok = sum(1 for t in ts if 0.60 <= t['ratio'] <= 0.95)
        print(f"{r['file']:24s} c={len(r['valleys']):2d} teeth={len(ts):2d} sym={r['sym']:.2f} plausible={ok}/{len(ts)} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in ts))
        overlay(r, '/tmp/o5_'+os.path.basename(f).replace('.jpg','.png'))
        rows.append(dict(file=r['file'], midline=r['midline'], teeth=ts))
    json.dump(rows, open('/tmp/reg5.json', 'w'), indent=1)
    print('ran', len(rows), 'of', len(sys.argv)-1)
