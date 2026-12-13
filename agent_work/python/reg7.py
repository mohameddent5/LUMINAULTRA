"""Pick the band that actually sits on teeth, by image evidence."""
import os, sys, warnings
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image
from scipy.ndimage import binary_opening, binary_closing
import reg4, reg5, fit_arch, final_fit

def cols(im):
    a = np.asarray(im).astype(np.float32)
    R,G,B = a[:,:,0],a[:,:,1],a[:,:,2]
    mx,mn = a.max(2),a.min(2); sat=(mx-mn)/(mx+1e-6); lum=a.mean(2)
    tooth = (lum>150)&(sat<0.35)&((R-B)<50)
    red   = (R>70)&((R-G)>20)&((R-B)>10)
    dark  = lum < 95
    return tooth, red, dark, lum

def evidence(im, top, bot, x0, x1):
    tooth, red, dark, lum = cols(im)
    H, W = lum.shape
    tin=[]; up=[]; dn=[]
    for x in range(x0, x1+1):
        t, b = top[x], bot[x]
        if not (np.isfinite(t) and np.isfinite(b) and b > t+4): continue
        t, b = int(t), int(b)
        tin.append(tooth[t+2:b-1, x].mean())
        a0, a1 = max(0,t-14), max(1,t-3)
        up.append(max(red[a0:a1, x].mean(), tooth[a0:a1, x].mean()*0.6))
        b0, b1 = min(H-1,b+3), min(H,b+16)
        if b1 > b0: dn.append(dark[b0:b1, x].mean())
    if not tin: return -9
    hbar = float(np.nanmean(bot[x0:x1+1] - top[x0:x1+1]))
    wspan = float(x1 - x0 + 1)
    ar = hbar / max(1.0, wspan)
    ar_pen = abs(np.log(max(ar, 1e-3) / 0.24))
    return float(np.mean(tin) - 0.5*(1-np.mean(up)) - 0.5*(1-(np.mean(dn) if dn else 0))
                 - 1.2*min(ar_pen, 3.0))

def candidates(path):
    im = Image.open(path).convert('RGB'); W, H = im.size
    b_face = reg4.mouth_box_face(im, path)
    b_col  = reg4.mouth_box_colour(im)
    boxes = []
    if b_face:
        x0,y0,x1,y1 = b_face
        boxes.append(b_face)
        for k in (0.25, 0.45):
            dx,dy = int(k*(x1-x0)), int(k*(y1-y0))
            boxes.append((max(0,x0-dx),max(0,y0-dy),min(W,x1+dx),min(H,y1+dy)))
    if b_col: boxes.append(b_col)
    out = []
    a = np.asarray(im).astype(np.float32)
    lum = a.mean(2); mx,mn = a.max(2),a.min(2); sat=(mx-mn)/(mx+1e-6)
    for box in boxes:
        for thr in (150, 165, 180, 195):
            x0,y0,x1,y1 = box
            m = (lum[y0:y1,x0:x1]>thr)&(sat[y0:y1,x0:x1]<0.45)
            m = binary_closing(binary_opening(m,np.ones((3,3))),np.ones((7,7)))
            full = np.zeros((H,W),bool); full[y0:y0+m.shape[0], x0:x0+m.shape[1]] = m
            top_a = np.full(W, np.nan); bot_a = np.full(W, np.nan)
            for xx in range(W):
                colv = np.nonzero(full[:, xx])[0]
                if colv.size < 4: continue
                rr = np.split(colv, np.nonzero(np.diff(colv) > 4)[0] + 1)
                rr = [r for r in rr if len(r) >= 4]
                if not rr: continue
                r0 = min(rr, key=lambda r: r[0])
                top_a[xx], bot_a[xx] = r0[0], r0[-1]
            vv = np.isfinite(top_a) & np.isfinite(bot_a)
            if vv.sum() >= 60:
                med = float(np.median((bot_a - top_a)[vv]))
                bot_a = np.where(vv, np.minimum(bot_a, top_a + 1.5*med), bot_a)
            bb = (top_a, bot_a) if np.isfinite(top_a).sum() >= 60 else None
            if bb is None: continue
            top, bot = bb
            ok = np.isfinite(top)&np.isfinite(bot)
            if ok.sum() < 60: continue
            xo = np.arange(W)[ok]
            if np.diff(xo).size and np.diff(xo).max() > 0.25*(xo[-1]-xo[0]): continue
            xa, xb = int(xo.min()), int(xo.max())
            topf = np.convolve(np.interp(np.arange(W),xo,top[ok]),np.ones(5)/5,'same')
            botf = np.convolve(np.interp(np.arange(W),xo,bot[ok]),np.ones(5)/5,'same')
            r = dict(file=os.path.basename(path), W=W,H=H, box=box,
                     region=[xa,int(np.nanmin(topf[xa:xb+1])),xb,int(np.nanmax(botf[xa:xb+1]))],
                     valleys=[], midline=int((xa+xb)//2),
                     top=topf,bot=botf,hgt=botf-topf, im=im, mask=full)
            fr = fit_arch.fit(r)
            if fr is None or len(fr['teeth']) < 6: continue
            out.append((evidence(im, topf, botf, xa, xb), r, fr, thr))
    return out

def run(path):
    cs = candidates(path)
    if not cs: return None
    cs.sort(key=lambda c: -c[0])
    ev, r, fr, thr = cs[0]
    return dict(r=r, fr=fr, ev=ev, thr=thr, how='evidence')

if __name__ == '__main__':
    acc = 0; tot = 0
    for f in [l.strip() for l in open('/downloads/photos.txt') if l.strip()]:
        p = '/downloads/' + f
        got = run(p); tot += 1
        if got is None:
            print(f'{f:24s} no candidate'); continue
        good, why = final_fit.gate(got)
        acc += good
        print(f"{f:24s} ev={got['ev']:+.2f} thr={got['thr']} {('PASS' if good else 'fail:'+why):12s} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in got['fr']['teeth']))
    print(f'\nSCORE {acc} / {tot}')
