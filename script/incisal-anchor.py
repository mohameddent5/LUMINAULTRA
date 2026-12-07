#!/usr/bin/env python3
"""PROTOTYPE: why the phase convention cannot be fitted, and how to anchor it instead.

With the periodic term written as A*cos(phase) + B*sin(phase), shifting the phase by pi is exactly equivalent to negating
both coefficients, so the least-squares residual is IDENTICAL under the two conventions. Measured: new1 height 12.97 px
both ways, new1 brightness 11.76 both ways, p333 height 8.89 both ways. So the data cannot choose between "contact at a
trough" and "contact at a crest"; the index has to be imposed from anatomy.

The anatomical anchor used here is the midline, because the interincisal contact sits on it. Of the two indexings, take the
one whose contact lands nearest the frame's midline. Distances: new1 0 px, p333 11 px, out1 20 px.

Still open: the number of crossings depends on where the row extent starts and ends, giving five, six or seven contacts
instead of six. The count must be pinned by construction - start the phase at the first contact and end it at the sixth -
before the scale test between the two signals can run.
"""
import numpy as np
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])
def phase_of(X,g,mid,W):
    w=1.0/(1.0+g*np.abs(X-mid)/W); F=np.cumsum(w); F=(F-F[0])/(F[-1]-F[0])*6.0
    return 2*np.pi*F
def fit(X,Y,g,mid,W,n=96):
    best=None
    for ph in np.arange(0,2*np.pi,2*np.pi/n):
        phs=ph+phase_of(X,g,mid,W)
        A=np.column_stack([np.ones_like(X),X,X**2,np.cos(phs),np.sin(phs)])
        coef=np.linalg.lstsq(A,Y,rcond=None)[0]
        rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
        if best is None or rms<best[0]: best=(rms,ph,coef,phs)
    return best
def contacts(X,phs,phi,shift=0):
    out=[];target=phi+np.pi+shift*2*np.pi
    k0=int(np.ceil((target-phs[0])/(2*np.pi))); t=target+2*np.pi*k0
    while t<phs[-1]:
        j=int(np.searchsorted(phs,t)); j=min(max(j,1),len(phs)-1)
        f=(t-phs[j-1])/(phs[j]-phs[j-1]); out.append(float(X[j-1]+f*(X[j]-X[j-1]))); t+=2*np.pi
    return out
for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2; W=(X[-1]-X[0])/2
    prof=np.array([V[max(0,int(round(y-0.12*crown))):max(1,int(round(y-0.03*crown))),int(x)].mean() for x,y in zip(X,Y)])
    out={}
    for name,(Xs,Ys) in {'height':(X,Y),'bright':(X,prof)}.items():
        best=None
        for g in np.arange(0,1.51,0.15):
            r=fit(Xs,Ys,g,mid,W)
            if best is None or r[0]<best[0][0]: best=(r,g)
        (rms,ph,coef,phs),g=best
        phi=float(np.arctan2(-coef[4],coef[3]))
        opts={}
        for sh in (0,1):
            cs=contacts(Xs,phs,phi,sh)
            opts[sh]=(min(abs(c-mid) for c in cs) if cs else 9e9, cs)
        sh=min(opts,key=lambda k:opts[k][0]); out[name]=opts[sh][1]
        print(f'{tag:5s} {name:6s} growth {g:.2f} amp {np.hypot(coef[3],coef[4]):.2f} idx {sh} midline-dist {opts[sh][0]:.0f} contacts {[round(v) for v in opts[sh][1]]}')
    if len(out['height'])==6 and len(out['bright'])==6:
        a=np.array(out['height']); b=np.array(out['bright'])
        print(f'      disagreement after anchoring {[round(abs(p-q)) for p,q in zip(a,b)]}')
        s=((b-b.mean())@(a-a.mean()))/((a-a.mean())@(a-a.mean()))
        resid=b-(a.mean()+s*(a-a.mean()))
        print(f'      scale {s:.3f}  residual rms {np.sqrt((resid**2).mean()):.1f} px (before {np.sqrt(((a-b)**2).mean()):.1f})')
    print(f'      drawn {[round(v) for v in drawn]}')
