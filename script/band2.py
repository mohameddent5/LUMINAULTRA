"""Crown band from the two measured ends, window-free cervical search.

Incisal end: the enamel mask's incisal row per column (0.03 to 0.04 mm over a thousand columns).
Cervical end: scanning outward from the incisal edge, the first sustained rise in red excess with
a fall of at least 8 behind it, threshold fitted to that column's own red excess. No global coral
threshold, which was what failed: the plate-wide red excess has a median of 26 and no single value
separates gum from enamel.
Then the contact is a valley in the band's height across the arch.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, photo_for, ink_masks, wall_contacts, rep, G
from finder4 import cluster, scale_from, medf
from mask_fix import arch_of
from band_ends import otsu

def cervical_from_incisal(EX, inc, upper):
    H,W=EX.shape
    row=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(inc[x]): continue
        i=int(inc[x])
        span=(max(2,i-int(0.95*H)), i-6) if upper else (i+6, min(H-3,i+int(0.95*H)))
        lo,hi=span
        if hi-lo<20: continue
        seg=EX[lo:hi,x]
        thr=otsu(seg,10.0,45.0)
        rng=range(hi-1,lo,-1) if upper else range(lo,hi)
        for y in rng:
            if upper:
                out=EX[y:min(H,y+5),x]; inn=EX[max(0,y-6):y,x]
            else:
                out=EX[max(0,y-4):y+1,x]; inn=EX[y+1:min(H,y+7),x]
            if len(out)<3 or len(inn)<3: continue
            if np.median(out)>thr and np.median(inn)<thr-8:
                row[x]=y
                break
    return row

def build(im, arch):
    W,H=im.size
    rgb=np.asarray(im).astype(float)
    EX=rgb[...,0]-(rgb[...,1]+rgb[...,2])/2.0
    em=enamel_mask(im); upper=arch=='upper'
    inc=np.full(W,np.nan)
    for x in range(W):
        ys=np.where(em[:,x])[0]
        if len(ys): inc[x]=ys.max() if upper else ys.min()
    cerv=cervical_from_incisal(EX,inc,upper)
    h=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(cerv[x]) or np.isnan(inc[x]): continue
        a,b=(cerv[x],inc[x]) if upper else (inc[x],cerv[x])
        if b-a>=10: h[x]=b-a
    return dict(inc=inc,cerv=cerv,height=h,upper=upper,em=em)

def contacts_from(height):
    W=len(height); ok=~np.isnan(height)
    if ok.sum()<60: return []
    med=float(np.nanmedian(height))
    prof=medf(np.where(ok,height,med),9)
    cands=[]
    for x in range(12,W-12):
        if not ok[x]: continue
        if prof[x]!=prof[x-4:x+5].min(): continue
        lm=prof[max(0,x-60):max(1,x-10)].max(); rm=prof[x+10:x+60].max()
        prom=min(lm,rm)-prof[x]
        if prom<0.10*med: continue
        half=prof[x]+prom/2.0
        wl=wr=0
        for k in range(1,60):
            if x-k<0 or prof[x-k]>half: break
            wl=k
        for k in range(1,60):
            if x+k>=W or prof[x+k]>half: break
            wr=k
        if wl+wr>70: continue
        cands.append(dict(x=x,prom=float(prom),width=wl+wr,h=float(prof[x])))
    cands.sort(key=lambda c:-c['prom'])
    kept=[]
    for c in cands:
        if all(abs(c['x']-k['x'])>=22 for k in kept): kept.append(c)
    for c in kept:
        win=range(max(0,c['x']-10),min(W,c['x']+11))
        bx=min([x for x in win if ok[x]] or [c['x']],key=lambda x:prof[x])
        c['x']=int(bx); c['h']=float(prof[bx])
    kept.sort(key=lambda c:c['x'])
    return kept

if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if arch is None: print(p,'no arch'); continue
        t=cluster(wall_contacts(a))
        bd=build(clean,arch)
        # cervical end quality against his cyan
        cer=[];ccols=0
        for x in range(clean.size[0]):
            cs=np.where(cyan[:,x])[0]
            if len(cs)==0 or np.isnan(bd['cerv'][x]): continue
            ccols+=1; cer.append(abs(bd['cerv'][x]-np.median(cs)))
        cnt=contacts_from(bd['height']); allx=[c['x'] for c in cnt]
        sp=[b-a_ for a_,b in zip(allx[:-1],allx[1:])]
        mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from(sp)
        d=[];used=set();miss=[]
        for c in t:
            if not allx: miss.append(c['x']); continue
            cand=sorted(range(len(allx)),key=lambda j:abs(c['x']-allx[j]))
            j=next((j for j in cand if j not in used),cand[0])
            err=abs(c['x']-allx[j])
            if mmpp and err*mmpp<=6.0: d.append(err*mmpp); used.add(j)
            else: miss.append(c['x'])
        med_tooth=float(np.median(sp)) if sp else None
        inv=0
        if med_tooth:
            for j,x in enumerate(allx):
                if j in used: continue
                if not t or min(abs(x-c['x']) for c in t)>med_tooth: inv+=1
        band_cols=int((~np.isnan(bd['height'])).sum())
        rows.append(dict(plate=p,arch=arch,mmpx=mmpp,band_cols=band_cols,
            band_med_h=None if np.isnan(np.nanmedian(bd['height'])) else float(np.nanmedian(bd['height'])),
            cerv_cols=ccols,cerv_med=None if not cer else float(np.median(cer))*mmpp,
            cerv_worst=None if not cer else float(max(cer))*mmpp,
            truth=len(t),found=len(allx),matched=len(d),invented=inv,
            med_mm=None if not d else float(np.median(d)),worst_mm=None if not d else float(max(d)),
            missed=[round(x) for x in miss],found_x=allx))
        r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {arch:5s} band {band_cols:4d} cols h~{r['band_med_h']} | cervical n{r['cerv_cols']:4d} {f(r['cerv_med'])}/{f(r['cerv_worst'])} mm | "
              f"truth {r['truth']} found {r['found']} matched {r['matched']} invented {r['invented']} med {f(r['med_mm'])} worst {f(r['worst_mm'])}")
    T=sum(x['truth'] for x in rows);M=sum(x['matched'] for x in rows);F=sum(x['found'] for x in rows);I=sum(x['invented'] for x in rows)
    ok=[x['med_mm'] for x in rows if x['med_mm'] is not None]
    cc=[x['cerv_med'] for x in rows if x['cerv_med'] is not None]
    print(f'totals recall {M}/{T}, reported {F}, invented {I}, precision {F-I}/{F}; contact median {None if not ok else round(float(np.median(ok)),2)} mm '
          f'worst {None if not ok else round(max(x["worst_mm"] for x in rows if x["worst_mm"] is not None),2)}; cervical median {None if not cc else round(float(np.median(cc)),2)} mm')
    json.dump(rows,open('/tmp/band2.json','w'),indent=1)
