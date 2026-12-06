"""Per-segment-family distance between his hand-drawn contour and the measured contour
on 23d3965c.

His cyan arc      vs our cervical segment (red-excess transition, paper-anchored window)
His red stroke    vs our incisal segment  (enamel component carrying the cervical point)
His blue/black    vs our wall segment     (the contact between two teeth)

Scoring per family, not per polygon, so a tooth whose polygon cannot close still scores
every stroke he actually drew, and so we learn which part of the contour is wrong.
"""
import numpy as np, json, sys
from PIL import Image, ImageDraw
from scipy import ndimage
from enamel_band import enamel_mask

PLATE='23d3965c'
G=json.load(open('/tmp/cyan_gate.json'))[PLATE]
MMPX=float(G['mm_per_px_from_central']); photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
EX=R-(Gc+B)/2.0; V=a.max(axis=2)
cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
wallm=((B>110)&(B-R>55)&(B-Gc>35)&(R<130))|(mx<95)
red =(R>150)&(Gc<60)&(B<60)&(sat>0.55)
mask=enamel_mask(im); lab,_=ndimage.label(mask)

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
    w_['px']=(xs+sl[1].start, ys+sl[0].start); w_['xc']=float(np.median(xs+sl[1].start))

def transition(cx,y0,y1,up=False):
    """Cervical margin: the coral-to-enamel transition, scanned downward for the upper
    arch and upward for the lower arch (where the gum sits below the tooth)."""
    col=EX[:,cx]; vv=V[:,cx]; run=0
    rng=range(max(0,int(y1)),min(len(col),int(y0)),-1) if up else range(max(0,int(y0)),min(len(col),int(y1)))
    for i in rng:
        if col[i]<25 and vv[i]>110:
            run+=1
            if run>=5: return i+run-1 if up else i-run+1
        else: run=0
    return None

def coarse_row(x0,x1,ylo,yhi,up=False):
    prof=EX[:,x0:x1].mean(axis=1)
    if up:
        for i in range(int(yhi)-6,int(ylo),-1):
            if prof[i]>32 and prof[i-6]<20 and prof[i-6:i].min()<22: return float(i-2)
        return None
    for i in range(int(ylo),int(yhi)-6):
        if prof[i]>32 and prof[i+6]<20 and prof[i:i+6].min()<22: return float(i+2)
    return None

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
runs.sort(key=lambda r:(np.nanmedian(r[2])>480, r[0]))

out=[]; join_rows=[]
canvas=im.copy(); d=ImageDraw.Draw(canvas)
for (x0,x1,prof) in runs:
    arch='upper' if np.nanmedian(prof)<480 else 'lower'
    cols=np.arange(x0,x1+1); ok=~np.isnan(prof)
    if ok.sum()<0.6*len(cols): out.append((arch,x0,x1,None)); continue
    cerv=np.interp(np.arange(len(prof)),np.arange(len(prof))[ok],prof[ok])
    k=7;pad=3
    sm=lambda v: np.array([np.median(np.pad(v,(pad,pad),mode='edge')[j:j+k]) for j in range(len(v))])
    cerv=sm(cerv); cymed=float(np.median(cerv))
    # his incisal
    ylo,yhi=(int(cymed)+6,int(cymed)+215) if arch=='upper' else (int(cymed)-215,int(cymed)-6)
    inc=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        s=np.where(red[ylo:yhi,x])[0]
        if len(s): inc[j]=float(s.max() if arch=='upper' else s.min())+ylo
    oki=~np.isnan(inc)
    if oki.sum()>=0.6*len(cols):
        inc=np.interp(np.arange(len(inc)),np.arange(len(inc))[oki],inc[oki])
        inc=np.array([np.median(np.pad(inc,(3,3),mode='edge')[j:j+7]) for j in range(len(inc))])
    else:
        inc=np.full(len(cols),np.nan); oki=np.zeros(len(cols),bool)
    # our measured cervical and incisal on the same span
    ptop=coarse_row(x0,x1,H*0.14,H*0.46) if arch=='upper' else coarse_row(x0,x1,H*0.45,H*0.75,up=True)
    h=max(30.0, 200.0)
    m_cerv=np.full(len(cols),np.nan); m_inc=np.full(len(cols),np.nan)
    if ptop is not None:
        y0w,y1w=(ptop-0.12*h, ptop+0.45*h) if arch=='upper' else (ptop-0.45*h, ptop+0.12*h)
        for j,x in enumerate(cols):
            t=transition(x,y0w,y1w,up=(arch=='lower'))
            if t is not None: m_cerv[j]=t
        mc=~np.isnan(m_cerv)
        if mc.sum()>=0.3*len(cols):
            m_cerv=np.interp(np.arange(len(m_cerv)),np.arange(len(m_cerv))[mc],m_cerv[mc])
            m_cerv=sm(m_cerv)
            # our incisal: the enamel component that carries the cervical point
            cseed=int(np.median(m_cerv))+ (0.35*h if arch=='upper' else -0.35*h)
            comp=0
            for dy in range(0,90):
                for yy in (int(cseed+dy),int(cseed-dy)):
                    if 0<=yy<H:
                        win=lab[yy,x0:x1]; idx=np.where(win>0)[0]
                        if len(idx): comp=win[idx[len(idx)//2]]; break
                if comp: break
            if comp:
                for j,x in enumerate(cols):
                    rr=np.where(lab[:,x]==comp)[0]
                    rr=rr[rr>=m_cerv.min()-2]
                    if len(rr): m_inc[j]=rr.max() if arch=='upper' else rr.min()
                mi=~np.isnan(m_inc)
                if mi.sum()>=0.3*len(cols):
                    m_inc=np.interp(np.arange(len(m_inc)),np.arange(len(m_inc))[mi],m_inc[mi])
                    m_inc=sm(m_inc)
    dcall=np.abs(cerv-m_cerv) if not np.all(np.isnan(m_cerv)) else None
    # only the columns where his cyan arc actually has ink: a span mismatch is not an offset
    dcm=(np.abs(cerv[ok]-m_cerv[ok]) if (not np.all(np.isnan(m_cerv)) and ok.sum()>10) else None)
    dc=dcm if dcm is not None else dcall
    di=(np.abs(inc-m_inc) if oki.sum()>=0.6*len(cols) and not np.all(np.isnan(m_inc)) else None)
    # his walls: the strokes at this tooth's two contacts
    ymid=(cymed+float(np.nanmedian(inc)))/2.0 if not np.all(np.isnan(inc)) else cymed
    def near_wall(ex):
        c=[w_ for w_ in walls if abs(w_['xc']-ex)<40
           and w_['sl'][0].start-30<=ymid<=w_['sl'][0].stop+30]
        return c
    wl=near_wall(x0); wr=near_wall(x1)
    wall_d=[]
    for side,wset,ex in (('L',wl,x0),('R',wr,x1)):
        if not wset: wall_d.append((side,None,None)); continue
        w_=min(wset,key=lambda w_:abs(w_['xc']-ex))
        xs_,ys_=w_['px']
        wall_d.append((side,float(abs(w_['xc']-ex))*MMPX, len(xs_)))
    joins=[]
    for side,wset,ex,ey in (('L',wl,x0,cerv[0]),('R',wr,x1,cerv[-1]),
                            ('L',wl,x0,inc[0] if not np.all(np.isnan(inc)) else None),
                            ('R',wr,x1,inc[-1] if not np.all(np.isnan(inc)) else None)):
        if ey is None: continue
        if not wset: joins.append((side,None)); continue
        w_=min(wset,key=lambda w_:abs(w_['xc']-ex))
        joins.append((side,float(np.hypot(w_['xc']-ex, min(abs(w_['sl'][0].start-ey),abs(w_['sl'][0].stop-ey))))*MMPX))
    jv=[j[1] for j in joins if j[1] is not None]
    wmm=(x1-x0)*MMPX
    join_ok=(len(jv)>0 and max(jv)<=0.25*wmm)
    join_rows.append(dict(arch=arch,x0=x0,x1=x1,w_mm=round(wmm,1),
                          worst_join=(round(max(jv),2) if jv else None),
                          limit=round(0.25*wmm,2), ok=bool(join_ok),
                          missing=sum(1 for j in joins if j[1] is None)))
    row=dict(arch=arch,x0=x0,x1=x1,w_mm=round((x1-x0)*MMPX,1),
             cerv_mm=(float(np.median(dc))*MMPX if dc is not None else None),
             cerv_worst=(float(np.nanmax(dc))*MMPX if dc is not None else None),
             cerv_all=(float(np.median(dcall))*MMPX if dcall is not None else None),
             cerv_all_worst=(float(np.nanmax(dcall))*MMPX if dcall is not None else None),
             ink_cover=(round(float(ok.mean()),2)),
             inc_mm=(float(np.median(di))*MMPX if di is not None else None),
             inc_worst=(float(np.nanmax(di))*MMPX if di is not None else None),
             wall=wall_d)
    out.append(row)
    # reference polygon with tangent joins, join lengths printed
    if dc is not None or di is not None:
        d.line([(int(cols[j]),int(round(cerv[j]))) for j in range(len(cols))],fill=(0,255,120),width=1)
        if not np.all(np.isnan(m_cerv)):
            d.line([(int(cols[j]),int(round(m_cerv[j]))) for j in range(len(cols))],fill=(255,255,255),width=2)
        if not np.all(np.isnan(m_inc)) and not np.any(np.isnan(m_inc)):
            d.line([(int(cols[j]),int(round(m_inc[j]))) for j in range(len(cols))],fill=(255,150,0),width=2)
        if di is not None and oki.sum()>=0.6*len(cols):
            d.line([(int(cols[j]),int(round(inc[j]))) for j in range(len(cols))],fill=(255,0,255),width=1)

def summ(key,wkey):
    for arch in ('upper','lower'):
        v=[r[key] for r in out if isinstance(r,dict) and r['arch']==arch and r.get(key) is not None]
        vw=[r[wkey] for r in out if isinstance(r,dict) and r['arch']==arch and r.get(wkey) is not None]
        if v:
            print(f'  {arch:5s} {key}: n={len(v)} median {np.median(v):.2f} mm worst tooth {max(vw):.2f} mm')

print(f'{PLATE}: {len(out)} tooth positions from his arcs')
summ('cerv_mm','cerv_worst'); summ('inc_mm','inc_worst')
print('  (cervical measured over his ink columns only; all-column figures for comparison)')
for arch in ('upper','lower'):
    v=[r for r in out if isinstance(r,dict) and r['arch']==arch and r.get('cerv_all') is not None]
    if v:
        print(f'  {arch:5s} all columns: median {np.median([r["cerv_all"] for r in v]):.2f} mm, '
              f'worst tooth {max(r["cerv_all_worst"] for r in v):.2f} mm')
for r in out:
    if not isinstance(r,dict): continue
    c='n/a' if r['cerv_mm'] is None else f"{r['cerv_mm']:.2f}/{r['cerv_worst']:.2f}"
    i='n/a' if r['inc_mm'] is None else f"{r['inc_mm']:.2f}/{r['inc_worst']:.2f}"
    print(f"  {r['arch']:5s} x{r['x0']:4d}-{r['x1']:4d} w {r['w_mm']:4.1f}  cervical {c:11s} incisal {i:11s} walls {r['wall']}")
ok=[j for j in join_rows if j['ok']]
print(f'joins under the 25%-of-width rule: {len(ok)} of {len(join_rows)} teeth')
jv=[j['worst_join'] for j in join_rows if j['worst_join'] is not None]
if jv: print(f'  worst join per tooth: median {np.median(jv):.2f} mm, worst {max(jv):.2f} mm, '
             f'{sum(1 for j in join_rows if j["missing"])} teeth with a missing wall stroke')
for j in join_rows:
    print(f"  {j['arch']:5s} x{j['x0']:4d}-{j['x1']:4d} w {j['w_mm']:4.1f}  worst join {j['worst_join']} "
          f"limit {j['limit']}  {'CLOSES' if j['ok'] else 'WITHHELD'}  missing walls {j['missing']}")
json.dump(dict(segments=[r for r in out], joins=join_rows),open('/tmp/segments-23d3965c.json','w'),indent=1,default=str)
canvas.save('/downloads/segments-23d3965c.png')
print('wrote /downloads/segments-23d3965c.png')
