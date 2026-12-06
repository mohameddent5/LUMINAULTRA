"""The incisal edge without the enamel mask: the enamel-to-dark transition against the
mouth opening, traced per column. Tested against his red incisal stroke on 23d3965c,
the plate where the mask merges the whole arch.
"""
import numpy as np, json
from PIL import Image
from scipy import ndimage
G=json.load(open('/tmp/cyan_gate.json'))['23d3965c']
MMPX=float(G['mm_per_px_from_central']); photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
EX=R-(Gc+B)/2.0; V=a.max(axis=2)
cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
red =(R>150)&(Gc<60)&(B<60)&(sat>0.55)
def comps(m,minpx,dil=5):
    l,_=ndimage.label(ndimage.binary_dilation(m,np.ones((dil,dil))))
    out=[]
    for i,sl in enumerate(ndimage.find_objects(l),1):
        n=int((m[sl]&(l[sl]==i)).sum())
        if n<minpx: continue
        out.append(dict(sl=sl,n=n,w=sl[1].stop-sl[1].start,h=sl[0].stop-sl[0].start))
    return l,out
labc,arcs=comps(cyan,150)
arcs=[c for c in arcs if c['w']>=24]
runs=[]
for c in arcs:
    sl=c['sl']; ids=np.unique(labc[sl]); ids=ids[ids>0]
    m=np.isin(labc[sl],ids)&cyan[sl]; ys,xs=np.where(m)
    xs=xs+sl[1].start; ys=ys+sl[0].start
    x0,x1=int(xs.min()),int(xs.max()); cols=np.arange(x0,x1+1)
    prof=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        s=ys[xs==x]
        if len(s): prof[j]=np.median(s)
    ok=~np.isnan(prof)
    if ok.sum()<0.6*len(cols): continue
    p=np.interp(np.arange(len(prof)),np.arange(len(prof))[ok],prof[ok])
    p=np.array([np.median(np.pad(p,(3,3),mode='edge')[k:k+7]) for k in range(len(p))])
    runs.append((x0,x1,p))
# the inter-arch dark band: the mouth opening is the strongest dark band in the frame
rowmean=V.mean(axis=1)
cand=range(int(H*0.35),int(H*0.75))
yband=min(cand, key=lambda y: rowmean[max(0,y-6):y+7].mean())
yb0=yband
while yb0>0 and rowmean[yb0-1]<90: yb0-=1
yb1=yband
while yb1<H-1 and rowmean[yb1+1]<90: yb1+=1
print(f'inter-arch dark band y{yb0}-{yb1} (mean V {rowmean[yband]:.0f})')
def edge(x, y_start, up=False):
    """the incisal edge is where the column changes fastest, not where it stops being
    bright: argmax of the vertical gradient inside a narrow window around the dark band"""
    span=16 if not up else 45
    win=range(max(2,int(yb0)-span), min(H-3,int(yb1)+span+1))
    best=None; bestg=0.0
    for y in win:
        g=abs(float(V[y+2,x])-float(V[y-2,x]))
        if g>bestg: bestg=g; best=y
    return best if bestg>25 else None
res=[]
for (x0,x1,cerv) in runs:
    arch='upper' if np.median(cerv)<480 else 'lower'
    cols=np.arange(x0,x1+1)
    cymed=float(np.median(cerv))
    h=190.0
    # his red stroke
    ylo,yhi=(int(cymed)+6,int(cymed)+215) if arch=='upper' else (int(cymed)-215,int(cymed)-6)
    his=np.full(len(cols),np.nan); ours=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        s=np.where(red[ylo:yhi,x])[0]
        if len(s): his[j]=float(s.max() if arch=='upper' else s.min())+ylo
        start=cymed
        e=edge(x,start,up=(arch=='lower'))
        if e is not None: ours[j]=e
    okh=~np.isnan(his); oko=~np.isnan(ours)
    if okh.sum()<0.5*len(cols) or oko.sum()<0.5*len(cols):
        res.append((arch,x0,x1,None,None,okh.mean(),oko.mean())); continue
    sd=(ours[okh&oko]-his[okh&oko])*MMPX      # signed: our edge minus his stroke
    d=np.abs(his[okh&oko]-ours[okh&oko])
    res.append((arch,x0,x1,float(np.median(d))*MMPX,float(np.max(d))*MMPX,okh.mean(),oko.mean(),
                float(np.median(sd)),float(np.percentile(sd,90)-np.percentile(sd,10))))
for arch in ('upper','lower'):
    v=[r for r in res if r[0]==arch and r[3] is not None]
    if v:
        med=np.median([r[3] for r in v]); worst=max(r[4] for r in v)
        bias=np.median([r[7] for r in v]); spread=np.median([r[8] for r in v])
        print(f'{arch}: n={len(v)} teeth  median |diff| {med:.2f} mm  worst tooth {worst:.2f} mm  '
              f'signed median {bias:+.2f} mm  median 10-90 spread {spread:.2f} mm')
for r in res:
    print(f"  {r[0]:5s} x{r[1]:4d}-{r[2]:4d}  " + ("no segment" if r[3] is None else
          f"median {r[3]:.2f} mm worst {r[4]:.2f} mm signed {r[7]:+.2f}") + f"  (his ink {r[5]:.0%}, our edge {r[6]:.0%} of columns)")
