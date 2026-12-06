"""Closed per-tooth reference from his own drawing on 23d3965c.

cervical = his cyan arc, incisal = his red stroke, and each side is two segments through
the contact point he drew: cervical end -> contact point -> incisal corner. The contact
point is the point of his wall stroke furthest from the tooth centre, so nothing on the
side is invented except the straight line between two points he drew. The join length and
the contact point are printed per tooth. Teeth without a wall stroke at a contact are
withheld with that reason, never closed with an invented side.
"""
import numpy as np, json, sys
from PIL import Image, ImageDraw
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
labw,walls=comps(wallm,250)
walls=[w for w in walls if w['h']>=35 and w['w']<=60]
walls=[w for w in walls if wallm[w['sl']].sum()/max(1,w['h'])<=8]
for w_ in walls:
    sl=w_['sl']; ys,xs=np.where(wallm[sl])
    w_['px']=(xs+sl[1].start, ys+sl[0].start)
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
            if k-prev>=20: runs.append((int(cols[s0+prev]),int(cols[s0+k-1]),prof[s0+prev:s0+k]))
            prev=k+1
runs.sort(key=lambda r:(np.nanmedian(r[2])>480,r[0]))
canvas=im.copy(); d=ImageDraw.Draw(canvas)
closed=[]; withheld=[]
for (x0,x1,prof) in runs:
    arch='upper' if np.nanmedian(prof)<480 else 'lower'
    cols=np.arange(x0,x1+1); ok=~np.isnan(prof)
    if ok.sum()<0.6*len(cols): withheld.append((arch,x0,x1,'his cervical ink covers %d%% of the span'%int(100*ok.mean()))); continue
    cerv=np.interp(np.arange(len(prof)),np.arange(len(prof))[ok],prof[ok])
    k=7;pad=3
    cerv=np.array([np.median(np.pad(cerv,(pad,pad),mode='edge')[j:j+k]) for j in range(len(cerv))])
    cymed=float(np.median(cerv))
    ylo,yhi=(int(cymed)+6,int(cymed)+215) if arch=='upper' else (int(cymed)-215,int(cymed)-6)
    inc=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        s=np.where(red[ylo:yhi,x])[0]
        if len(s): inc[j]=float(s.max() if arch=='upper' else s.min())+ylo
    oki=~np.isnan(inc)
    if oki.sum()<0.6*len(cols): withheld.append((arch,x0,x1,'his incisal ink covers %d%% of the span'%int(100*oki.mean()))); continue
    inc=np.interp(np.arange(len(inc)),np.arange(len(inc))[oki],inc[oki])
    inc=np.array([np.median(np.pad(inc,(pad,pad),mode='edge')[j:j+k]) for j in range(len(inc))])
    xc=(x0+x1)/2.0; ymid=(cymed+float(np.median(inc)))/2.0
    def contact(ex):
        c=[w_ for w_ in walls if abs(np.median(w_['px'][0])-ex)<45
           and w_['sl'][0].start-30<=ymid<=w_['sl'][0].stop+30]
        if not c: return None
        w_=min(c,key=lambda w_:abs(np.median(w_['px'][0])-ex))
        xs_,ys_=w_['px']
        far=np.argmax(np.abs(xs_-xc))
        return (int(xs_[far]), int(ys_[far]))
    L=contact(x0); Rr=contact(x1)
    if L is None or Rr is None:
        withheld.append((arch,x0,x1,'no wall stroke at the %s contact'%('mesial' if L is None else 'distal'))); continue
    top=[(int(cols[j]),int(round(cerv[j]))) for j in range(len(cols))]
    bot=[(int(cols[j]),int(round(inc[j]))) for j in range(len(cols))]
    poly=top+[Rr]+bot[::-1]+[L]
    d.line(poly+[poly[0]],fill=(255,255,255),width=2)
    d.ellipse([L[0]-4,L[1]-4,L[0]+4,L[1]+4],outline=(0,255,120),width=2)
    d.ellipse([Rr[0]-4,Rr[1]-4,Rr[0]+4,Rr[1]+4],outline=(0,255,120),width=2)
    joins0=[np.hypot(L[0]-top[0][0],L[1]-top[0][1]), np.hypot(L[0]-bot[0][0],L[1]-bot[0][1]),
           np.hypot(Rr[0]-top[-1][0],Rr[1]-top[-1][1]), np.hypot(Rr[0]-bot[-1][0],Rr[1]-bot[-1][1])]
    joins=joins0
    wmm=(x1-x0)*MMPX
    closed.append(dict(arch=arch,x0=x0,x1=x1,w_mm=round(wmm,1),h_mm=round(abs(float(np.median(inc))-cymed)*MMPX,1),
                       L=L,R=Rr,worst_join=round(max(joins)*MMPX,2),
                       limit=round(0.25*wmm,2)))
print(f'{PLATE}: {len(closed)} closed from his ink, {len(withheld)} withheld')
for r in closed:
    print(f"  CLOSED {r['arch']:5s} x{r['x0']:4d}-{r['x1']:4d} w {r['w_mm']:4.1f} h {r['h_mm']:4.1f}  "
          f"contact L{r['L']} R{r['R']}  worst join {r['worst_join']} mm (limit {r['limit']})")
for w_ in withheld: print(f"  WITHHELD {w_[0]:5s} x{w_[1]:4d}-{w_[2]:4d} {w_[3]}")
json.dump(dict(closed=closed,withheld=[dict(arch=a_,x0=b_,x1=c_,why=d_) for a_,b_,c_,d_ in withheld]),
          open('/tmp/ref-23d3965c.json','w'),indent=1,default=str)
canvas.save('/downloads/reference-23d3965c.png')
print('wrote /downloads/reference-23d3965c.png')
