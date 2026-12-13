"""Search the segmentation, keep the arch that explains the picture."""
import os, sys, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image
from scipy.ndimage import binary_opening, binary_closing, label
import reg4, reg5, fit_arch

def band_for(im, box, thr):
    x0,y0,x1,y1 = box
    a = np.asarray(im).astype(np.float32)
    lum = a.mean(2)
    mx,mn = a.max(2),a.min(2); sat = (mx-mn)/(mx+1e-6)
    m = (lum[y0:y1, x0:x1] > thr) & (sat[y0:y1, x0:x1] < 0.42)
    m = binary_closing(binary_opening(m, np.ones((3,3))), np.ones((7,7)))
    H,W = lum.shape
    full = np.zeros((H,W),bool); full[y0:y0+m.shape[0], x0:x0+m.shape[1]] = m
    lab,n = label(full)
    if n == 0: return None
    keep = np.zeros_like(full); any_ = False
    for i in range(1,n+1):
        sel = lab==i; s=int(sel.sum())
        if s < 60: continue
        ys,xs = np.nonzero(sel)
        w = xs.max()-xs.min()+1; h = ys.max()-ys.min()+1
        if w/h < 1.3: continue
        if not (y0 <= ys.mean() <= y1): continue
        keep |= sel; any_ = True
    return keep if any_ else None

def analyse(path):
    im = Image.open(path).convert('RGB'); W,H = im.size
    b_face = reg4.mouth_box_face(im, path)
    b_col  = reg4.mouth_box_colour(im)
    boxes = []
    if b_face:
        x0,y0,x1,y1 = b_face
        boxes.append(b_face)
        dx,dy = int(0.35*(x1-x0)), int(0.45*(y1-y0))
        boxes.append((max(0,x0-dx),max(0,y0-dy),min(W,x1+dx),min(H,y1+dy)))
    if b_col: boxes.append(b_col)
    if not boxes: return None
    best = None
    for box in boxes:
        for thr in (150, 162, 174, 186, 198):
            m = band_for(im, box, thr)
            if m is None: continue
            bb = reg5.band_continuous(m, W)
            if bb is None: continue
            top, bot = bb
            ok = np.isfinite(top) & np.isfinite(bot)
            if ok.sum() < 40: continue
            xo = np.arange(W)[ok]
            topf = np.convolve(np.interp(np.arange(W), xo, top[ok]), np.ones(5)/5, 'same')
            botf = np.convolve(np.interp(np.arange(W), xo, bot[ok]), np.ones(5)/5, 'same')
            hgt = botf-topf
            x0,x1 = int(xo.min()), int(xo.max())
            if x1-x0+1 < 60: continue
            r = dict(file=os.path.basename(path), W=W, H=H, box=box,
                     region=[x0,int(np.nanmin(topf[x0:x1+1])),x1,int(np.nanmax(botf[x0:x1+1]))],
                     valleys=[], midline=int((x0+x1)/2),
                     top=topf, bot=botf, hgt=hgt, im=im, mask=m)
            fr = fit_arch.fit(r)
            if fr is None: continue
            ts = fr['teeth']
            if len(ts) < 4: continue
            plaus = np.mean([1.0 if 0.58 <= t['ratio'] <= 0.98 else 0.0 for t in ts])
            sc = plaus*2.0 - 0.0004*fr['cost']/max(1,len(ts))
            if best is None or sc > best[0]:
                best = (sc, r, fr, thr, box)
    if best is None: return None
    sc, r, fr, thr, box = best
    m, s = fr['midline'], fr['s']
    r['valleys'] = [int(round(m + sgn*k*s)) for sgn in (-1,1) for k in fit_arch.K]
    return dict(r=r, fr=fr, thr=thr, score=sc)

if __name__ == '__main__':
    rows = []
    for f in sys.argv[1:]:
        got = analyse(f)
        if got is None:
            print(f'{os.path.basename(f):24s} FAIL'); continue
        fr = got['fr']; ts = fr['teeth']
        ok = sum(1 for t in ts if 0.58 <= t['ratio'] <= 0.98)
        print(f"{fr['file']:24s} thr={got['thr']} sc={got['score']:.2f} s={fr['s']:6.1f} ok={ok}/{len(ts)} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in ts))
        fit_arch.overlay(got['r'], fr, '/tmp/o7_'+os.path.basename(f).replace('.jpg','.png'))
        rows.append(dict(file=fr['file'], thr=got['thr'], score=got['score'],
                         midline=fr['midline'], s=fr['s'], teeth=ts))
    json.dump(rows, open('/tmp/bestfit.json','w'), indent=1)
    print('ran', len(rows), 'of', len(sys.argv)-1)
