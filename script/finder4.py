"""Contact localisation from the embrasure on a clean photograph. No ink, no spacing prior.

Measured fact from the plates: an interproximal contact is not a dark line. At his own wall
strokes the column is barely darker than its neighbours (a dark run of 0.01 to 0.14 of the
crown height), so a darkness test cannot find contacts. What does hold at every one of his
strokes is the anatomy: enamel is present immediately on both sides at the same height, and the
enamel is thinnest between them. So the contact is the local minimum of enamel thickness
across the crown, with enamel on both flanks, located at the narrowest point of the embrasure.
"""
import numpy as np, json, os, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import ink_masks, clean_image, wall_contacts, photo_for, rep, truth, G
import cv2

def medf(v,k):
    p=k//2
    return np.array([np.median(np.pad(v,(p,p),mode='edge')[j:j+k]) for j in range(len(v))])
def crown_band(im):
    W,H=im.size
    a=np.asarray(im).astype(float)
    EX=a[...,0]-(a[...,1]+a[...,2])/2.0
    em=enamel_mask(im)
    frac=em.sum(axis=1)/float(W)
    exrow=medf(EX.mean(axis=1),9)
    ok=(frac>=0.30)&(exrow<28)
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
def find4(im,dbg=None):
    W,H=im.size
    b=crown_band(im)
    if not b: return dict(band=None,arches=[],split=None)
    top,bot=b
    em=enamel_mask(im)
    arch_list,split=arches_of(im,b)
    res=[]
    for (r0,r1) in arch_list:
        h=r1-r0
        if h<45: continue
        thick=em[r0:r1+1,:].sum(axis=0).astype(float)     # enamel rows per column
        prof=medf(thick,5)
        if np.median(prof)<0.25*h: continue
        cands=[]
        for x in range(10,W-10):
            if prof[x]!=prof[x-3:x+4].min(): continue
            lm=prof[max(0,x-55):max(1,x-10)].max(); rm=prof[x+10:x+55].max()
            prom=min(lm,rm)-prof[x]
            if prom<0.18*h: continue
            half=prof[x]+prom/2.0
            wl=0
            for k in range(1,45):
                if x-k<0 or prof[x-k]>half: break
                wl=k
            wr=0
            for k in range(1,45):
                if x+k>=W or prof[x+k]>half: break
                wr=k
            if wl+wr>40: continue                       # a wide embrasure gap is a shadow, not a contact
            # enamel on both sides at the same height, over the rows missing at the contact
            miss=np.where(~em[r0:r1+1,x])[0]
            okL=okR=0
            for dx in (8,10,12,14):
                if x-dx<0 or x+dx>=W: continue
                if len(miss):
                    sl=miss
                    if em[r0:r1+1,x-dx][sl].mean()>=0.6: okL+=1
                    if em[r0:r1+1,x+dx][sl].mean()>=0.6: okR+=1
            if okL<3 or okR<3: continue
            cands.append(dict(x=x,prom=float(prom),width=wl+wr,thick=float(prof[x])))
        if not cands:
            res.append(dict(y0=r0,y1=r1,contacts=[])); continue
        cands.sort(key=lambda c:-c['prom'])
        kept=[]
        for c in cands:
            if all(abs(c['x']-k['x'])>=20 for k in kept): kept.append(c)
        for c in kept:                                   # narrowest point of the embrasure
            win=range(max(0,c['x']-12),min(W,c['x']+13))
            best=min(win,key=lambda x:prof[x])
            if prof[best]<=prof[c['x']]: c['x']=int(best); c['thick']=float(prof[best])
        kept.sort(key=lambda c:c['x'])
        res.append(dict(y0=r0,y1=r1,contacts=kept))
    return dict(band=[top,bot],split=split,arches=res)
def cluster(t):
    if len(t)<2: return t
    seps=[b['x']-a['x'] for a,b in zip(t[:-1],t[1:])]
    med=float(np.median(seps)); cl=[[t[0]]]
    for b,d in zip(t[1:],seps):
        if d<0.55*med: cl[-1].append(b)
        else: cl.append([b])
    return [dict(x=float(np.mean([c['x'] for c in g]))) for g in cl]
def scale_from(spans):
    w=np.array(sorted(spans,reverse=True),float)
    if len(w)<2: return None
    cls=[1,1,2,2,3,3,3,3,3,3]
    return float(np.median([CROWN_MM[cls[min(i,len(cls)-1)]][2]/s for i,s in enumerate(w)]))
if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB')
        clean,a=clean_image(im)
        t=cluster(wall_contacts(a)); fc=find4(clean)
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
    json.dump(rows,open('/tmp/finder4.json','w'),indent=1)
