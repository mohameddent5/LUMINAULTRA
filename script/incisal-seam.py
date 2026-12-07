#!/usr/bin/env python3
"""PROTOTYPE: the incisal edge as a Viterbi seam through the image gradient, not a property of the enamel mask.

Cost at each pixel rewards a strong vertical gradient with bright enamel above and dark below, plus a smoothness term, so
the path cannot jump to the retractor or the lip. Result on the three frames with truth: the trace now carries signal -
new1's fitted periodic amplitude rises from 0.7 px to 24.7 px, on a trace range of 113 px. Contact extraction from the
fitted phase is still wrong (one contact at 160 on new1 against drawn contacts 710 to 1708) and the selection finds too
few candidates to form a configuration, so neither model is proven yet. Re-run both unchanged once the phase-to-contact
step is fixed; do not tune either model to the trace in the meantime.
"""
import numpy as np, json, itertools
from PIL import Image, ImageOps
from scipy import ndimage as ndi

spec=json.load(open('/tmp/spec-arch.json'))
fr={f['tag']:f for f in spec['frames'] if 'teeth' in f}

def seam(tag):
    f=fr[tag]; im=ImageOps.exif_transpose(Image.open(f['file'])).convert('RGB'); W,H=im.size
    a=np.asarray(im.convert('HSV')).astype(float); S,V=a[...,1],a[...,2]
    t=f['teeth']; crown=float(np.median([k['w'] for k in t]))
    cys=[k['cy'] for k in t if k.get('cy')]
    yc=float(np.median(cys)) if cys else H/2
    y0=max(2,int(yc-0.55*crown)); y1=min(H-8,int(yc+0.75*crown))
    x0=int(min(k['cx']-k['w']/2 for k in t)); x1=int(max(k['cx']+k['w']/2 for k in t))
    gy=np.abs(ndi.sobel(V,axis=0))/8.0
    sub=slice(y0,y1)
    Hh=y1-y0
    INF=1e9
    cost=np.full((Hh,x1-x0),INF)
    for j,x in enumerate(range(x0,x1)):
        for i in range(Hh):
            y=y0+i
            above=V[max(0,y-7):y-1,x].mean() if y>y0+7 else 0
            below=V[y+2:y+8,x].mean() if y+8<H else 255
            c=-gy[y,x]
            if above<100: c+=30
            if below>min(120,above-25): c+=40
            cost[i,j]=c
    D=np.full((Hh,x1-x0),INF); B=np.zeros((Hh,x1-x0),np.int8)
    D[:,0]=cost[:,0]
    for j in range(1,x1-x0):
        for i in range(Hh):
            best=INF;bi=0
            for d in (-2,-1,0,1,2):
                k=i+d
                if 0<=k<Hh:
                    v=D[k,j-1]+2*abs(d)
                    if v<best: best=v;bi=d
            D[i,j]=best+cost[i,j]; B[i,j]=bi
    i=int(np.argmin(D[:,-1])); path=np.zeros(x1-x0,int)
    for j in range(x1-x0-1,-1,-1):
        path[j]=i
        if j>0: i=max(0,min(Hh-1,i+int(B[i,j])))
    X=np.arange(x0,x1,dtype=float); Y=(path+y0).astype(float)
    return X,Y,crown,[(k['cx']-k['w']/2+k['cx']+k['w']/2)/2 for k in t],V

def chirp(X,Y,crown,mid):
    best=None
    for p0 in np.arange(0.5*crown,1.6*crown,0.05*crown):
        for kg in np.arange(-0.06,0.061,0.02):
            for ph in np.arange(0,2*np.pi,np.pi/12):
                P=p0*(1+kg*np.abs(X-mid))
                phs=ph+np.cumsum(2*np.pi/P)
                A=np.column_stack([np.ones_like(X),X,X**2,np.cos(phs),np.sin(phs)])
                coef=np.linalg.lstsq(A,Y,rcond=None)[0]
                err=float(np.sqrt((((A@coef)-Y)**2).mean()))
                if best is None or err<best[0]: best=(err,p0,kg,coef,phs)
    return best

def select(X,Y,crown,mid,drawn):
    ys=ndi.uniform_filter1d(Y,7)
    from scipy.signal import find_peaks
    peaks,props=find_peaks(-ys,prominence=2.0,distance=10)
    cands=[dict(x=X[p],y=ys[p],depth=props['prominences'][i]) for i,p in enumerate(peaks)]
    if len(cands)<5: return None,None,cands
    dep=np.array([c['depth'] for c in cands]); dn=(dep-dep.min())/(np.ptp(dep)+1e-9)
    xs=[c['x'] for c in cands]; best=[]
    for comb in itertools.combinations(range(len(cands)),5):
        x=[xs[i] for i in comb]; dd=[x[1]-x[0],x[2]-x[1],x[3]-x[2],x[4]-x[3]]
        if min(dd)<0.35*crown or max(dd)>2.0*crown: continue
        if not (dd[1]>=dd[0]*0.9 and dd[1]>=dd[2]*0.9 and dd[3]<=dd[2]*1.1): continue
        asym=abs((x[0]+x[4])/2-mid)/crown+abs((x[1]+x[3])/2-mid)/crown
        s=dn[list(comb)].mean()-0.5*asym
        best.append((s,comb,x,dd))
    if not best: return None,None,cands
    best.sort(key=lambda r:-r[0])
    top=best[0]; second=next((b for b in best[1:] if set(b[1])!=set(top[1])),None)
    return top,second,cands

for tag in ['new1','p333','out1']:
    X,Y,crown,cxs,V=seam(tag)
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2
    err,p0,kg,coef,phs=chirp(X,Y,crown,mid)
    amp=float(np.hypot(coef[3],coef[4])); phi=float(np.arctan2(-coef[4],coef[3]))
    con=[]
    target=phi+np.pi
    for j in range(len(phs)-1):
        a0=phs[j]-target; a1=phs[j+1]-target
        k0=np.floor(a0/(2*np.pi)); k1=np.floor(a1/(2*np.pi))
        if k1!=k0:
            t=-a0/(a1-a0)
            con.append(X[j]+t*(X[j+1]-X[j]))
            target+=2*np.pi
    print(f'== {tag} crown {crown:.0f}  trace span {Y.min():.0f}-{Y.max():.0f} px (range {Y.max()-Y.min():.0f})')
    print(f'   chirp rms {err:.1f}  period {p0:.1f}  growth {kg:+.3f}  amplitude {amp:.1f}')
    print(f'   drawn {[round(v) for v in drawn]}')
    print(f'   chirp {[round(v) for v in con]}' + (f'  dist {[round(min(abs(v-q) for q in drawn)) for v in con]}' if con else ''))
    top,second,cands=select(X,Y,crown,mid,drawn)
    if top:
        s,comb,x,dd=top
        print(f'   select best {[round(v) for v in x]} spacing {[round(v) for v in dd]} dist {[round(min(abs(v-q) for q in drawn)) for v in x]}')
        if second: print(f'   select second {[round(v) for v in second[2]]} margin {(s-second[0])/abs(s)*100:.1f}%')
    else: print(f'   select: no admissible configuration ({len(cands)} candidates)')
