#!/usr/bin/env python3
"""PROTOTYPE: six-cycle chirped fit with a contact cascade. The period is not searched - the phase advances exactly six
cycles across the row extent, so the only free parameters are where the pattern starts and how the pitch grows.

Results on the seam trace (script/incisal-seam.py), scoring and constraints unchanged:
  p333   chirp contacts 255 331 397 457 522 598 against drawn 252 339 452 531 593; cascade best five 337 395 465 526 581,
         distances 2, 56, 13, 5, 12 px - four of five within 13 px on a 58 px crown.
  out1   chirp gives six evenly spaced contacts 315 to 738 but shifted 22 to 55 px left; fitted amplitude only 2.4 px,
         consistent with the shallow embrasures on that frame; cascade found no admissible five.
  new1   the phase-to-contact extraction still returns bunched contacts (clusters at 525, 1168, 1833) - a bug in the
         crossing logic, not a result. Fix that before reading anything into this frame.

Kept as the record of where the cascade stands. Do not tune the scoring or the spacing constraints to improve it.
"""
import numpy as np, json, itertools
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])
from scipy.signal import find_peaks
from scipy import ndimage as ndi

def six_cycle(X,Y,crown):
    x0,x1=X[0],X[-1]
    best=None
    for kg in np.arange(-0.0025,0.00251,0.0005):
        w=1.0/(1.0+kg*np.abs(X-(x0+x1)/2))
        F=np.cumsum(w); F=(F-F[0])/(F[-1]-F[0])*6.0
        for ph in np.arange(0,2*np.pi,np.pi/24):
            phs=ph+2*np.pi*F
            A=np.column_stack([np.ones_like(X),X,X**2,np.cos(phs),np.sin(phs)])
            coef=np.linalg.lstsq(A,Y,rcond=None)[0]
            rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
            if best is None or rms<best[0]: best=(rms,kg,ph,coef,phs)
    return best

def phase_contacts(X,phs,phi):
    a=(phs-(phi+np.pi))/(2*np.pi)
    out=[]
    for j in range(len(a)-1):
        k0=int(np.floor(a[j])); k1=int(np.floor(a[j+1]))
        if k1>k0:
            for kk in range(k0+1,k1+1):
                t=(kk-a[j])/(a[j+1]-a[j])
                out.append(X[j]+t*(X[j+1]-X[j]))
    return out

def refine(X,ys,c,crown):
    w=max(4,int(0.30*crown))
    j=int(np.argmin(np.abs(X-c)))
    lo,hi=max(0,j-w),min(len(X),j+w+1)
    return float(X[lo+int(np.argmin(ys[lo:hi]))])

for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2
    rms,kg,ph,coef,phs=six_cycle(X,Y,crown)
    amp=float(np.hypot(coef[3],coef[4])); phi=float(np.arctan2(-coef[4],coef[3]))
    raw=phase_contacts(X,phs,phi)
    ys=ndi.uniform_filter1d(Y,7)
    ref=[refine(X,ys,c,crown) for c in raw]
    print(f'== {tag} crown {crown:.0f}  six-cycle rms {rms:.1f}  growth {kg:+.3f}  amplitude {amp:.1f}  mean pitch {(X[-1]-X[0])/6:.1f} px')
    print(f'   drawn   {[round(v) for v in drawn]}')
    print(f'   chirp   {[round(v) for v in raw]}')
    print(f'   refined {[round(v) for v in ref]}')
    if len(ref)>=5:
        best=None
        for comb in itertools.combinations(range(len(ref)),5):
            x=sorted(ref[i] for i in comb); dd=[x[1]-x[0],x[2]-x[1],x[3]-x[2],x[4]-x[3]]
            if min(dd)<0.35*crown or max(dd)>2.0*crown: continue
            if not (dd[1]>=dd[0]*0.9 and dd[1]>=dd[2]*0.9 and dd[3]<=dd[2]*1.1): continue
            asym=abs((x[0]+x[4])/2-mid)/crown+abs((x[1]+x[3])/2-mid)/crown
            if best is None or asym<best[0]: best=(asym,x,dd)
        if best: print(f'   cascade {[round(v) for v in best[1]]} spacing {[round(v) for v in best[2]]} dist-to-drawn {[round(min(abs(v-q) for q in drawn)) for v in best[1]]}')
        else: print('   cascade: no admissible five from the chirp candidates')
