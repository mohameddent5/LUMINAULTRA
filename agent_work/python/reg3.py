"""Registration v3. Mouth region from lips, teeth from colour inside it,
contacts from three fused signals, FDI from the midline outward."""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import (binary_opening, binary_closing, binary_fill_holes,
                           label, gaussian_filter1d, maximum_filter1d, sobel)

def rgb(im): return np.asarray(im).astype(np.float32)

def masks(im):
    a = rgb(im)
    R, G, B = a[:,:,0], a[:,:,1], a[:,:,2]
    mx, mn = a.max(2), a.min(2)
    sat = (mx - mn) / (mx + 1e-6)
    lum = a.mean(2)
    teeth = (lum > 140) & (sat < 0.26) & ((R - B) < 45)
    lips  = (R > 70) & ((R - G) > 22) & ((R - B) > 12) & (sat > 0.20)
    return teeth, lips, lum, sat

def mouth_box(im):
    teeth, lips, lum, sat = masks(im)
    H, W = teeth.shape
    lb, n = label(binary_closing(binary_opening(lips, np.ones((5,5))), np.ones((15,15))))
    best, area = None, 0
    for i in range(1, n+1):
        sel = lb == i
        s = int(sel.sum())
        if s < area: continue
        ys, xs = np.nonzero(sel)
        if ys.mean() < H*0.25: continue
        best, area = (xs.min(), ys.min(), xs.max(), ys.max()), s
    if best is None:
        return None
    x0, y0, x1, y1 = best
    # teeth must sit inside the lip box; widen vertically for the chin
    return int(x0), int(y0), int(x1), int(y1)

def tooth_region(im):
    teeth, lips, lum, sat = masks(im)
    H, W = teeth.shape
    box = mouth_box(im)
    if box is None:
        ys, xs = np.nonzero(teeth)
        if xs.size == 0: return None, None
        box = (xs.min(), ys.min(), xs.max(), ys.max())
    bx0, by0, bx1, by1 = box
    pad = int(0.10*(bx1-bx0))
    win = np.zeros_like(teeth)
    win[max(0,by0-pad//2):min(H,by1+pad), max(0,bx0-pad):min(W,bx1+pad)] = True
    m = binary_closing(binary_opening(teeth & win, np.ones((3,3))), np.ones((7,7)))
    lab, n = label(m)
    if n == 0: return None, box
    # the mouth aperture is the widest bright component
    best, score = None, 0
    for i in range(1, n+1):
        sel = lab == i
        s = int(sel.sum())
        ys, xs = np.nonzero(sel)
        wdt = xs.max()-xs.min()+1
        if s < 40: continue
        sc = s * (wdt / W)
        if sc > score: best, score = sel, sc
    return best, box

def zs(v):
    v = np.asarray(v, float); s = v.std()
    return (v - v.mean())/(s if s > 1e-6 else 1.0)

def analyse(path):
    im = Image.open(path).convert('RGB'); W, H = im.size
    m, box = tooth_region(im)
    if m is None: return None
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    top = np.full(W, np.nan); bot = np.full(W, np.nan)
    for x in range(x0, x1+1):
        col = np.nonzero(m[:, x])[0]
        if col.size < 5: continue
        runs = np.split(col, np.nonzero(np.diff(col) > 4)[0]+1)
        r = max(runs, key=len)
        if len(r) < 5: continue
        top[x], bot[x] = r[0], r[-1]
    ok = np.isfinite(top) & np.isfinite(bot)
    if ok.sum() < 25: return None
    xo = np.arange(W)[ok]
    topf = gaussian_filter1d(np.interp(np.arange(W), xo, top[ok]), 3)
    botf = gaussian_filter1d(np.interp(np.arange(W), xo, bot[ok]), 3)
    hgt = botf - topf

    lum = rgb(im).mean(2)
    gx = np.abs(sobel(lum, axis=1))
    prof = np.zeros(W); edge = np.zeros(W)
    for x in range(x0, x1+1):
        a, b = int(topf[x])+4, int(botf[x])-4
        if b-a >= 8:
            prof[x] = lum[a:b, x].mean(); edge[x] = gx[a:b, x].mean()
    valid = np.zeros(W, bool); valid[x0:x1+1] = True; valid &= prof > 0
    if valid.sum() < 25: return None
    prof = np.where(valid, prof, np.median(prof[valid]))
    edge = np.where(valid, edge, np.median(edge[valid]))
    prof = gaussian_filter1d(prof, 2); edge = gaussian_filter1d(edge, 2)
    hgt = gaussian_filter1d(hgt, 2)

    score = 0.9*zs(-prof) + 0.8*zs(edge) + 0.9*zs(-hgt)
    score[~valid] = -9
    span = x1-x0+1
    win = max(7, int(span*0.015))
    peaks = (score == maximum_filter1d(score, win)) & (score > 0.30) & valid
    exp_w = span/6.5
    merged = []
    for x in sorted(np.nonzero(peaks)[0], key=lambda v: -score[v]):
        if all(abs(x-y) > 0.45*exp_w for y in merged):
            merged.append(int(x))
    vx = np.array(sorted(merged))
    return dict(file=os.path.basename(path), W=W, H=H, box=box, region=[x0,y0,x1,y1],
                valleys=[int(v) for v in vx], top=topf, bot=botf, score=score,
                im=im, mask=m)

def overlay(r, out):
    im = r['im'].copy(); d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = r['region']
    for x in range(x0, x1+1):
        d.point((x, int(r['top'][x])), fill=(0,220,255))
        d.point((x, int(r['bot'][x])), fill=(255,210,0))
    for v in r['valleys']:
        d.line([(v, r['top'][v]), (v, r['bot'][v])], fill=(0,255,90), width=2)
    d.rectangle(r['box'], outline=(255,0,255), width=2)
    im.save(out)

if __name__ == '__main__':
    for f in sys.argv[1:]:
        r = analyse(f)
        if r is None:
            print(f'{os.path.basename(f):24s} FAIL'); continue
        print(f"{r['file']:24s} box={r['box']} contacts={len(r['valleys'])} span={r['region'][2]-r['region'][0]}")
        overlay(r, '/tmp/o3_'+os.path.basename(f).replace('.jpg','.png'))
