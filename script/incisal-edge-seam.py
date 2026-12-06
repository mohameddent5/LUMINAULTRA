"""Incisal edge as a seam: dynamic programming over columns maximising gradient strength
with a smoothness constraint, instead of an independent argmax per column.

An independent argmax jumps to whatever edge is strongest in each column, which is why the
wide window gains coverage and loses accuracy. A seam cannot jump: it follows the one edge
that stays continuous across the tooth.
"""
import numpy as np, json
from PIL import Image
PLATE='23d3965c'
G=json.load(open('/tmp/cyan_gate.json'))[PLATE]
MMPX=float(G['mm_per_px_from_central']); photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
V=mx
red=(R>150)&(Gc<60)&(B<60)&(sat>0.55)
pos=json.load(open('/tmp/positions2-23d3965c.json'))
rowmean=V.mean(axis=1)
yb=min(range(int(H*0.35),int(H*0.75)), key=lambda y: rowmean[max(0,y-6):y+7].mean())
def seam(x0,x1,span,arch):
    lo=max(2,int(yb)-span); hi=min(H-3,int(yb)+span+1)
    rows=np.arange(lo,hi); cols=np.arange(x0,x1+1)
    Gmag=np.abs(V[rows[:,None]+2, cols[None,:]]-V[rows[:,None]-2, cols[None,:]])
    nR,nC=Gmag.shape
    score=np.full((nR,nC),-1e9); back=np.zeros((nR,nC),np.int8)
    score[:,0]=Gmag[:,0]
    for c in range(1,nC):
        for r in range(nR):
            best=-1e9; bi=0
            for d in (-3,-2,-1,0,1,2,3):
                rr=r+d
                if 0<=rr<nR:
                    v=score[rr,c-1]-2.0*abs(d)
                    if v>best: best=v; bi=d
            score[r,c]=best+Gmag[r,c]; back[r,c]=bi
    r=int(np.argmax(score[:,-1])); path=np.zeros(nC,int)
    for c in range(nC-1,-1,-1):
        path[c]=rows[r]
        if c>0: r=max(0,min(nR-1,r-int(back[r,c])))
    return path
res={'upper':[],'lower':[]}
for arch in ('upper','lower'):
    for p in sorted([q for q in pos if q['arch']==arch], key=lambda q:q['x0']):
        cols=np.arange(p['x0'],p['x1']+1)
        span=45 if arch=='lower' else 26
        path=seam(p['x0'],p['x1'],span,arch)
        ylo,yhi=(int(yb)+4,int(yb)+215) if arch=='upper' else (int(yb)-215,int(yb)-4)
        his=np.full(len(cols),np.nan)
        for j,x in enumerate(cols):
            s=np.where(red[ylo:yhi,x])[0]
            if len(s): his[j]=float(s.max() if arch=='upper' else s.min())+ylo
        okh=~np.isnan(his)
        acc=worst=None
        if okh.sum()>=0.6*len(cols):
            d=np.abs(his[okh]-path[okh])*MMPX
            acc=float(np.median(d)); worst=float(d.max())
        res[arch].append((p['x0'],p['x1'],okh.mean(),acc,worst))
for arch in ('upper','lower'):
    v=res[arch]; acc=[r[3] for r in v if r[3] is not None]
    print(f'{arch}: {len(v)} positions, seam covers all, scored {len(acc)}'
          + (f', median {np.median(acc):.2f} mm, worst tooth {max(r[4] for r in v if r[4] is not None):.2f} mm' if acc else ''))
    for r in sorted(v):
        print(f"   x{r[0]:4d}-{r[1]:4d} his ink {r[2]:.0%} " + (f"median {r[3]:.2f} worst {r[4]:.2f}" if r[3] is not None else "not scored"))
