#!/usr/bin/env python3
"""PROTOTYPE: chirped periodic fit to the incisal edge, and why it does not yet decide anything.

y = quadratic baseline + amplitude * cos(phase), where the phase integrates a period that grows outward from the midline.
Contacts fall out of the phase instead of being picked from candidates, and monotone spacing is built into the model.

Fitted on the current edge trace: new1 amplitude 0.7 px on 218 px crowns - no scalloping found at all, which is a trace
failure rather than a model failure. p333 amplitude 9.6 px, out1 13.3 px, at periods 0.6 and 0.85 of the crown width.
Re-run this unchanged once the trace is a continuity-constrained path along the enamel-to-cavity boundary.
"""
import numpy as np, json
from PIL import Image, ImageOps
from scipy import ndimage as ndi

spec=json.load(open('/tmp/spec-arch.json'))
fr={f['tag']:f for f in spec['frames'] if 'teeth' in f}

def edge(tag):
    f=fr[tag]; im=ImageOps.exif_transpose(Image.open(f['file'])).convert('RGB'); W,H=im.size
    a=np.asarray(im.convert('HSV')).astype(int); S,V=a[...,1],a[...,2]
    t=f['teeth']; crown=np.median([k['w'] for k in t])
    xs0=int(min(k['cx']-k['w']/2 for k in t)); xs1=int(max(k['cx']+k['w']/2 for k in t))
    cys=[k['cy'] for k in t if k.get('cy')]
    yc=float(np.median(cys)) if cys else H/2
    y0=max(0,int(yc-0.55*crown)); y1=min(H,int(yc+0.75*crown))
    enamel=(V>110)&(S<110)
    X=[];Y=[]
    for x in range(xs0,xs1):
        col=enamel[y0:y1,x]
        if not col.any(): continue
        lab,n=ndi.label(col)
        if n==0: continue
        sizes=ndi.sum(col,lab,range(1,n+1))
        k=int(np.argmax(sizes))+1
        if sizes[k-1] < 0.20*crown: continue
        idx=np.where(lab==k)[0]
        X.append(x); Y.append(y0+idx.max())
    return np.array(X,float), np.array(Y,float), crown, [(k['cx']-k['w']/2+k['cx']+k['w']/2)/2 for k in t]

def chirp(X,Y,crown,mid):
    best=None
    for p0 in np.arange(0.6*crown,1.6*crown,0.05*crown):
        for kg in np.arange(-0.06,0.061,0.02):
            for ph in np.arange(0,2*np.pi,np.pi/12):
                P=p0*(1+kg*np.abs(X-mid))
                phs=ph+np.cumsum(2*np.pi/P)
                A=np.column_stack([np.ones_like(X),X,X**2,np.cos(phs),np.sin(phs)])
                coef=np.linalg.lstsq(A,Y,rcond=None)[0]
                pred=A@coef; err=float(np.sqrt(((Y-pred)**2).mean()))
                if best is None or err<best[0]: best=(err,p0,kg,ph,coef,phs)
    return best

for tag in ['new1','p333','out1']:
    X,Y,crown,cxs=edge(tag)
    if len(X)<50: print(tag,'too few columns',len(X)); continue
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2
    err,p0,kg,ph,coef,phs=chirp(X,Y,crown,mid)
    amp=float(np.hypot(coef[3],coef[4])); phi=float(np.arctan2(-coef[4],coef[3]))
    con=[]
    for x,p in zip(X,phs):
        k=round((p-phi-np.pi)/(2*np.pi))
        if abs(p-phi-np.pi-2*np.pi*k)<0.03:
            if not con or x-con[-1]>0.15*crown: con.append(x)
    print(f'== {tag} crown {crown:.0f} px  fit rms {err:.1f} px  period {p0:.1f}  growth {kg:+.3f}/px  amp {amp:.1f}')
    print(f'   drawn {[round(v) for v in drawn]}')
    print(f'   chirp {[round(v) for v in con]}')
    if con: print(f'   dist to nearest drawn {[round(min(abs(v-q) for q in drawn)) for v in con]}')
