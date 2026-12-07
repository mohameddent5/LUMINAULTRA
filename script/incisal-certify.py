#!/usr/bin/env python3
"""PROTOTYPE: the pre-registered certification rule, an adaptive brightness band, and a derived SNR threshold.

Rule, fixed before any count is taken: window at 0.25 of the local pitch, reported as a fraction of pitch; adequacy
one-sided at half the window, requiring noise(w/2) >= 0.7 noise(w) so a window that has not converged cannot certify; no
upper cap, because absorption inflates the estimate and a conservative floor can only refuse; noise at 2w reported and
labelled inflated. Threshold derived as p / (2 pi precision), not chosen.

  frame  signal   pitch  window(frac)  noise  w/2    rule  2w     SNR   needed  verdict
  new1   height    270   67.5 (0.25)   1.82   1.30   pass  3.83   4.08   14.31   no vote
  new1   bright    270   67.5 (0.25)   5.74   4.71   pass  6.39   1.45   14.31   no vote
  p333   height     86   21.4 (0.25)   1.36   1.14   pass  2.39   4.55    4.54   certifies, by 1 per cent
  p333   bright     86   21.4 (0.25)   6.37   5.62   pass  7.06   0.73    4.54   no vote
  out1   height    106   26.5 (0.25)   1.55   0.97   FAIL  2.84   1.93    5.62   no vote
  out1   bright    106   26.5 (0.25)   5.27   4.04   pass  6.93   1.61    5.62   no vote

The adequacy rule catches exactly the case it was designed for: image-b073d815's height signal fails convergence at half the
window, which is the frame one would otherwise most want to pass.

OPEN, awaiting a ruling: the threshold as an absolute pixel precision punishes large images (new1 needs SNR 14.3 for 3 px
on a 270 px pitch), while reading the precision as a fixed FRACTION of the pitch gives 2.65 on every frame. The relative form
is the one this file argues for, because the clinical tolerance is a fraction of a tooth and not a number of pixels. The
nine-frame count must not be run until that is settled.
"""
import numpy as np
from scipy import ndimage as ndi
from PIL import Image, ImageOps
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])
def phase_of(X,p0,g,mid,W):
    p=p0*(1.0+g*np.abs(X-mid)/W); d=1.0/p
    F=np.concatenate([[0.0],np.cumsum(0.5*(d[1:]+d[:-1])*np.diff(X))])
    j=int(np.argmin(np.abs(X-mid))); return 2*np.pi*(F-F[j])
def fit(X,Y,mid,W):
    best=None
    for p0 in np.arange(0.6*(X[-1]-X[0])/5,1.15*(X[-1]-X[0])/5,0.01*(X[-1]-X[0])/5):
        for g in np.arange(0,0.61,0.05):
            ph=phase_of(X,p0,g,mid,W)
            A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
            coef=np.linalg.lstsq(A,Y,rcond=None)[0]
            rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
            if best is None or rms<best[0]: best=(rms,p0,g,coef)
    return best
def noise_of(Y,w): return float(np.std(Y-ndi.median_filter(Y,size=max(3,int(round(w)))|1)))
PREC=3.0   # px localisation the clinical claim needs
print('rule: window 0.25 pitch; adequacy one-sided at w/2 (noise(w/2) >= 0.7 noise(w)); SNR threshold = p/(2*pi*precision), precision 3 px')
for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    im=ImageOps.exif_transpose(Image.open(fr[tag]['file'])).convert('HSV')
    a=np.asarray(im).astype(int); Sv=a[...,1]; Vv=a[...,2]
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2; W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5
    # ADAPTIVE band: strip 0.02-0.06 crown above the edge; if fewer than 3 enamel samples, widen upward until 3 or 0.25 crown
    vals=[]
    for x,y in zip(X,Y):
        x=int(x); y=int(round(y)); frac=0.06
        got=np.nan
        while frac<=0.25:
            lo=max(0,int(y-frac*crown)); hi=max(1,int(y-0.02*crown))
            blk=Vv[lo:hi,x-1:x+2]; sb=Sv[lo:hi,x-1:x+2]; m=(blk>110)&(sb<110)
            if m.sum()>=3: got=float(np.median(blk[m])); break
            frac*=1.5
        vals.append(got)
    band=np.array(vals); ok=~np.isnan(band)
    for name,Ys,Xs in (('height',Y,X),('bright',band[ok],X[ok])):
        if len(Ys)<50: print(f'{tag} {name}: too few columns'); continue
        rms,p0,g,coef=fit(Xs,Ys,mid,W); amp=abs(float(coef[3]))
        w=0.25*pitch; nw=noise_of(Ys,w); nh=noise_of(Ys,0.5*w); n2=noise_of(Ys,2*w)
        snr=amp/nw; need=pitch/(2*np.pi*PREC)
        okw = nh>=0.7*nw
        print(f'{tag:5s} {name:6s} pitch {pitch:5.0f} win {w:4.1f} ({w/pitch:.2f}p) noise {nw:5.2f} w/2 {nh:5.2f} (rule {"pass" if okw else "FAIL"}) 2w {n2:5.2f}  SNR {snr:5.2f} need {need:5.2f} -> {"CERTIFIES" if (snr>=need and okw) else "no vote"}')
