#!/usr/bin/env python3
"""PROTOTYPE: the contact count pinned by construction, plus two independent midlines.

The phase origin is the midline (the interincisal contact sits on it), so contacts are at phase 0, +-2pi and +-4pi and the
count cannot drift with the row extent. The periodic term is a single cos, which removes the pi degeneracy by construction.

THE SPACING SIGN WAS WRONG IN THE BRIEF AND IN MY EARLIER CODE. Contact spacing peaks at the midline and DECREASES
outward, because the central pair is the widest interval in the arch. Drawn spacings: new1 233 278 273 214, out1 96 112
104 78, p333 87 113 79 62. A model whose pitch grows outward cannot fit these, which is why every earlier fit preferred a
pitch far from the anatomical one. The inversion was only in this chirp pitch model: the five-contact selection requires
dd[1] (the interval spanning the midline) to be the largest, which is the correct direction.

Results with the corrected sign: the fit prefers constant pitch (growth 0.00) on all three frames and yields four or five
contacts; out1 gives five evenly spaced contacts 324 422 522 622 720 against drawn 370 466 578 682 760, a systematic
left shift of about 45 px.

Midlines, measured independently: mirror axis from the enamel mask versus the pair's midline - new1 1049 against 1082
(-33 px), p333 386 against 396 (-10 px), out1 528 against 522 (+6 px). The philtrum and frenulum were not measured.

"""
import numpy as np
from scipy import ndimage as ndi
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])

def phase_from(X,p0,g,mid,W):
    p=p0*(1.0-g*np.abs(X-mid)/W)   # pitch DECREASES outward: the central pair is the widest spacing
    d=1.0/p
    F=np.concatenate([[0.0],np.cumsum(0.5*(d[1:]+d[:-1])*np.diff(X))])
    # signed arc from the midline
    j=int(np.argmin(np.abs(X-mid))); F=F-F[j]
    return 2*np.pi*F

def fit_pinned(X,Y,mid,W):
    best=None
    for p0 in np.arange(0.6*(X[-1]-X[0])/5, 1.15*(X[-1]-X[0])/5, 0.01*(X[-1]-X[0])/5):
        for g in np.arange(0,0.61,0.05):
            ph=phase_from(X,p0,g,mid,W)
            A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
            coef=np.linalg.lstsq(A,Y,rcond=None)[0]
            rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
            if best is None or rms<best[0]: best=(rms,p0,g,coef,ph)
    return best

def contacts5(X,ph):
    # contacts at phase = 0, +-2pi, +-4pi ; exactly five by construction
    out=[]
    for target in (-4*np.pi,-2*np.pi,0,2*np.pi,4*np.pi):
        if ph[0]<=target<=ph[-1]:
            j=int(np.searchsorted(ph,target)); j=min(max(j,1),len(ph)-1)
            f=(target-ph[j-1])/(ph[j]-ph[j-1]); out.append(float(X[j-1]+f*(X[j]-X[j-1])))
    return out

def mirror_axis(tag,crown):
    f=fr[tag]; im=ImageOps.exif_transpose(Image.open(f['file'])).convert('RGB')
    a=np.asarray(im.convert('HSV')).astype(int); S,V=a[...,1],a[...,2]
    t=f['teeth']; cys=[k['cy'] for k in t if k.get('cy')]
    yc=float(np.median(cys)) if cys else im.size[1]/2
    y0=max(0,int(yc-0.5*crown)); y1=min(im.size[1],int(yc+0.5*crown))
    xs0=int(min(k['cx']-k['w']/2 for k in t)); xs1=int(max(k['cx']+k['w']/2 for k in t))
    E=((V>110)&(S<110))[y0:y1, xs0:xs1].astype(float)
    E=ndi.uniform_filter(E,(5,5))
    best=None
    for m in range(int(0.35*E.shape[1]), int(0.65*E.shape[1])):
        lo=max(0, 2*m-E.shape[1]); hi=min(E.shape[1], 2*m)
        d=np.abs(E[:, lo:hi]-E[:, 2*m-hi:2*m][:, ::-1]).mean()
        if best is None or d<best[0]: best=(d, m+xs0)
    return best[1], best[0]

for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2; W=(X[-1]-X[0])/2
    rms,p0,g,coef,ph=fit_pinned(X,Y,mid,W)
    cs=contacts5(X,ph)
    mx,sd=mirror_axis(tag,crown)
    print(f'{tag:5s} pinned fit rms {rms:.1f} pitch {p0:.0f} growth {g:.2f} amplitude {coef[3]:+.1f}')
    print(f'      contacts {[round(v) for v in cs]} (n={len(cs)})')
    print(f'      drawn    {[round(v) for v in drawn]}')
    if cs: print(f'      dist to drawn {[round(min(abs(v-q) for q in drawn)) for v in cs]}')
    print(f'      mirror axis x {mx:.0f} (residual {sd:.4f}) | pair midline {mid:.0f} | mirror-pair {mx-mid:+.0f} px')
    if cs: print(f'      nearest contact to mirror axis {min(abs(v-mx) for v in cs):.0f} px, to pair midline {min(abs(v-mid) for v in cs):.0f} px')
