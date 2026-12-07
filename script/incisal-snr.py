#!/usr/bin/env python3
"""PROTOTYPE: the noise floor per signal, so a signal at its floor cannot certify.

Amplitude is the fitted periodic term; pixel noise is the local scatter of the profile about a 21 px median, i.e. the
signal's own high-frequency noise rather than the model's misfit. A signal with amplitude below twice its pixel noise has no
vote: it can block a frame, it cannot approve one. Nothing is weighted.

  frame  signal   amplitude   pixel noise   SNR    fit rms   amp/rms   verdict
  new1   height      7.43         1.14       6.54    12.66     0.59    can certify
  new1   bright      7.58         2.29       3.31    12.09     0.63    can certify
  p333   height      6.18         1.36       4.55     8.25     0.75    can certify
  p333   bright      9.80        14.13       0.69    17.29     0.57    no vote
  out1   height      2.98         1.22       2.44     6.05     0.49    can certify
  out1   bright      9.35        15.39       0.61    18.24     0.51    no vote

Two findings this file exists to record. The brightness signal is NOT the stronger one on p333 and b073d815 once its own
pixel noise is counted, which corrects an earlier claim that it carried the discriminative information there. And the noise
definition decides every verdict: on the fit residual nothing certifies anywhere (amp/rms 0.49 to 0.75), on pixel noise the
height signal certifies on all three frames. That choice is a judgement for the owner of the work, not a knob to turn until
frames pass.
"""
import numpy as np
from scipy import ndimage as ndi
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
def contacts5(X,ph):
    out=[]
    for t in (-4*np.pi,-2*np.pi,0,2*np.pi,4*np.pi):
        if ph[0]<=t<=ph[-1]:
            j=int(np.searchsorted(ph,t)); j=min(max(j,1),len(ph)-1)
            f=(t-ph[j-1])/(ph[j]-ph[j-1]); out.append(float(X[j-1]+f*(X[j]-X[j-1])))
    return out
print(f"{'frame':6s} {'signal':7s} {'amp':>6s} {'pixel noise':>12s} {'SNR':>6s} {'fit rms':>8s} {'amp/rms':>8s}  verdict")
for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2; W=(X[-1]-X[0])/2
    prof=np.array([V[max(0,int(round(y-0.12*crown))):max(1,int(round(y-0.03*crown))),int(x)].mean() for x,y in zip(X,Y)])
    for name,Ys in (('height',Y),('bright',prof)):
        rms,p0,g,coef=fit(X,Ys,mid,W)
        amp=abs(float(coef[3]))
        noise=float(np.std(Ys-ndi.median_filter(Ys,21)))
        snr=amp/noise if noise else 9e9
        verdict='can certify' if snr>=2.0 else 'NO VOTE (at its noise floor)'
        print(f'{tag:6s} {name:7s} {amp:6.2f} {noise:12.2f} {snr:6.2f} {rms:8.2f} {amp/rms:8.2f}  {verdict}')
