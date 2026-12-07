#!/usr/bin/env python3
"""PROTOTYPE: two more candidate second signals, colour opponency and wedge width. Both fail.

Colour: red minus green, median over the same adaptive enamel-clipped strip, same six-cycle chirp.
Wedge width: count of dark pixels in a column between the incisal edge and 0.45 of crown above it - a geometric extent
rather than a mean appearance.

  frame  signal      amplitude  noise  w/2 (adequacy)  2w     SNR   vs 2.65 (3.18 with the 1.2 margin)
  new1   colour         5.59     2.21   1.82 pass      3.39   2.53
  p333   colour         2.77     2.00   1.28 FAIL      2.33   1.38
  out1   colour        11.03     9.61   6.28 FAIL     16.12   1.15
  new1   wedge width    0.49     0.37   0.34 pass      0.41   1.33
  p333   wedge width    1.75     2.36   2.24 pass      2.95   0.74
  out1   wedge width    1.03     3.15   2.86 pass      3.56   0.33

Four attempts at a second signal now fail - grey level, sub-pixel resampling along the trace, colour opponency, wedge
width. In every case the failure is in the noise term, not the amplitude: the embrasure's signature is present in colour
(11 units on out1) and the enamel's own variation swamps it (9.6). Specular highlight and translucency move the enamel's
chroma as well as its luminance, so the fix is lighting, which is a capture-standard requirement, not another measurement.

The architecture is therefore single signal, and the second signal is a stated intention rather than a present safeguard.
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
for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    im=ImageOps.exif_transpose(Image.open(fr[tag]['file'])).convert('RGB')
    rgb=np.asarray(im).astype(float); hsv=np.asarray(im.convert('HSV')).astype(float)
    S=hsv[...,1]; Vv=hsv[...,2]
    RG=rgb[...,0]-rgb[...,1]
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2; W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5; w=0.25*pitch
    colour=[]; wedge=[]
    for x,y in zip(X,Y):
        x=int(x); y=int(round(y)); frac=0.06; got=np.nan
        while frac<=0.25:
            lo=max(0,int(y-frac*crown)); hi=max(1,int(y-0.02*crown))
            blk=Vv[lo:hi,x-1:x+2]; sb=S[lo:hi,x-1:x+2]; m=(blk>110)&(sb<110)
            if m.sum()>=3:
                got=float(np.median(RG[lo:hi,x-1:x+2][m])); break
            frac*=1.5
        colour.append(got)
        lo2=max(0,int(y-0.45*crown)); hi2=max(1,int(y-0.01*crown))
        dark=(Vv[lo2:hi2,x]<100)
        wedge.append(float(dark.sum()))
    colour=np.array(colour); wedge=np.array(wedge)
    for name,Ys in (('colour R-G',colour),('wedge width',wedge)):
        ok=~np.isnan(Ys)
        if ok.sum()<50: print(f'{tag} {name}: sparse'); continue
        Xs,Yv=X[ok],Ys[ok]
        rms,p0,g,coef=fit(Xs,Yv,mid,W); amp=abs(float(coef[3]))
        nw=noise_of(Yv,w); nh=noise_of(Yv,0.5*w); n2=noise_of(Yv,2*w)
        print(f'{tag:5s} {name:11s} amp {amp:7.3f} noise {nw:6.3f} w/2 {nh:6.3f} ({"pass" if nh>=0.7*nw else "FAIL"}) 2w {n2:6.3f} SNR {amp/nw:5.2f} vs 2.65 (need 3.18 with margin)')
