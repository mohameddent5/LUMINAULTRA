"""Band clipped to the inner lip ring.

Everything before this leaked because nothing forbade a bright bib, wall or
cheek from becoming the tooth band. The face mesh gives the inner lip polygon,
and teeth cannot be outside it. That is a hard geometric constraint, and it
also bounds the band height to the mouth opening, which is what stops the band
spanning both arches.

Photos with no detectable face (retracted shots, tight crops) fall back to the
colour path that already worked.
"""
import os, sys, warnings
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy.ndimage import binary_opening, binary_closing, median_filter, binary_fill_holes, label
import reg4, fit_arch, final_fit

INNER_LIP = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95]

def lip_polygon(im, path=None):
    # build the mediapipe image from the SAME array the mask uses, so the
    # polygon can never be in a different orientation or scale, and so an
    # unusual JPEG container cannot silently produce "no face".
    import mediapipe as mp
    try:
        arr = np.ascontiguousarray(np.asarray(im))
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=arr)
    except Exception:
        return None
    try:
        r = reg4.face_landmarker().detect(img)
    except Exception:
        return None
    if not r.face_landmarks: return None
    pts = r.face_landmarks[0]; W, H = im.size
    poly = [(pts[i].x*W, pts[i].y*H) for i in INNER_LIP]
    xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
    if max(xs)-min(xs) < 0.05*W or max(ys)-min(ys) < 0.01*H: return None
    return poly

def polygon_mask(shape, poly):
    H, W = shape
    img = Image.new('L', (W, H), 0)
    ImageDraw.Draw(img).polygon([(float(x), float(y)) for x, y in poly], fill=255)
    return np.asarray(img) > 127

def band_from_mask(m, W):
    top = np.full(W, np.nan); bot = np.full(W, np.nan)
    for x in range(W):
        col = np.nonzero(m[:, x])[0]
        if col.size < 4: continue
        rr = [r for r in np.split(col, np.nonzero(np.diff(col) > 3)[0]+1) if len(r) >= 4]
        if not rr: continue
        r0 = min(rr, key=lambda r: r[0])
        top[x], bot[x] = r0[0], r0[-1]
    return top, bot

def analyse(path, thr=None, pct=None):
    # EXIF orientation matters: mediapipe reads the file and applies it, PIL does
    # not. Without this the landmark polygon lands on a rotated frame and every
    # coordinate is wrong. Portrait phone photos fail for exactly this reason.
    im = ImageOps.exif_transpose(Image.open(path)).convert('RGB'); W, H = im.size
    a = np.asarray(im).astype(np.float32)
    lum = a.mean(2); mx, mn = a.max(2), a.min(2); sat = (mx-mn)/(mx+1e-6)

    poly = lip_polygon(im, path)
    if poly is not None:
        inside = polygon_mask((H, W), poly)
        ys, xs = np.nonzero(inside)
        if xs.size < 200: poly = None
    if poly is not None:
        # teeth inside the mouth opening only
        sub = lum[inside]
        t = thr if thr is not None else max(140, float(np.percentile(sub, pct if pct else 55)))
        m = (lum > t) & (sat < 0.45) & inside
        m = binary_closing(binary_opening(m, np.ones((3,3))), np.ones((7,7)))
    else:
        box = reg4.mouth_box_colour(im)
        if box is None: return None
        x0,y0,x1,y1 = box
        t = thr if thr is not None else max(150, float(np.percentile(lum[y0:y1,x0:x1], pct if pct else 55)))
        m = np.zeros((H,W), bool)
        m[y0:y1, x0:x1] = (lum[y0:y1,x0:x1] > t) & (sat[y0:y1,x0:x1] < 0.42)
        m = binary_closing(binary_opening(m, np.ones((3,3))), np.ones((7,7)))

    # brackets and orthodontic hardware are excluded by the colour test and punch
    # holes through the band. Fill holes smaller than a tooth so the arch is
    # continuous; a real interproximal gap is narrow, a bracket is small.
    top, bot = band_from_mask(m, W)
    ok = np.isfinite(top) & np.isfinite(bot)
    if ok.sum() < 60: return None
    xo = np.arange(W)[ok]
    if np.diff(xo).size and np.diff(xo).max() > 0.30*(xo[-1]-xo[0]): return None
    x0, x1 = int(xo.min()), int(xo.max())
    t0 = np.interp(np.arange(W), xo, top[ok])
    b0 = np.interp(np.arange(W), xo, bot[ok])
    mw = max(9, int(0.10*(x1-x0)) | 1)
    topf = median_filter(t0, size=mw, mode='nearest')
    botf = median_filter(b0, size=mw, mode='nearest')
    topf = np.convolve(topf, np.ones(5)/5, 'same')
    botf = np.convolve(botf, np.ones(5)/5, 'same')
    return dict(file=os.path.basename(path), W=W, H=H, box=(0,0,W,H), lip=poly is not None,
                region=[x0, int(np.nanmin(topf[x0:x1+1])), x1, int(np.nanmax(botf[x0:x1+1]))],
                valleys=[], midline=int((x0+x1)//2),
                top=topf, bot=botf, hgt=botf-topf, im=im, mask=m)

def valleys_of(r):
    x0, y0, x1, y1 = r['region']
    h = r['hgt'][x0:x1+1]
    if h.size < 40: return []
    from scipy.ndimage import minimum_filter1d, maximum_filter1d
    w = max(7, int(0.06*h.size) | 1)
    low = (h == minimum_filter1d(h, w)) & (h < 0.92*maximum_filter1d(h, int(0.35*h.size)|1))
    cand = list(np.nonzero(low)[0] + x0)
    out = []
    for c in cand:
        if all(abs(c - o) > 0.05*h.size for o in out): out.append(int(c))
    return out

def run(path):
    best_all = None
    for pct in (None, 35.0, 45.0, 65.0):
        got = _run_one(path, pct)
        if got is None: continue
        fr = got['fr']
        pl = sum(1 for t in fr['teeth'] if 0.55 <= t['ratio'] <= 1.0)
        sc = pl - 0.0004*fr['cost']/6.0
        if best_all is None or sc > best_all[0]:
            best_all = (sc, got)
    return None if best_all is None else best_all[1]

def _run_one(path, pct):
    r = analyse(path, pct=pct)
    if r is None: return None
    r['valleys'] = valleys_of(r)
    x0, y0, x1, y1 = r['region']; span = x1 - x0 + 1
    best = None
    cand = [(span/lo_k, span/hi_k) for lo_k, hi_k in
            ((9.0, 2.5), (7.5, 3.0), (6.0, 3.2), (11.0, 4.0), (5.0, 2.8))]
    vs = sorted(r['valleys'])
    if len(vs) >= 4:
        gaps = np.diff(vs)
        gaps = gaps[(gaps > 0.03*span) & (gaps < 0.35*span)]
        if gaps.size >= 3:
            s0 = 1.13*float(np.median(gaps))
            cand.insert(0, (0.72*s0, 1.35*s0))
    for s_lo, s_hi in cand:
        fr = fit_arch.fit(r, s_lo=s_lo, s_hi=s_hi)
        if fr is None or len(fr['teeth']) < 6: continue
        pl = sum(1 for t in fr['teeth'] if 0.55 <= t['ratio'] <= 1.0)
        sc = pl - 0.0004*fr['cost']/6.0
        if best is None or sc > best[0]:
            best = (sc, fr)
    return None if best is None else dict(r=r, fr=best[1], how='lip' if r['lip'] else 'colour')

if __name__ == '__main__':
    acc = 0; tot = 0
    for f in [l.strip() for l in open('/downloads/photos.txt') if l.strip()]:
        got = run('/downloads/' + f); tot += 1
        if got is None:
            print(f'{f:24s} no band'); continue
        good, why = final_fit.gate(got); acc += good
        print(f"{f:24s} {got['how']:6s} {('PASS' if good else 'fail:'+why):12s} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in got['fr']['teeth']))
    print(f'\nSCORE {acc} / {tot}')
