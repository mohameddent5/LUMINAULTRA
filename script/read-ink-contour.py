"""WIP: his per-tooth contour on 23d3965c, closed only from his hand.
Measured on this plate: his cervical arc ends sit a median 1.35 mm (33 contacts, best
0.11, worst 13.52) from the nearest wall stroke, and 11 contacts have no wall stroke
found at all, so his four strokes do not touch and no tooth closes under a 2 mm join rule.


One cyan run per tooth is the cervical segment (merged arcs split at their scallop
peaks); one red stroke is the incisal segment; his blue or black stroke at each contact
is the wall. A tooth closes only when all three are present across its whole span, and
each tooth takes exactly one arc and one incisal stroke, paired by containment.
Anything else is WITHHELD with a reason and drawn as a marker, never as a shape.
Nothing is measured here: this is his drawing reproduced.
"""
import numpy as np, json, sys
from PIL import Image, ImageDraw
from scipy import ndimage

PLATE=sys.argv[1] if len(sys.argv)>1 else '23d3965c'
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
    lab,_=ndimage.label(ndimage.binary_dilation(m,np.ones((dil,dil))))
    out=[]
    for i,sl in enumerate(ndimage.find_objects(lab),1):
        n=int((lab[sl]==i).sum())
        if n<minpx: continue
        out.append(dict(sl=sl,n=n,w=sl[1].stop-sl[1].start,h=sl[0].stop-sl[0].start))
    return lab,out

labc,arcs=comps(cyan,150)
labw,walls=comps(wallm,250)
walls=[w for w in walls if w['h']>=35 and w['w']<=60]
walls=[w for w in walls if wallm[w['sl']].sum()/max(1,w['h'])<=8]
for w_ in walls:
    sl=w_['sl']; m=wallm[sl]
    ys,xs=np.where(m); w_['px']=(xs+sl[1].start, ys+sl[0].start)
    w_['xc']=float(np.median(xs+sl[1].start))

# --- per-tooth cervical runs: split merged arcs at data gaps and scallop peaks
runs=[]
for c in arcs:
    if c['w']<35: continue
    sl=c['sl']; ids=np.unique(labc[sl]); ids=ids[ids>0]
    m=np.isin(labc[sl],ids)&cyan[sl]
    ys,xs=np.where(m); xs=xs+sl[1].start; ys=ys+sl[0].start
    x0,x1=int(xs.min()),int(xs.max())
    cols=np.arange(x0,x1+1); prof=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        s=ys[xs==x]
        if len(s): prof[j]=np.median(s)
    ok=~np.isnan(prof)
    segs=[]; start=None; gap=0
    for j in range(len(cols)):
        if ok[j]:
            if start is None: start=j
            gap=0
        else:
            if start is not None:
                gap+=1
                if gap>10: segs.append((start,j-gap)); start=None; gap=0
    if start is not None: segs.append((start,len(cols)-1))
    for (s0,s1) in segs:
        if s1-s0<25: continue
        p=prof[s0:s1+1].copy()
        p=np.where(np.isnan(p),np.nanmedian(p),p)
        sm=np.array([np.median(np.pad(p,(3,3),mode='edge')[k:k+7]) for k in range(len(p))])
        cuts=[]
        for k in range(12,len(sm)-12):
            if sm[k]<=sm[k-10]-6 and sm[k]<=sm[k+10]-6 and sm[k]==sm[k-3:k+4].min():
                if not cuts or k-cuts[-1]>40: cuts.append(k)
        prev=0
        for k in cuts+[len(sm)]:
            if k-prev>=25: runs.append((int(cols[s0+prev]), int(cols[s0+k-1]), prof[s0+prev:s0+k]))
            prev=k+1
runs.sort(key=lambda r:(np.nanmedian(r[2])>480, r[0]))

canvas=im.copy(); d=ImageDraw.Draw(canvas)
closed=[]; withheld=[]
for (x0,x1,prof) in runs:
    arch='upper' if np.nanmedian(prof)<480 else 'lower'
    cols=np.arange(x0,x1+1)
    ok=~np.isnan(prof)
    cerv=np.interp(np.arange(len(prof)),np.arange(len(prof))[ok],prof[ok])
    k=7;pad=3
    cerv=np.array([np.median(np.pad(cerv,(pad,pad),mode='edge')[j:j+k]) for j in range(len(cerv))])
    cymed=float(np.median(cerv))
    ylo,yhi=(int(cymed)+6,int(cymed)+215) if arch=='upper' else (int(cymed)-215,int(cymed)-6)
    inc=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        sel=np.where(red[ylo:yhi,x])[0]
        if len(sel): inc[j]=float(sel.max() if arch=='upper' else sel.min())+ylo
    oki=~np.isnan(inc)
    if ok.sum()<0.80*len(cols): withheld.append((arch,x0,x1,'cervical ink covers %d%% of the span'%int(100*ok.mean()))); continue
    if oki.sum()<0.80*len(cols): withheld.append((arch,x0,x1,'incisal ink covers %d%% of the span'%int(100*oki.mean()))); continue
    inc=np.interp(np.arange(len(inc)),np.arange(len(inc))[oki],inc[oki])
    inc=np.array([np.median(np.pad(inc,(pad,pad),mode='edge')[j:j+k]) for j in range(len(inc))])
    imed=float(np.median(inc))
    top=[(int(cols[j]),int(round(cerv[j]))) for j in range(len(cols))]
    bot=[(int(cols[j]),int(round(inc[j]))) for j in range(len(cols))]
    # walls: one his stroke at each contact, traced row by row
    def pick(side):
        if side=='L': cand=[w_ for w_ in walls if x0-55<=w_['xc']<=x0+22]
        else:         cand=[w_ for w_ in walls if x1-22<=w_['xc']<=x1+55]
        cand=[w_ for w_ in cand if min(w_['sl'][0].stop,max(cymed,imed))-max(w_['sl'][0].start,min(cymed,imed))>0.35*abs(imed-cymed)]
        if not cand: return None
        return min(cand,key=lambda w_: abs(w_['xc']-(x0 if side=='L' else x1)))
    LW,RW=pick('L'),pick('R')
    if LW is None or RW is None:
        withheld.append((arch,x0,x1,'no wall stroke at %s contact'%('the mesial' if LW is None else 'the distal'))); continue
    def trace(w_):
        xs,ys=w_['px']; out=[]
        step=1 if imed>cymed else -1
        for y in range(int(cymed),int(imed),step):
            s=xs[ys==y]
            if len(s): out.append((int(np.median(s)),y))
        return out
    lp,rp=trace(LW),trace(RW)
    if len(lp)<8 or len(rp)<8:
        withheld.append((arch,x0,x1,'wall stroke too broken to trace')); continue
    # his strokes do not touch: measure the joins we must draw to close the loop
    gaps=[np.hypot(lp[0][0]-top[0][0], lp[0][1]-top[0][1]),
          np.hypot(rp[0][0]-top[-1][0], rp[0][1]-top[-1][1]),
          np.hypot(lp[-1][0]-bot[0][0], lp[-1][1]-bot[0][1]),
          np.hypot(rp[-1][0]-bot[-1][0], rp[-1][1]-bot[-1][1])]
    worst_gap=float(max(gaps))*MMPX
    if worst_gap>2.0:
        withheld.append((arch,x0,x1,'stroke ends %0.1f mm apart'%worst_gap)); continue
    poly=top+rp+bot[::-1]+lp[::-1]
    d.line(poly+[poly[0]],fill=(255,255,255),width=2)
    closed.append(dict(arch=arch,x0=x0,x1=x1,w_mm=round((x1-x0)*MMPX,1),
                       h_mm=round(abs(imed-cymed)*MMPX,1),
                       cerv=int(ok.sum()),inc=int(oki.sum()),cols=len(cols),
                       join_mm=round(worst_gap,1)))
for (arch,x0,x1,why) in withheld:
    xm=(x0+x1)//2
    d.line([(xm-4,300 if arch=='upper' else 700),(xm+4,300 if arch=='upper' else 700)],fill=(160,160,160),width=2)
print(f'{PLATE}: {len(closed)} closed from his ink, {len(withheld)} withheld')
for r in closed:
    print(f"  CLOSED   {r['arch']:5s} x{r['x0']:4d}-{r['x1']:4d} w {r['w_mm']:4.1f} h {r['h_mm']:4.1f} mm "
          f"(cervical {r['cerv']}/{r['cols']}, incisal {r['inc']}/{r['cols']}, joins {r['join_mm']} mm)")
for w_ in withheld:
    print(f"  WITHHELD {w_[0]:5s} x{w_[1]:4d}-{w_[2]:4d} {w_[3]}")
json.dump(dict(plate=PLATE,closed=closed,withheld=[dict(arch=a_,x0=b_,x1=c_,why=d_) for a_,b_,c_,d_ in withheld]),
          open(f'/tmp/ink-{PLATE}.json','w'),indent=1)
canvas.save(f'/downloads/ink-{PLATE}.png')
print('wrote /downloads/ink-%s.png'%PLATE)
