"""Band grown outward from a seed run, not thresholded globally.

A global brightness threshold picks up bib, wall and skin. Instead: take one
permissive tooth-coloured mask, seed the run at the centre of the mouth box,
then walk outward column by column keeping only the run that overlaps the run
in the previous column. Anything not vertically connected to the seed cannot
become the band, whatever its brightness.
"""
import os, sys, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image
from scipy.ndimage import binary_opening, binary_closing
import reg4, reg5

def runs_of(col, gap=4, minlen=3):
    if col.size == 0: return []
    return [r for r in np.split(col, np.nonzero(np.diff(col) > gap)[0]+1) if len(r) >= minlen]

def grow_band(im, box, thr=170, satmax=0.45):
    x0, y0, x1, y1 = box
    a = np.asarray(im).astype(np.float32)
    lum = a.mean(2)
    mx, mn = a.max(2), a.min(2); sat = (mx-mn)/(mx+1e-6)
    m = (lum > thr) & (sat < satmax) & ((a[:,:,2] - a[:,:,0]) < 25)
    m = binary_closing(binary_opening(m, np.ones((3,3))), np.ones((5,5)))
    H, W = m.shape

    cx = (x0 + x1)//2
    cy = (y0 + y1)//2
    best = None
    for dx in range(0, 40, 4):
        for xx in (cx+dx, cx-dx):
            if not (0 <= xx < W): continue
            rs = runs_of(np.nonzero(m[:, xx])[0])
            if not rs: continue
            r = min(rs, key=lambda r: abs(0.5*(r[0]+r[-1]) - cy))
            if best is None or abs(0.5*(r[0]+r[-1]) - cy) < best[0]:
                best = (abs(0.5*(r[0]+r[-1]) - cy), xx, r)
        if best is not None and best[0] < 0.15*(y1-y0): break
    if best is None: return None
    _, sx, sr = best

    top = np.full(W, np.nan); bot = np.full(W, np.nan)
    top[sx], bot[sx] = sr[0], sr[-1]

    for step in (1, -1):
        pt, pb = int(sr[0]), int(sr[-1])
        x = sx + step
        miss = 0
        while 0 <= x < W and miss < 6:
            rs = runs_of(np.nonzero(m[:, x])[0])
            pick = None; bestov = 0
            for r in rs:
                ov = min(pb, r[-1]) - max(pt, r[0])
                if ov > bestov: bestov, pick = ov, r
            if pick is None or bestov < 0.35*max(1, pb-pt):
                miss += 1; x += step; continue
            miss = 0
            pt, pb = int(pick[0]), int(pick[-1])
            top[x], bot[x] = pt, pb
            x += step
    ok = np.isfinite(top) & np.isfinite(bot)
    if ok.sum() < 60: return None
    return top, bot, m

def analyse(path, thr=170, satmax=0.45):
    im = Image.open(path).convert('RGB'); W, H = im.size
    box = reg4.mouth_box_face(im, path) or reg4.mouth_box_colour(im)
    if box is None: return None
    got = grow_band(im, box, thr, satmax)
    if got is None: return None
    top, bot, m = got
    ok = np.isfinite(top) & np.isfinite(bot)
    xo = np.arange(W)[ok]
    # fill interior gaps only, and require one contiguous span
    x0, x1 = int(xo.min()), int(xo.max())
    gaps = np.diff(xo)
    if gaps.size and gaps.max() > 0.25*(x1-x0): return None
    topf = np.convolve(np.interp(np.arange(W), xo, top[ok]), np.ones(5)/5, 'same')
    botf = np.convolve(np.interp(np.arange(W), xo, bot[ok]), np.ones(5)/5, 'same')
    hgt = botf - topf
    return dict(file=os.path.basename(path), W=W, H=H, box=box,
                region=[x0, int(np.nanmin(topf[x0:x1+1])), x1, int(np.nanmax(botf[x0:x1+1]))],
                valleys=[], midline=int((x0+x1)//2),
                top=topf, bot=botf, hgt=hgt, im=im, mask=m)

if __name__ == '__main__':
    import fit_arch, final_fit
    acc = 0
    for f in sys.argv[1:]:
        r = analyse(f)
        if r is None:
            print(f'{os.path.basename(f):24s} no band'); continue
        fr = fit_arch.fit(r)
        if fr is None:
            print(f'{os.path.basename(f):24s} no fit'); continue
        got = dict(r=r, fr=fr)
        good, why = final_fit.gate(got)
        acc += good
        print(f"{os.path.basename(f):24s} {('ACCEPT' if good else 'REFUSE:'+why):13s} span={r['region'][2]-r['region'][0]:4d} s={fr['s']:6.1f} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in fr['teeth']))
    print('accepted', acc, 'of', len(sys.argv)-1)
