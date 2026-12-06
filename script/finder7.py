"""Embrasure contact locator with a grown enamel mask.

The enamel mask is no longer cut on brightness. Seeds are the bright, unsaturated crown
centres; the region grows through any pixel that is a small enough step in brightness
(gradient below a ceiling), unsaturated, and not coral, so it follows connectivity through the
shadowed third of the crown instead of falling off a cliff at a brightness floor.
Locator unchanged: enamel-thickness minimum of the embrasure, enamel on both flanks, positioned
at the narrowest point, darkness as a 0.3 weight only.
Reported per plate: recall against his wall strokes, positional error in mm, and precision
(contacts with no stroke within one tooth width).
"""
import numpy as np, json, os, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import CROWN_MM
from contact_finder import clean_image, wall_contacts, photo_for, rep, truth, G
from finder4 import cluster, scale_from, medf

def grown_enamel(im, gthr=24, smax=115, exmax=30, seed_v=155, seed_s=70, minseed=150):
    rgb=np.asarray(im).astype(float)
    V=rgb.max(axis=2); mn=rgb.min(axis=2); S=(V-mn)/(V+1e-9)
    EX=rgb[...,0]-(rgb[...,1]+rgb[...,2])/2.0
    Vs=ndimage.gaussian_filter(V,1.2)
    gy,gx=np.gradient(Vs)
    gm=np.hypot(gx,gy)
    passable=(gm<gthr)&(S<(smax/255.0))&(EX<exmax)&(V>55)
    seeds=(V>seed_v)&(S<(seed_s/255.0))&(EX<exmax)
    lab,n=ndimage.label(passable)
    if n==0: return np.zeros(V.shape,bool),gm
    keep=np.unique(lab[seeds&passable])
    keep=keep[keep>0]
    if len(keep)==0: return np.zeros(V.shape,bool),gm
    counts=ndimage.sum(passable,lab,keep)
    keep=keep[counts>=minseed]
    return np.isin(lab,keep),gm
def find7(im, **kw):
    W,H=im.size
    em,gm=grown_enamel(im,**kw)
    frac=em.sum(axis=1)/float(W)
    g=np.asarray(im.convert('L')).astype(float)
    rgb=np.asarray(im).astype(float); EX=rgb[...,0]-(rgb[...,1]+rgb[...,2])/2.0
    ex=medf(EX.mean(axis=1),9); v=medf(g.mean(axis=1),9)
    band=None
    for ok in ((frac>=0.30)&(ex<30)&(v>85),(frac>=0.30),(frac>=0.20)):
        best=None;s=None
        for y in range(H):
            if ok[y] and s is None: s=y
            elif not ok[y] and s is not None:
                if best is None or y-s>best[1]-best[0]: best=(s,y)
                s=None
        if s is not None and (best is None or H-s>best[1]-best[0]): best=(s,H)
        if best and best[1]-best[0]>=60: band=best; break
    if not band: return dict(band=None,arches=[],split=None,emfrac=None)
    top,bot=band
    inner=frac[top:bot+1]; split=None
    if len(inner)>80:
        lo=top+int(0.32*len(inner)); hi=top+int(0.68*len(inner))
        y=int(np.argmin(frac[lo:hi]))+lo
        if frac[y]<0.24 and (bot-y)>45 and (y-top)>45: split=y
    arch_list=[(top,split-3),(split+3,bot)] if split else [(top,bot)]
    res=[]
    for (r0,r1) in arch_list:
        h=r1-r0
        if h<45: continue
        thick=medf(em[r0:r1+1,:].sum(axis=0).astype(float),5)
        if np.median(thick)<0.15*h: continue
        rows=np.arange(r0,r1+1); rowmed=np.array([np.median(g[y,:]) for y in rows])
        dark=(g[rows,:]<(rowmed[:,None]-10))
        cands=[]
        for x in range(10,W-10):
            if thick[x]!=thick[x-3:x+4].min(): continue
            lm=thick[max(0,x-55):max(1,x-10)].max(); rm=thick[x+10:x+55].max()
            prom=min(lm,rm)-thick[x]
            if prom<0.06*h: continue
            half=thick[x]+prom/2.0
            wl=wr=0
            for k in range(1,50):
                if x-k<0 or thick[x-k]>half: break
                wl=k
            for k in range(1,50):
                if x+k>=W or thick[x+k]>half: break
                wr=k
            if wl+wr>50: continue
            miss=np.where(~em[r0:r1+1,x])[0]
            okL=okR=0
            for dx in (8,10,12,14,16):
                if x-dx<0 or x+dx>=W: continue
                if len(miss):
                    if em[r0:r1+1,x-dx][miss].mean()>=0.5: okL+=1
                    if em[r0:r1+1,x+dx][miss].mean()>=0.5: okR+=1
            if okL<2 or okR<2: continue
            cd=dark[:,x]; lab,n=ndimage.label(cd)
            runfrac=0.0
            if n:
                sz=ndimage.sum(cd,lab,range(1,n+1)); runfrac=float(sz.max())/h
            cands.append(dict(x=x,prom=float(prom),width=wl+wr,runfrac=runfrac,
                              score=prom/h+0.3*runfrac,thick=float(thick[x])))
        if not cands:
            res.append(dict(y0=r0,y1=r1,contacts=[])); continue
        cands.sort(key=lambda c:-c['score'])
        kept=[]
        for c in cands:
            if all(abs(c['x']-k['x'])>=20 for k in kept): kept.append(c)
        for c in kept:
            win=range(max(0,c['x']-12),min(W,c['x']+13))
            bx=min(win,key=lambda x:thick[x])
            if thick[bx]<=thick[c['x']]: c['x']=int(bx); c['thick']=float(thick[bx])
        kept.sort(key=lambda c:c['x'])
        res.append(dict(y0=r0,y1=r1,contacts=kept))
    return dict(band=[top,bot],split=split,arches=res,emfrac=float(em.mean()))
if __name__=='__main__':
    for kw in ({'gthr':24},{'gthr':18},{'gthr':32}):
        rows=[]; print('--- params',kw)
        for p in rep:
            path='/downloads/'+photo_for(p)
            if not os.path.exists(path): continue
            im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
            t=cluster(wall_contacts(a)); fc=find7(clean,**kw)
            allx=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
            sp=[b-a_ for a_,b in zip(allx[:-1],allx[1:])]
            med_tooth=float(np.median(sp)) if sp else None
            mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from(sp)
            d=[];miss=[];used=set();invented=0
            for c in t:
                if not allx: miss.append(c['x']); continue
                cand=sorted(range(len(allx)),key=lambda j:abs(c['x']-allx[j]))
                j=next((j for j in cand if j not in used),cand[0])
                err=abs(c['x']-allx[j])
                if mmpp and err*mmpp<=6.0: d.append((err,err*mmpp)); used.add(j)
                else: miss.append(c['x'])
            if med_tooth:
                for j,x in enumerate(allx):
                    if j in used: continue
                    if not t or min(abs(x-c['x']) for c in t)>med_tooth: invented+=1
            rows.append(dict(plate=p,mmpx=mmpp,truth_n=len(t),found_n=len(allx),matched=len(d),
                invented=invented,med_mm=None if not d else float(np.median([x[1] for x in d])),
                worst_mm=None if not d else float(max(x[1] for x in d)),
                missed=[round(x) for x in miss],min_tooth=min(sp) if sp else None,
                found=[round(x) for x in allx],band=fc.get('band'),emfrac=fc.get('emfrac')))
            r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
            print(f"{p:10s} band {r['band']} em {None if r['emfrac'] is None else round(r['emfrac'],2)} "
                  f"truth {len(t):2d} found {len(allx):2d} matched {len(d):2d} invented {invented} "
                  f"med {f(r['med_mm']):>5} worst {f(r['worst_mm']):>5} found {r['found']}")
        tot_t=sum(r['truth_n'] for r in rows); tot_m=sum(r['matched'] for r in rows); tot_f=sum(r['found_n'] for r in rows)
        ok=[r['med_mm'] for r in rows if r['med_mm'] is not None]
        if ok: print('params',kw,'recall %d/%d, %d contacts reported, %d invented, median %.2f mm worst %.2f mm'%(
            tot_m,tot_t,tot_f,sum(r['invented'] for r in rows),float(np.median(ok)),
            max(r['worst_mm'] for r in rows if r['worst_mm'] is not None)))
        json.dump(rows,open('/tmp/finder7_%d.json'%kw['gthr'],'w'),indent=1)
