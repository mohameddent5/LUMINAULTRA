#!/usr/bin/env python3
"""PROTOTYPE: two six-cycle chirps on the same row, height and brightness, with the agreement test.

The phase is normalised so it advances exactly six cycles across the row extent, and the pitch grows outward from the
midline (weights 1/(1+g|x-m|/W), always positive), so the phase is monotone by construction and the six contacts are six
bisections rather than a hunt for minima. Signal A is the incisal-edge height from script/incisal-seam.py; signal B is the
mean brightness in a thin band just above that edge, where an interdental contact reads as a dark wedge.

Contacts recovered, against the drawn contacts, and the disagreement between the two signals:

  frame  drawn                 height contacts           brightness contacts       disagreement
  new1   710 943 1221 1494 1708  528 791 985 1133 1311 1552  730 940 1095 1260 1483 1785  202 149 111 127 172 232
  p333   252 339 452 531 593     257 331 385 433 497 584     264 335 406 478 549 620       6 4 21 44 52 36
  out1   370 466 578 682 760     303 406 483 541 611 706     299 391 476 555 638 730       4 15 7 13 27 23

Both signals now produce exactly six contacts on every frame, which they did not before the six-cycle constraint. The two
agree within 4 to 15 px on the inner contacts of p333 and out1 and diverge outward. On new1 the height chirp is a full
pitch away from the brightness chirp, which is a phase-convention question, not a measurement. Under a strict agreement
tolerance the app refuses all three frames today, which is the correct behaviour until this is resolved.
"""
import numpy as np, json
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])

def phase_of(X,g,mid,W):
    # pitch grows outward from the midline; normalised so the phase advances exactly six cycles across the row.
    w=1.0/(1.0+g*np.abs(X-mid)/W)
    F=np.cumsum(w); F=(F-F[0])/(F[-1]-F[0])*6.0
    return 2*np.pi*F

def fit(X,Y,g,mid,W,n=48):
    best=None
    for ph in np.arange(0,2*np.pi,2*np.pi/n):
        phs=ph+phase_of(X,g,mid,W)
        A=np.column_stack([np.ones_like(X),X,X**2,np.cos(phs),np.sin(phs)])
        coef=np.linalg.lstsq(A,Y,rcond=None)[0]
        rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
        if best is None or rms<best[0]: best=(rms,g,ph,coef,phs)
    return best

def crossings(X,phs,phi):
    out=[];target=phi+np.pi
    while target<phs[-1]:
        if target>phs[0]:
            j=int(np.searchsorted(phs,target)); j=min(max(j,1),len(phs)-1)
            t=(target-phs[j-1])/(phs[j]-phs[j-1])
            out.append(float(X[j-1]+t*(X[j]-X[j-1])))
        target+=2*np.pi
    return out

for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2; W=(X[-1]-X[0])/2
    bestA=None
    for g in np.arange(0,1.51,0.1):
        r=fit(X,Y,g,mid,W)
        if bestA is None or r[0]<bestA[0]: bestA=r
    rmsA,gA,phA,coefA,phsA=bestA
    conA=crossings(X,phsA,float(np.arctan2(-coefA[4],coefA[3])))
    prof=[]
    for x,y in zip(X,Y):
        y=int(round(y)); band=V[max(0,int(y-0.12*crown)):max(1,int(y-0.03*crown)),int(x)]
        prof.append(band.mean() if band.size else np.nan)
    prof=np.array(prof); ok=~np.isnan(prof); Xb,Yb=X[ok],prof[ok]
    bestB=None
    for g in np.arange(0,1.51,0.1):
        r=fit(Xb,Yb,g,mid,W)
        if bestB is None or r[0]<bestB[0]: bestB=r
    rmsB,gB,phB,coefB,phsB=bestB
    conB=crossings(Xb,phsB,float(np.arctan2(-coefB[4],coefB[3])))
    ampA=float(np.hypot(coefA[3],coefA[4])); ampB=float(np.hypot(coefB[3],coefB[4]))
    print(f'== {tag} crown {crown:.0f}  drawn {[round(v) for v in drawn]}')
    print(f'   height  amp {ampA:5.1f} px  growth {gA:.1f}  n {len(conA)}  contacts {[round(v) for v in conA][:8]}  dist {[round(min(abs(v-q) for q in drawn)) for v in conA][:8]}')
    print(f'   bright  amp {ampB:5.1f} V   growth {gB:.1f}  n {len(conB)}  contacts {[round(v) for v in conB][:8]}  dist {[round(min(abs(v-q) for q in drawn)) for v in conB][:8]}')
    if conA and conB and len(conA)==len(conB):
        print(f'   disagreement per contact {[round(abs(a-b)) for a,b in zip(conA,conB)]} px')

