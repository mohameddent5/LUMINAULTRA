#!/usr/bin/env python3
"""PROTOTYPE, not a pipeline stage: embrasure selection over the incisal-edge trace.

Falsification attempt on the three frames with full outlines. Result: the set-selection idea is sound but the input is
not yet usable - the edge trace is not reliably the incisal edge (see docs/open-items.md, "The method change"). Kept so
the selection can be re-run unchanged once the trace is fixed.

Method: trace the lowest enamel pixel per column against the dark cavity, take local minima as notch candidates, score
each by edge depth (0.6) and dark-wedge contrast against the flanks (0.4), then choose the best set of five in increasing
order with the anatomical spacing constraints (the spacing that straddles the midline is the widest, the outermost the
narrowest) and a symmetry penalty about the independently located midline. Best and second-best are both reported, so an
ambiguous frame can be refused rather than resolved.
"""
import numpy as np, json, itertools
from PIL import Image, ImageOps
from scipy import ndimage as ndi
from scipy.signal import find_peaks

spec=json.load(open('/tmp/spec-arch.json'))
frames={f['tag']:f for f in spec['frames'] if 'teeth' in f}

def trace(tag,ywin):
    f=frames[tag]
    im=ImageOps.exif_transpose(Image.open(f['file'])).convert('RGB'); W,H=im.size
    hsv=np.asarray(im.convert('HSV')).astype(int); S,V=hsv[...,1],hsv[...,2]
    t=f['teeth']; edges=[(k['cx']-k['w']/2,k['cx']+k['w']/2) for k in t]
    drawn=[(edges[i][1]+edges[i+1][0])/2 for i in range(len(edges)-1)]
    mid=(drawn[1]+drawn[2])/2 if len(drawn)>=3 else np.mean(drawn)
    x0=int(min(e[0] for e in edges)); x1=int(max(e[1] for e in edges)); y0,y1=ywin
    enamel=(V>110)&(S<110); yedge=np.full(W,-1)
    for x in range(x0,x1):
        col=enamel[y0:y1,x]
        if not col.any(): continue
        lab,n=ndi.label(col)
        if n==0: continue
        sizes=ndi.sum(col,lab,range(1,n+1)); k=int(np.argmax(sizes))+1
        yedge[x]=y0+np.where(lab==k)[0].max()
    ok=yedge>0; xs=np.where(ok)[0]
    ys=ndi.uniform_filter1d(yedge[xs].astype(float),7)
    return dict(tag=tag,im=im,V=V,S=S,xs=xs,ys=ys,drawn=drawn,mid=mid,t=t,W=W,H=H,x0=x0,x1=x1,y0=y0,y1=y1)

def candidates(d, minprom):
    ys,xs=d['ys'],d['xs']
    peaks,props=find_peaks(-ys, prominence=minprom, distance=10)
    cands=[]
    crown=np.median([k['w'] for k in d['t']])
    for p in peaks:
        x=int(xs[p]); y=float(ys[p])
        depth=float(props['prominences'][list(peaks).index(p)])
        # dark wedge: dark fraction directly above the notch vs flanks +-0.3 crown
        hw=max(3,int(0.09*crown)); hh=max(4,int(0.22*crown))
        def darkf(cx):
            xx0=max(0,cx-hw); xx1=min(d['W'],cx+hw); yy0=max(0,int(y)-hh); yy1=int(y)-1
            if xx1<=xx0 or yy1<=yy0: return 0.0
            v=d['V'][yy0:yy1,xx0:xx1]
            return float((v<105).mean())
        wedge=darkf(x)-0.5*(darkf(x-int(0.3*crown))+darkf(x+int(0.3*crown)))
        cands.append(dict(x=x,y=y,depth=depth,wedge=wedge))
    return cands

def select(d,cands,verbose=True):
    if len(cands)<5: return None,None,[]
    dep=np.array([c['depth'] for c in cands]); wed=np.array([c['wedge'] for c in cands])
    dn=(dep-dep.min())/(np.ptp(dep)+1e-9); wn=(wed-wed.min())/(np.ptp(wed)+1e-9)
    base=0.6*dn+0.4*wn
    xs=[c['x'] for c in cands]; m=d['mid']; crown=np.median([k['w'] for k in d['t']])
    best=[]
    for comb in itertools.combinations(range(len(cands)),5):
        x=[xs[i] for i in comb]; dd=[x[1]-x[0],x[2]-x[1],x[3]-x[2],x[4]-x[3]]
        if min(dd)<0.35*crown or max(dd)>2.0*crown: continue
        if not (x[0]>d['drawn'][0]-1.2*crown and x[4]<d['drawn'][-1]+1.2*crown): continue
        if not (dd[1]>=dd[0]*0.9 and dd[1]>=dd[2]*0.9 and dd[3]<=dd[2]*1.1): continue
        asym=abs((x[0]+x[4])/2-m)/crown + abs((x[1]+x[3])/2-m)/crown
        s=base[list(comb)].mean()-0.5*asym
        best.append((s,comb,x,dd))
    if not best: return None,None,[]
    best.sort(key=lambda r:-r[0])
    top=best[0]; second=next((b for b in best[1:] if set(b[1])!=set(top[1])),None)
    return top,second,cands

for tag,ywin in [('p333',(600,900)),('new1',(1150,1900)),('out1',(300,620))]:
    d=trace(tag,ywin)
    for mp in (2.0,):
        c=candidates(d,mp)
        top,second,_=select(d,c)
        print(f'== {tag}: {len(c)} candidates, drawn contacts {[round(x) for x in d["drawn"]]}, midline {d["mid"]:.0f}')
        if top:
            s,comb,x,dd=top
            rec=[min(abs(v-q) for q in d['drawn']) for v in x]
            print(f'   best   score {s:.3f} contacts {[round(v) for v in x]} spacing {[round(v) for v in dd]} dist-to-drawn {[round(v) for v in rec]}')
            if second: print(f'   second score {second[0]:.3f} contacts {[round(v) for v in second[2]]} margin {(s-second[0])/abs(s)*100:.1f}%')
        else: print('   no admissible configuration')
