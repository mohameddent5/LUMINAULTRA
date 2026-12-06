"""Merge over-segmented positions by class-relative width, not by tuning the count.

A fragment is narrower than any tooth in its arch can be, and if no wall stroke separates
it from a neighbour it is part of that neighbour. The count is a check, not the goal.
"""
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
cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
wallm=((B>110)&(B-R>55)&(B-Gc>35)&(R<130))|(mx<95)
dt=ndimage.distance_transform_edt((mx<95))
lab,_=ndimage.label((mx<95))
penx=[]
for i,sl in enumerate(ndimage.find_objects(lab),1):
    part=(lab[sl]==i); ar=int(part.sum())
    if ar<120: continue
    h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
    thick=2*float(dt[sl][part].max())
    if thick<=9 and max(h,w)/max(1,thick)>=4 and h>=1.2*w:
        ys,xs=np.where(part); penx.append(float(np.median(xs+sl[1].start)))
lab2,_=ndimage.label(ndimage.binary_dilation(((B>110)&(B-R>55)&(B-Gc>35)&(R<130)),np.ones((5,5))))
bluex=[]
for i,sl in enumerate(ndimage.find_objects(lab2),1):
    part=((B>110)&(B-R>55)&(B-Gc>35)&(R<130))[sl]&(lab2[sl]==i)
    if part.sum()<250: continue
    ys,xs=np.where(part); bluex.append(float(np.median(xs+sl[1].start)))
wallx=penx+bluex
labc,_n=ndimage.label(ndimage.binary_dilation(cyan,np.ones((5,5))))
arcs=[]
for i,sl in enumerate(ndimage.find_objects(labc),1):
    part=cyan[sl]&(labc[sl]==i)
    if part.sum()<150: continue
    ys,xs=np.where(part); arcs.append((xs+sl[1].start, ys+sl[0].start))
runs=[]
for (xs,ys) in arcs:
    x0,x1=int(xs.min()),int(xs.max())
    if x1-x0<24: continue
    cols=np.arange(x0,x1+1); prof=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        s=ys[xs==x]
        if len(s): prof[j]=np.median(s)
    ok=~np.isnan(prof)
    segs=[];start=None;gap=0
    for j in range(len(cols)):
        if ok[j]:
            if start is None: start=j
            gap=0
        elif start is not None:
            gap+=1
            if gap>10: segs.append((start,j-gap)); start=None; gap=0
    if start is not None: segs.append((start,len(cols)-1))
    for (s0,s1) in segs:
        if s1-s0<20: continue
        p=prof[s0:s1+1].copy(); p=np.where(np.isnan(p),np.nanmedian(p),p)
        sm=np.array([np.median(np.pad(p,(3,3),mode='edge')[k:k+7]) for k in range(len(p))])
        cuts=[]
        for k in range(12,len(sm)-12):
            if sm[k]<=sm[k-10]-4 and sm[k]<=sm[k+10]-4 and sm[k]==sm[k-3:k+4].min():
                if not cuts or k-cuts[-1]>40: cuts.append(k)
        prev=0
        for k in cuts+[len(sm)]:
            if k-prev>=20:
                runs.append(dict(x0=int(cols[s0+prev]),x1=int(cols[s0+k-1]),
                                 arch='upper' if np.nanmedian(prof[s0:s0+1])<480 or np.nanmedian(ys)<480 else 'lower'))
            prev=k+1
for r in runs:
    r['w']=(r['x1']-r['x0'])*MMPX
runs.sort(key=lambda r:(r['arch'],r['x0']))
# fragment: narrower than any tooth in its arch (anterior minimum ~3.3 mm at the cervix)
def merge_pass(rs):
    changed=False
    out=[]
    for r in rs:
        if out:
            p=out[-1]
            gap=r['x0']-p['x1']
            sep=[w for w in wallx if p['x1']-4<=w<=r['x0']+4]
            frag = p['w']<3.2 or r['w']<3.2
            if p['arch']==r['arch'] and frag and gap<=14 and not sep and (p['w']+r['w'])<=6.5:
                p['x1']=r['x1']; p['w']=(p['x1']-p['x0'])*MMPX; changed=True; continue
        out.append(dict(r))
    return out,changed
cur=runs
for _ in range(6):
    cur,ch=merge_pass(cur)
    if not ch: break
print(f'positions: {len(runs)} before, {len(cur)} after class-relative merge (plate shows 26 teeth)')
for r in sorted(cur,key=lambda r:(r['arch'],r['x0'])):
    print(f"  {r['arch']:5s} x{r['x0']:4d}-{r['x1']:4d}  w {r['w']:4.1f} mm")
json.dump(cur,open('/tmp/positions2-23d3965c.json','w'),indent=1)
