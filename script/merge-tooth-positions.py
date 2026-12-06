"""Merge over-segmented tooth positions on 23d3965c.

Two fragments belong to one tooth when no wall stroke separates them and their combined
width is still plausible for a single tooth. Reports the count against the 26 teeth the
plate shows, so 26 is a checkable target rather than an assumption.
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
def comps(m,minpx,dil=5):
    l,_=ndimage.label(ndimage.binary_dilation(m,np.ones((dil,dil))))
    out=[]
    for i,sl in enumerate(ndimage.find_objects(l),1):
        n=int((m[sl]&(l[sl]==i)).sum())
        if n<minpx: continue
        out.append(dict(sl=sl,n=n,w=sl[1].stop-sl[1].start,h=sl[0].stop-sl[0].start))
    return l,out
labc,arcs=comps(cyan,150)
labw,walls=comps(wallm,250)
walls=[w for w in walls if w['h']>=35 and w['w']<=60]
walls=[w for w in walls if wallm[w['sl']].sum()/max(1,w['h'])<=8]
wallx=[]
for w_ in walls:
    sl=w_['sl']; ys,xs=np.where(wallm[sl]); wallx.append(float(np.median(xs+sl[1].start)))
runs=[]
for c in arcs:
    if c['w']<24: continue
    sl=c['sl']; ids=np.unique(labc[sl]); ids=ids[ids>0]
    m=np.isin(labc[sl],ids)&cyan[sl]; ys,xs=np.where(m)
    xs=xs+sl[1].start; ys=ys+sl[0].start
    x0,x1=int(xs.min()),int(xs.max()); cols=np.arange(x0,x1+1)
    prof=np.full(len(cols),np.nan)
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
            if k-prev>=20: runs.append([int(cols[s0+prev]),int(cols[s0+k-1])])
            prev=k+1
runs.sort()
# arch tag from the cervical level: fragments are only merged inside one arch
tagged=[]
for (x0,x1) in runs:
    tagged.append([x0,x1,'upper' if (x0+x1)/2 < 1000 and False else None])
lab2,_=ndimage.label(np.ones((1,1)))
arcs_by_run=[]
for (x0,x1,t) in tagged:
    ys,xs=np.where(cyan[:, x0:x1+1])
    arcs_by_run.append((x0,x1,'upper' if (len(ys) and np.median(ys)<480) else 'lower'))
runs=[(x0,x1,a) for (x0,x1,a) in arcs_by_run]
before=len(runs)
merged=[]
for (x0,x1,arch) in runs:
    if merged and merged[-1][2]==arch:
        merged[-1]=list(merged[-1])
        px0,px1,_=merged[-1]
        gap=x0-px1
        w_prev=(px1-px0)*MMPX; w_new=(x1-x0)*MMPX; w_tot=(x1-px0)*MMPX
        sep=[w for w in wallx if px1-6<=w<=x0+6]
        if gap<=12 and not sep and w_tot<=1.8*max(w_prev,w_new) and w_tot<=9.5:
            merged[-1]=[px0,x1,arch]; continue
    merged.append([x0,x1,arch])
print(f'positions before merge {before}, after merge {len(merged)} (plate shows 26 teeth)')
for (x0,x1,arch) in merged:
    print(f'  {arch:5s} x{x0:4d}-{x1:4d}  w {(x1-x0)*MMPX:4.1f} mm')
json.dump(dict(before=before,merged=merged),open('/tmp/positions-23d3965c.json','w'))
