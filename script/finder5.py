"""Contact localisation by the embrasure, on a clean photograph. No ink, no spacing prior.

Measured on his own wall strokes with a photometric crown band: the column is a dark run over
0.0 to 1.0 of the crown height depending on the plate (fails 45% at 5 of 11 measurable
contacts), so darkness locates about half of them and misses the rest. What holds at every one
is the anatomy: enamel immediately on both sides at the same height, and thinnest between them.
So the locator is the enamel-thickness minimum of the embrasure, positioned at its narrowest
point; the dark run is kept only as a supporting weight, never as a requirement.
"""
import numpy as np, json, os, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, wall_contacts, photo_for, rep, truth, G
from finder4 import cluster, scale_from, medf
import cv2

def band_photometric(im):
    W,H=im.size; a=np.asarray(im).astype(float)
    EX=a[...,0]-(a[...,1]+a[...,2])/2.0
    g=np.asarray(im.convert('L')).astype(float)
    ex=medf(EX.mean(axis=1),9); v=medf(g.mean(axis=1),9)
    ok=(ex<30)&(v>85)
    best=None;s=None
    for y in range(H):
        if ok[y] and s is None: s=y
        elif not ok[y] and s is not None:
            if best is None or y-s>best[1]-best[0]: best=(s,y)
            s=None
    if s is not None and (best is None or H-s>best[1]-best[0]): best=(s,H)
    return best
def arches_of(im,band):
    W,H=im.size
    top,bot=band
    em=enamel_mask(im); frac=em.sum(axis=1)/float(W)
    inner=frac[top:bot+1]; split=None
    if len(inner)>80:
        lo=top+int(0.32*len(inner)); hi=top+int(0.68*len(inner))
        y=int(np.argmin(frac[lo:hi]))+lo
        if frac[y]<0.28 and (bot-y)>45 and (y-top)>45: split=y
    return [(top,split-3),(split+3,bot)] if split else [(top,bot)], split
def find5(im):
    W,H=im.size
    b=band_photometric(im)
    if b: b=(max(0,min(b[0],H-1)), max(1,min(b[1],H)))   # a band must never index past the frame
    if not b: return dict(band=None,arches=[],split=None)
    top,bot=b
    em=enamel_mask(im); g=np.asarray(im.convert('L')).astype(float)
    arch_list,split=arches_of(im,b)
    res=[]
    for (r0,r1) in arch_list:
        r0=max(0,min(r0,H-1)); r1=max(r0,min(r1,H-1))   # a band that reaches the bottom row must not index past it
        h=r1-r0
        if h<45: continue
        thick=medf(em[r0:r1+1,:].sum(axis=0).astype(float),5)
        if np.median(thick)<0.2*h: continue
        rows=np.arange(r0,r1+1); rowmed=np.array([np.median(g[y,:]) for y in rows])
        dark=(g[rows,:]<(rowmed[:,None]-12))
        cands=[]
        for x in range(10,W-10):
            if thick[x]!=thick[x-3:x+4].min(): continue
            lm=thick[max(0,x-55):max(1,x-10)].max(); rm=thick[x+10:x+55].max()
            prom=min(lm,rm)-thick[x]
            if prom<0.10*h: continue
            half=thick[x]+prom/2.0
            wl=wr=0
            for k in range(1,50):
                if x-k<0 or thick[x-k]>half: break
                wl=k
            for k in range(1,50):
                if x+k>=W or thick[x+k]>half: break
                wr=k
            if wl+wr>46: continue
            miss=np.where(~em[r0:r1+1,x])[0]
            okL=okR=0
            for dx in (8,10,12,14,16):
                if x-dx<0 or x+dx>=W: continue
                if len(miss):
                    if em[r0:r1+1,x-dx][miss].mean()>=0.55: okL+=1
                    if em[r0:r1+1,x+dx][miss].mean()>=0.55: okR+=1
            if okL<3 or okR<3: continue
            cd=dark[:,x]; lab,n=ndimage.label(cd)
            runfrac=0.0
            if n:
                sz=ndimage.sum(cd,lab,range(1,n+1)); runfrac=float(sz.max())/h
            score=prom/h + 0.3*runfrac
            cands.append(dict(x=x,prom=float(prom),width=wl+wr,runfrac=runfrac,score=score,thick=float(thick[x])))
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
    return dict(band=[top,bot],split=split,arches=res)
if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB')
        clean,a=clean_image(im)
        t=cluster(wall_contacts(a)); fc=find5(clean)
        allx=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
        sp=[b-a_ for a_,b in zip(allx[:-1],allx[1:])]
        mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from(sp)
        d=[];miss=[];used=set()
        for c in t:
            if not allx: miss.append(c['x']); continue
            cand=sorted(range(len(allx)),key=lambda j:abs(c['x']-allx[j]))
            j=next((j for j in cand if j not in used),cand[0])
            err=abs(c['x']-allx[j])
            if mmpp and err*mmpp<=6.0: d.append((err,err*mmpp)); used.add(j)
            else: miss.append(c['x'])
        rows.append(dict(plate=p,mmpx=mmpp,truth_n=len(t),found_n=len(allx),matched=len(d),
            med_mm=None if not d else float(np.median([x[1] for x in d])),
            worst_mm=None if not d else float(max(x[1] for x in d)),
            med_px=None if not d else float(np.median([x[0] for x in d])),
            worst_px=None if not d else float(max(x[0] for x in d)),
            missed=[round(x) for x in miss],unconfirmed=len(allx)-len(used),
            min_tooth=min(sp) if sp else None,found=[round(x) for x in allx],band=fc.get('band')))
        r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} truth {len(t):2d} found {len(allx):2d} matched {len(d):2d} med {f(r['med_mm']):>5}mm "
              f"worst {f(r['worst_mm']):>5}mm missed {len(miss)} unconf {r['unconfirmed']} min tooth {r['min_tooth']} found {r['found']}")
    ok=[r['med_mm'] for r in rows if r['med_mm'] is not None]
    if ok: print('pooled median of per-plate medians %.2f mm over %d plates, worst contact %.2f mm'%(
        float(np.median(ok)),len(ok),max(r['worst_mm'] for r in rows if r['worst_mm'] is not None)))
    json.dump(rows,open('/tmp/finder5.json','w'),indent=1)
