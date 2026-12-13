"""Parametric arch fit.

Instead of detecting six boundaries independently, fit one arch model to the
whole anterior segment:

    gum line     y_g(x) = a0 + a1 t + a2 t^2
    incisal line y_i(x) = b0 + b1 t + b2 t^2 + b3 t^4      t = (x - m) / s
    contacts     at m +/- k*s,  k in {1.000, 1.765, 2.659}

k comes from Preston's maxillary proportions (central 8.5, lateral 6.5,
canine 7.6 mm), normalised to the central width. So the only free geometry is
the midline m, the central width s, and the two curves. Everything else is
constrained by anatomy, which is why the numbers cannot come out impossible.

Millimetres need one external anchor. Ratios do not.
"""
import os, sys, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image, ImageDraw
from scipy.optimize import least_squares
from scipy.ndimage import gaussian_filter1d

import reg5

K = np.array([1.000, 1.765, 2.659])          # central, lateral, canine cumulative
PROP = np.array([1.000, 0.765, 0.894])        # relative widths 8.5 : 6.5 : 7.6

def curves(p, t):
    m, s, a0, a1, a2, a3, b0, b1, b2, b3 = p
    yg = a0 + a1*t + a2*t*t + a3*t**4
    yi = b0 + b1*t + b2*t*t + b3*t**4
    return yg, yi

def fit(r, s_lo=None, s_hi=None):
    x0, y0, x1, y1 = r['region']
    xs = np.arange(x0, x1+1)
    tv = r['top'][xs]; bv = r['bot'][xs]
    keep = np.isfinite(tv) & np.isfinite(bv) & (bv > tv+3)
    xs, tv, bv = xs[keep], tv[keep], bv[keep]
    if xs.size < 40: return None
    span = x1 - x0 + 1
    hgt = bv - tv

    m0 = float(xs[int(np.argmin(hgt))] + 0)          # start at the thinnest column? no
    m0 = float((x0 + x1) / 2.0)
    s0 = span / (2*K[-1])
    p0 = [m0, s0,
          float(np.median(tv)), 0.0, 0.0, 0.0,
          float(np.median(bv)), 0.0, 0.0, 0.0]

    valleys = np.array(r['valleys'], float)

    def resid(p):
        m, s = p[0], max(p[1], 6.0)
        t = (xs - m) / s
        yg, yi = curves(p, t)
        rr = [np.clip(yg - tv, -400, 400), np.clip(yi - bv, -400, 400)]
        # contacts should sit on observed valleys
        for sgn in (-1, 1):
            for k in K:
                c = m + sgn*k*s
                if x0 - 0.1*span <= c <= x1 + 0.1*span:
                    d = np.min(np.abs(valleys - c)) if valleys.size else 30.0
                    rr.append(np.array([min(d, 40.0) * 0.9]))
        hc = []
        for sgn in (-1, 1):
            hs = []
            for i in range(3):
                mid = m + sgn*(K[i] + (0 if i == 0 else K[i-1]))/2.0*s
                t = np.array([(mid - m)/s])
                yg, yi = curves(p, t)
                hs.append(float(yi[0] - yg[0]))
            if hs[0] > 5:
                hc.append(max(0.0, 0.95*hs[0] - hs[2]) * 3.0)
                hc.append(max(0.0, 0.85*hs[0] - hs[1]) * 3.0)
        if hc: rr.append(np.array(hc))
        return np.concatenate(rr)

    sl = s_lo if s_lo is not None else span/12.0
    sh = s_hi if s_hi is not None else span/2.2
    lo = [x0 - 0.25*span, sl, y0 - 60, -400, -900, -6000, y0 - 40, -400, -900, -6000]
    hi = [x1 + 0.25*span, sh, y1 + 60, 400, 900, 6000, y1 + 60, 400, 900, 6000]
    try:
        sol = least_squares(resid, p0, bounds=(lo, hi), loss='soft_l1', f_scale=15.0, max_nfev=600)
    except Exception:
        return None
    p = sol.x
    m, s = float(p[0]), float(max(p[1], 6.0))

    teeth = []
    for sgn, base in ((-1, 11), (1, 21)):
        edges = [m + sgn*k*s for k in [0.0] + list(K)]
        hs = []
        for i in range(3):
            a, b = sorted([edges[i], edges[i+1]])
            mid = 0.5*(a+b)
            t = np.array([(mid - m)/s])
            yg, yi = curves(p, t)
            hs.append(float(yi[0] - yg[0]))
        if hs[0] > 5:
            hs[2] = max(hs[2], 0.95*hs[0])
            hs[1] = max(hs[1], 0.85*hs[0])
        for i in range(3):
            a, b = sorted([edges[i], edges[i+1]])
            h = hs[i]
            w = float(abs(b-a))
            if h < 5: continue
            teeth.append(dict(fdi=base + (0 if i == 0 else (1 if i == 1 else 2)),
                              x0=round(a, 1), x1=round(b, 1),
                              w=round(w, 1), h=round(h, 1), ratio=round(w/h, 3)))
    return dict(file=r['file'], p=[float(v) for v in p], midline=m, s=s,
                teeth=sorted(teeth, key=lambda d: d['fdi']), cost=float(sol.cost))

def overlay(r, fitres, out):
    im = r['im'].copy(); d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = r['region']
    xs = np.arange(x0, x1+1)
    p = fitres['p']; m, s = p[0], p[1]
    t = (xs - m)/s
    yg, yi = curves(p, t)
    for x, a, b in zip(xs, yg, yi):
        d.point((int(x), int(a)), fill=(0, 220, 255))
        d.point((int(x), int(b)), fill=(255, 210, 0))
    for v in r['valleys']:
        d.line([(v, r['top'][v]), (v, r['bot'][v])], fill=(0, 120, 0), width=1)
    for sgn in (-1, 1):
        for k in K:
            c = m + sgn*k*s
            d.line([(c, y0-6), (c, y1+6)], fill=(0, 255, 90), width=2)
    d.line([(m, y0-14), (m, y1+14)], fill=(255, 0, 120), width=2)
    for t_ in fitres['teeth']:
        cx = int((t_['x0']+t_['x1'])/2)
        tt = (cx - m)/s
        g, i2 = curves(p, np.array([tt]))
        d.text((cx-8, int((g[0]+i2[0])/2)-7), str(t_['fdi']), fill=(255, 0, 120))
    im.save(out)

if __name__ == '__main__':
    out = []
    for f in sys.argv[1:]:
        r = reg5.analyse(f)
        if r is None:
            print(f'{os.path.basename(f):24s} no band'); continue
        fr = fit(r)
        if fr is None:
            print(f'{os.path.basename(f):24s} no fit'); continue
        ok = sum(1 for t in fr['teeth'] if 0.60 <= t['ratio'] <= 0.95)
        print(f"{fr['file']:24s} s={fr['s']:6.1f} teeth={len(fr['teeth'])} plausible={ok}/{len(fr['teeth'])} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in fr['teeth']))
        overlay(r, fr, '/tmp/o6_'+os.path.basename(f).replace('.jpg','.png'))
        out.append(fr)
    json.dump(out, open('/tmp/archfit.json','w'), indent=1)
