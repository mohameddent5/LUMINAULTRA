"""Audit what the shadow rule cost: which teeth lost a distal (black) stroke, and where a
distal stroke is shorter than the mesial stroke at the same contact."""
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
blue=(B>110)&(B-R>55)&(B-Gc>35)&(R<130)
blackraw=(mx<95)&~blue
def strokes(m,minpx=250,dil=5):
    l,_=ndimage.label(ndimage.binary_dilation(m,np.ones((dil,dil))))
    out=[]
    for i,sl in enumerate(ndimage.find_objects(l),1):
        part=(m[sl]&(l[sl]==i))
        n=int(part.sum())
        if n<minpx: continue
        h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
        ys,xs=np.where(part)
        out.append(dict(xc=float(np.median(xs+sl[1].start)),h=h,w=w,n=n,
                        y0=sl[0].start,y1=sl[0].stop))
    return out
bl=strokes(blue); bk_all=strokes(blackraw)
bk=[s for s in bk_all if s['w']<=60 and s['n']/max(1,s['h'])<=9
    and s['y0']>2 and s['y1']<H-3]
pos=json.load(open('/tmp/positions-23d3965c.json'))['merged']
no_distal=[]; short=[]
for (x0,x1,arch) in pos:
    ymid=None
    for ex,side in ((x0,'L'),(x1,'R')):
        b=[s for s in bl if abs(s['xc']-ex)<45]
        k=[s for s in bk if abs(s['xc']-ex)<45]
        if not k: no_distal.append((arch,x0,x1,side))
        elif b:
            bs=min(b,key=lambda s:abs(s['xc']-ex)); ks=min(k,key=lambda s:abs(s['xc']-ex))
            if ks['h']<0.7*bs['h']: short.append((arch,x0,x1,side,ks['h'],bs['h']))
print(f'black strokes raw {len(bk_all)}, after the shadow rule {len(bk)} (dropped {len(bk_all)-len(bk)})')
print(f'contacts with no distal stroke: {len(no_distal)} of {2*len(pos)}')
print(f'contacts where the distal stroke is under 70% of its mesial partner: {len(short)}')
for r in no_distal: print('  no distal at', r)
for r in short: print(f'  short distal {r[0]} x{r[1]}-{r[2]} {r[3]} side: black {r[4]}px vs blue {r[5]}px')
