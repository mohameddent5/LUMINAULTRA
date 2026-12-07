#!/usr/bin/env python3
"""PROTOTYPE: a narrower brightness band, and the noise window measured against the local pitch.

The band is a narrow strip just above the incisal edge (0.02 to 0.06 of the crown height), clipped to enamel pixels only,
with a robust median instead of a mean. Noise is the local scatter about a median of one quarter of the local pitch.

  frame  band   amplitude  pixel noise  SNR
  new1   old      7.58        2.96      2.56
  new1   new      8.33        5.74      1.45
  p333   old      9.80       14.13      0.69
  p333   new      6.66        5.16      1.29
  out1   old      9.35       16.30      0.57
  out1   new      8.76        5.21      1.68

Clipping to enamel cuts the noise 2.7 to 3.1 times on p333 and b073d815, so most of the old brightness noise was unmodelled
structure - lip, gingiva, shadow - exactly as predicted. It is still below the 2.0 floor, so brightness still has no vote
there. On new1 the narrow band is worse because clipping drops columns where the strip is thin; the band wants to adapt to
local crown height rather than sit at fixed fractions.

THE WINDOW CHECK AS SPECIFIED CANNOT PASS. Height, window at a quarter pitch, then half and double:
  new1 noise 1.82, half 1.23, double 3.83, spread 110 per cent
  p333 noise 1.36, half 1.14, double 2.39, spread  76 per cent
  out1 noise 1.55, half 0.97, double 2.84, spread  84 per cent
The scallop has a period of about one pitch, so a median window of half a pitch follows the signal it is meant to exclude.
A 30 per cent insensitivity limit at a doubled window is therefore unmeetable for any scalloped signal, and under the rule as
written the nine-frame count is zero for both signals by construction rather than by the data.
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
def noise_of(Y,w): return float(np.std(Y-ndi.median_filter(Y,size=max(3,int(w))|1)))
for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    im=ImageOps.exif_transpose(Image.open(fr[tag]['file'])).convert('HSV')
    a=np.asarray(im).astype(int); Sv=a[...,1]; Vv=a[...,2]
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2; W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5
    old=np.array([Vv[max(0,int(round(y-0.12*crown))):max(1,int(round(y-0.03*crown))),int(x)].mean() for x,y in zip(X,Y)])
    new=[]
    for x,y in zip(X,Y):
        y=int(round(y)); x=int(x)
        lo=max(0,int(y-0.06*crown)); hi=max(1,int(y-0.02*crown))
        blk=Vv[lo:hi,x-1:x+2]; sb=Sv[lo:hi,x-1:x+2]; m=(blk>110)&(sb<110)
        new.append(float(np.median(blk[m])) if m.sum()>=3 else np.nan)
    new=np.array(new); ok=~np.isnan(new)
    for name,Ys in (('old',old),('new',new)):
        if name=='new':
            if ok.sum()<50: print(tag,'new band too sparse'); continue
            Xs,Ys2=X[ok],new[ok]
        else: Xs,Ys2=X,Ys
        rms,p0,g,coef=fit(Xs,Ys2,mid,W); amp=abs(float(coef[3]))
        w1=0.25*pitch
        n1,n2,n3=noise_of(Ys2,w1),noise_of(Ys2,0.5*w1),noise_of(Ys2,2*w1)
        print(f'{tag:5s} {name:3s} amp {amp:5.2f} win {w1:4.1f}px ({w1/pitch:.2f} pitch) noise {n1:5.2f} half {n2:5.2f} dbl {n3:5.2f} SNR {amp/n1:5.2f} spread {100*max(abs(n2-n1),abs(n3-n1))/n1:3.0f}%')
