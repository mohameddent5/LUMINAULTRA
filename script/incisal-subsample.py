#!/usr/bin/env python3
"""PROTOTYPE: does sub-pixel resampling along the trace fix the brightness scatter? No.

Five offsets between 0.02 and 0.06 of crown, bilinear interpolation, three sub-pixel columns, median of enamel samples -
against the same measurement read from integer rows.

  frame  pitch  window   integer-row strip   sub-pixel along the trace   ratio
  new1    270   67.5 px        5.74                    5.00                1.15
  p333     86   21.4 px        5.16                    5.36                0.96
  out1    106   26.5 px        5.21                    5.76                0.90

The scatter is unchanged and slightly worse on two frames, so it is not sub-pixel motion between the trace and the strip and
not demosaicing structure. It is real variation in the enamel's appearance along the strip - stains, specular highlights,
translucency - and it is larger than the embrasure's own 7 to 9 grey levels. Therefore the architecture is SINGLE SIGNAL
today: the height signal certifies with margin on two frames and fails on the third; the brightness signal has no vote
anywhere, and the two-signal agreement rule as written refuses every frame for a reason about the architecture rather than
the frames. A mask-free second signal would be new work, not a repair.
"""
import numpy as np
from scipy import ndimage as ndi
from PIL import Image, ImageOps
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])
def noise_of(Y,w): return float(np.std(Y-ndi.median_filter(Y,size=max(3,int(round(w)))|1)))
for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    im=ImageOps.exif_transpose(Image.open(fr[tag]['file'])).convert('HSV')
    a=np.asarray(im).astype(float); Sv=a[...,1]; Vv=a[...,2]
    pitch=(X[-1]-X[0])/5; w=0.25*pitch
    # integer-row strip (current)
    ints=[]
    for x,y in zip(X,Y):
        x=int(x); y=int(round(y)); lo=max(0,int(y-0.06*crown)); hi=max(1,int(y-0.02*crown))
        blk=Vv[lo:hi,x-1:x+2]; sb=Sv[lo:hi,x-1:x+2]; m=(blk>110)&(sb<110)
        ints.append(float(np.median(blk[m])) if m.sum()>=3 else np.nan)
    ints=np.array(ints)
    # sub-pixel strip: bilinear samples along the trace normal, offsets 0.02..0.06 crown in 5 steps
    offs=np.linspace(0.02,0.06,5)*crown
    prof=np.full(len(X),np.nan)
    for i,(x,y) in enumerate(zip(X,Y)):
        vals=[]
        for d in offs:
            for dx in (-0.5,0.0,0.5):
                yy=y-d; xx=x+dx
                v=ndi.map_coordinates(Vv,[[yy],[xx]],order=1)[0]
                s=ndi.map_coordinates(Sv,[[yy],[xx]],order=1)[0]
                if v>110 and s<110: vals.append(v)
        if len(vals)>=3: prof[i]=np.median(vals)
    ok=~np.isnan(prof); ok2=~np.isnan(ints)
    ni=noise_of(ints[ok2],w); ns=noise_of(prof[ok],w)
    print(f'{tag:5s} pitch {pitch:5.0f} window {w:4.1f} | integer-row strip noise {ni:5.2f} (n={ok2.sum()}) | sub-pixel along the trace {ns:5.2f} (n={ok.sum()}) | ratio {ni/ns if ns else 0:.2f}')
