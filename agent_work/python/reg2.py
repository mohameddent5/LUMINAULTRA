"""Registration v2: three independent contact signals fused, then FDI by
position from the midline. No human labels, no iris, no landmark model."""
import sys, json, glob, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import (binary_opening, binary_closing, label,
                           gaussian_filter1d, minimum_filter1d, maximum_filter1d,
                           sobel)

def tooth_mask(im, relax=0.0):
    L = np.asarray(im.convert('LAB')).astype(np.float32)[:, :, 0]
    rgb = np.asarray(im).astype(np.float32) / 255.0
    mx, mn = rgb.max(2), rgb.min(2)
    sat = (mx - mn) / (mx + 1e-6)
    return (L > 175 - 25*relax) & (sat < 0.22 + 0.06*relax)

def pick_region(m, H, W):
    lab, n = label(m)
    if n == 0: return None
    best, area = None, 0
    for i in range(1, n+1):
        sel = lab == i
        a = int(sel.sum())
        if a < area: continue
        ys, _ = np.nonzero(sel)
        if ys.mean() < H*0.15: continue
        best, area = i, a
    return None if best is None else (lab == best)

def band(m, W):
    top = np.full(W, np.nan); bot = np.full(W, np.nan)
    for x in range(W):
        col = np.nonzero(m[:, x])[0]
        if col.size < 6: continue
        runs = np.split(col, np.nonzero(np.diff(col) > 3)[0] + 1)
        r = max(runs, key=len)
        if len(r) < 6: continue
        top[x], bot[x] = r[0], r[-1]
    return top, bot

def zs(v):
    v = np.asarray(v, float)
    s = v.std()
    return (v - v.mean()) / (s if s > 1e-6 else 1.0)

def analyse(path):
    im = Image.open(path).convert('RGB'); W, H = im.size
    best = None
    for relax in (0.0, 0.35, 0.7, 1.0):
        m0 = binary_closing(binary_opening(tooth_mask(im, relax), np.ones((5,5))), np.ones((9,9)))
        m = pick_region(m0, H, W)
        if m is None: continue
        if best is None or m.sum() > best[0].sum(): best = (m, relax)
        if m.sum() > 0.02*W*H: break
    if best is None: return None
    m, relax = best
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    top, bot = band(m, W)
    ok = np.isfinite(top) & np.isfinite(bot)
    if ok.sum() < 20: return None
    xo = np.arange(W)[ok]
    topf = gaussian_filter1d(np.interp(np.arange(W), xo, top[ok]), 4)
    botf = gaussian_filter1d(np.interp(np.arange(W), xo, bot[ok]), 4)
    hgt  = np.where(ok, botf - topf, 0.0)

    lum = np.asarray(im.convert('L')).astype(np.float32)
    gx = np.abs(sobel(lum, axis=1))
    prof = np.zeros(W); edge = np.zeros(W)
    for x in range(x0, x1+1):
        a, b = int(topf[x])+5, int(botf[x])-5
        if b - a >= 8:
            prof[x] = lum[a:b, x].mean()
            edge[x] = gx[a:b, x].mean()
    valid = np.zeros(W, bool); valid[x0:x1+1] = True
    valid &= prof > 0
    if valid.sum() < 20: return None
    pm = np.nanmedian(prof[valid]); em = np.nanmedian(edge[valid])
    prof = np.where(valid, prof, pm); edge = np.where(valid, edge, em)
    prof = gaussian_filter1d(prof, 2.5); edge = gaussian_filter1d(edge, 2.5); hgt = gaussian_filter1d(hgt, 2.5)

    # contact score: darker column + more vertical edge + shorter tooth column
    score = zs(-prof) + 0.9*zs(edge) + 0.6*zs(-hgt)
    score[~valid] = -9
    xspan = x1 - x0 + 1
    win = max(9, int(xspan*0.018))
    peaks = (score == maximum_filter1d(score, win)) & (score > 0.25) & valid
    cand = list(np.nonzero(peaks)[0])

    # enforce a minimum separation that adapts to the expected tooth width
    exp_w = xspan / 5.5
    merged = []
    for x in sorted(cand, key=lambda v: -score[v]):
        if all(abs(x - y) > 0.42*exp_w for y in merged):
            merged.append(int(x))
    vx = np.array(sorted(merged))
    if vx.size < 3: return None

    cx = (x0 + x1)/2.0
    mid = int(vx[np.argmin(np.abs(vx - cx))])
    left, right = vx[vx < mid], vx[vx > mid]
    if left.size == 0 or right.size == 0: return None
    cw_px = float((mid - left[-1]) + (right[0] - mid))

    fdi = {11: (int(left[-1]), mid), 21: (mid, int(right[0]))}
    for i, (a, b) in enumerate(zip(left[::-1][1:], left[::-1][:-1])):
        fdi[12 + i] = (int(b), int(a))
    for i, (a, b) in enumerate(zip(right[:-1], right[1:])):
        fdi[22 + i] = (int(a), int(b))

    teeth = []
    for k in sorted(fdi):
        a, b = fdi[k]
        if b - a < 3: continue
        ya_v = np.median(topf[a:b+1]); yb_v = np.median(botf[a:b+1])
        if not (np.isfinite(ya_v) and np.isfinite(yb_v)): continue
        ya = int(round(ya_v)); yb = int(round(yb_v))
        teeth.append(dict(fdi=k, x0=a, x1=b, w=round(b-a, 1), h=round(yb-ya, 1),
                          ratio=round((b-a)/max(1,(yb-ya)), 2)))
    return dict(file=os.path.basename(path), W=W, H=H, relax=relax,
                midline=mid, centralWidthPx=round(cw_px,1), valleys=[int(v) for v in vx],
                n_contacts=len(vx), teeth=teeth,
                region=[x0,y0,x1,y1], top=topf, bot=botf, im=im)

def overlay(r, path):
    im = r['im'].copy(); d = ImageDraw.Draw(im); W = r['W']
    for x in range(r['region'][0], r['region'][2]+1):
        d.point((x, int(r['top'][x])), fill=(0,220,255))
        d.point((x, int(r['bot'][x])), fill=(255,210,0))
    for v in r['valleys']:
        d.line([(v, r['top'][v]), (v, r['bot'][v])], fill=(0,255,90), width=2)
    d.line([(r['midline'], r['region'][1]-10), (r['midline'], r['region'][3]+10)], fill=(255,0,120), width=2)
    for t in r['teeth']:
        cxm = (t['x0']+t['x1'])//2; cym = int((r['top'][cxm]+r['bot'][cxm])/2)
        d.text((cxm-8, cym-5), str(t['fdi']), fill=(255,0,120))
    im.save(path)

if __name__ == '__main__':
    files = sys.argv[1:]
    rows = []
    for f in files:
        try:
            r = analyse(f)
        except Exception as e:
            print(f'{os.path.basename(f):24s} ERROR {e}'); continue
        if r is None:
            print(f'{os.path.basename(f):24s} FAIL no contacts'); continue
        print(f"{r['file']:24s} contacts={r['n_contacts']:2d} mid={r['midline']:5d} cw={r['centralWidthPx']:6.1f}px teeth={len(r['teeth'])} relax={r['relax']}")
        rows.append(r)
        overlay(r, '/tmp/ov_'+os.path.basename(f).replace('.jpg','.png'))
    print('ok', len(rows), 'of', len(files))
