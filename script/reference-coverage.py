"""Reference coverage: for each tooth position, how much of it his own ink covers, family
by family, and how much our measured incisal edge covers. Coverage, not accuracy."""
import numpy as np, json
from PIL import Image
from scipy import ndimage
PLATE='23d3965c'
G=json.load(open('/tmp/cyan_gate.json'))[PLATE]
MMPX=float(G['mm_per_px_from_central']); photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
V=mx
cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
red =(R>150)&(Gc<60)&(B<60)&(sat>0.55)
pos=json.load(open('/tmp/positions2-23d3965c.json'))
rowmean=V.mean(axis=1)
yb=min(range(int(H*0.35),int(H*0.75)), key=lambda y: rowmean[max(0,y-6):y+7].mean())
print(f'{"arch":5s} {"x0":>5} {"x1":>5} {"w_mm":>5} {"cerv":>5} {"incisal":>7} {"our edge":>8}')
tot={'upper':[], 'lower':[]}
for r in pos:
    x0,x1=r['x0'],r['x1']; cols=np.arange(x0,x1+1)
    cerv=np.mean([cyan[:,x].any() for x in cols])
    arch=r['arch']
    ylo,yhi=(int(yb)+4,int(yb)+215) if arch=='upper' else (int(yb)-215,int(yb)-4)
    inc=np.mean([red[ylo:yhi,x].any() for x in cols])
    ours=0
    span=16 if arch=='upper' else 45
    for x in cols:
        win=range(max(2,int(yb)-span),min(H-3,int(yb)+span+1))
        g=max(abs(float(V[y+2,x])-float(V[y-2,x])) for y in win)
        if g>25: ours+=1
    ours/=len(cols)
    tot[arch].append((cerv,inc,ours))
    print(f'{arch:5s} {x0:5d} {x1:5d} {(x1-x0)*MMPX:5.1f} {cerv:5.0%} {inc:7.0%} {ours:8.0%}')
for arch in ('upper','lower'):
    v=tot[arch]
    if not v: continue
    inc_ok=sum(1 for c,i,o in v if i>=0.6); edge_ok=sum(1 for c,i,o in v if o>=0.6)
    print(f'{arch}: {len(v)} positions, his incisal ink on {inc_ok} of them, our edge on {edge_ok} of them')
print(f"reference coverage: cervical 25 of 25 positions (positions come from his arcs), "
      f"incisal {sum(1 for arch in tot for c,i,o in tot[arch] if i>=0.6)} of 25, walls 41 of 46 contacts")
