"""Incisal edge by gradient argmax, window stepped by tooth class.

Class from position order away from the midline: the two positions nearest it are the
centrals, then laterals, canines, premolars, molars. Posteriors need a wider search
because their edge sits further from the dark-band anchor and is partly occluded.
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
WIN={'central':18,'lateral':22,'canine':28,'premolar':36,'molar':46}
ORDER=['central','central','lateral','lateral','canine','canine','premolar','premolar',
       'premolar','premolar','molar','molar','molar','molar']
res={'upper':[],'lower':[]}
for arch in ('upper','lower'):
    grp=sorted([p for p in pos if p['arch']==arch], key=lambda p:abs((p['x0']+p['x1'])/2.0-W/2))
    for k,p in enumerate(grp):
        cls=ORDER[k] if k<len(ORDER) else 'molar'
        cols=np.arange(p['x0'],p['x1']+1)
        ylo,yhi=(int(yb)+4,int(yb)+215) if arch=='upper' else (int(yb)-215,int(yb)-4)
        his=np.full(len(cols),np.nan); ours=np.full(len(cols),np.nan)
        for j,x in enumerate(cols):
            s=np.where(red[ylo:yhi,x])[0]
            if len(s): his[j]=float(s.max() if arch=='upper' else s.min())+ylo
            span=WIN[cls]
            win=range(max(2,int(yb)-span),min(H-3,int(yb)+span+1))
            g=0.0; best=None
            for y in win:
                gg=abs(float(V[y+2,x])-float(V[y-2,x]))
                if gg>g: g=gg; best=y
            if g>25: ours[j]=best
        okh=~np.isnan(his); oko=~np.isnan(ours)
        acc=None; worst=None
        if okh.sum()>=0.6*len(cols) and oko.sum()>=0.6*len(cols):
            d=np.abs(his[okh&oko]-ours[okh&oko])*MMPX
            acc=float(np.median(d)); worst=float(d.max())
        res[arch].append((p['x0'],p['x1'],cls,okh.mean(),oko.mean(),acc,worst))
for arch in ('upper','lower'):
    v=res[arch]
    cov=sum(1 for r in v if r[4]>=0.6)
    acc=[r[5] for r in v if r[5] is not None]
    print(f'{arch}: {len(v)} positions, our edge covers {cov}, scored {len(acc)}'
          + (f', median {np.median(acc):.2f} mm, worst tooth {max(r[6] for r in v if r[6] is not None):.2f} mm' if acc else ''))
    for r in sorted(v):
        print(f"   x{r[0]:4d}-{r[1]:4d} {r[2]:8s} his ink {r[3]:.0%} our edge {r[4]:.0%} "
              + (f"median {r[5]:.2f} worst {r[6]:.2f}" if r[5] is not None else "not scored"))
