"""Crown band from the two measured ends, then contacts on the band's width profile.

Band top/bottom are not from the mask. The cervical end is the red-excess transition per column
(the route that measured 0.24 mm against his cyan arcs across 20 teeth); the incisal end is the
enamel mask's incisal row per column (0.03 to 0.04 mm over a thousand columns). The mask supplies
only the sides, where it has enamel. The contact is a valley in the band's height across the arch.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, photo_for, ink_masks, wall_contacts, rep, G
from finder4 import cluster, scale_from, medf
from mask_fix import arch_of

def otsu(v,lo,hi):
    v=v[np.isfinite(v)]
    if len(v)<50: return (lo+hi)/2.0
    hist,edges=np.histogram(v,bins=64); c=(edges[:-1]+edges[1:])/2.0
    best=-1; thr=float(np.median(v))
    for k in range(1,len(hist)-1):
        w0=hist[:k].sum(); w1=hist[k:].sum()
        if w0==0 or w1==0: continue
        m0=(hist[:k]*c[:k]).sum()/w0; m1=(hist[k:]*c[k:]).sum()/w1
        vv=w0*w1*(m0-m1)**2
        if vv>best: best=vv; thr=float(c[k])
    return float(min(hi,max(lo,thr)))

def cervical_row(EX, V, upper, thr):
    """Red-excess transition per column: leaving the coral gum for enamel."""
    H,W=EX.shape
    row=np.full(W,np.nan)
    for x in range(W):
        col=EX[:,x]; run=0
        rng=range(1,H-1) if upper else range(H-2,0,-1)
        for y in rng:
            if col[y]<thr and V[y,x]>110:
                run+=1
                if run>=5:
                    prev=col[y-6:y-2] if upper else col[y+2:y+7]
                    if len(prev) and np.median(prev)>thr+8:
                        row[x]=y-run+1 if upper else y+run-1
                        break
                    run=0
            else: run=0
    return row

def band_and_contacts(im, arch=None):
    W,H=im.size
    rgb=np.asarray(im).astype(float)
    EX=rgb[...,0]-(rgb[...,1]+rgb[...,2])/2.0
    V=rgb.max(axis=2)
    em=enamel_mask(im)
    if arch is None:
        cyan,blue,red,pen=ink_masks(rgb)
        arch=arch_of(cyan,red)
    if arch is None: return None
    upper = arch=='upper'
    thr=otsu(EX.ravel(),10.0,45.0)
    cerv=cervical_row(EX,V,upper,thr)
    inc=np.full(W,np.nan)
    for x in range(W):
        ys=np.where(em[:,x])[0]
        if len(ys): inc[x]=ys.max() if upper else ys.min()
    height=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(cerv[x]) or np.isnan(inc[x]): continue
        a,b=(cerv[x],inc[x]) if upper else (inc[x],cerv[x])
        if b-a>=8: height[x]=b-a
    return dict(arch=arch,thr=thr,cerv=cerv,inc=inc,height=height,em=em,upper=upper)

def contacts_from(height):
    W=len(height); h=height.copy()
    ok=~np.isnan(h)
    if ok.sum()<50: return []
    med=np.nanmedian(h)
    prof=medf(np.where(ok,h,med),9)
    cands=[]
    for x in range(12,W-12):
        if not ok[x]: continue
        if prof[x]!=prof[x-4:x+5].min(): continue
        lm=prof[max(0,x-60):max(1,x-10)].max(); rm=prof[x+10:x+60].max()
        prom=min(lm,rm)-prof[x]
        if prom<0.12*med: continue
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
        bx=min(win,key=lambda x: prof[x] if ok[x] else 1e9)
        c['x']=int(bx); c['h']=float(prof[bx])
    kept.sort(key=lambda c:c['x'])
    return kept

if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        t=cluster(wall_contacts(a))
        arch=arch_of(*(lambda m:(m[0],m[2]))(ink_masks(a)))
        r=band_and_contacts(clean, arch)
        if r is None:
            print(p,'no arch'); continue
        # band height quality against his ink at his contacts
        cnt=contacts_from(r['height'])
        allx=[c['x'] for c in cnt]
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
        # band height at his contacts vs elsewhere: did the band get the full crown?
        hh=[r['height'][int(c['x'])] for c in t if not np.isnan(r['height'][int(c['x'])])]
        rows.append(dict(plate=p,arch=r['arch'],thr=round(r['thr'],1),found=len(allx),truth=len(t),
            matched=len(d),invented=inv,med_mm=None if not d else float(np.median(d)),
            worst_mm=None if not d else float(max(d)),missed=[round(x) for x in miss],
            band_at_contacts=None if not hh else float(np.median(hh)),found_x=allx))
        rr=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {rr['arch']:5s} thr {rr['thr']:5.1f} truth {rr['truth']} found {rr['found']} matched {rr['matched']} "
              f"invented {rr['invented']} med {f(rr['med_mm'])} worst {f(rr['worst_mm'])} band h at contacts {rr['band_at_contacts']}")
    T=sum(x['truth'] for x in rows);M=sum(x['matched'] for x in rows);F=sum(x['found'] for x in rows);I=sum(x['invented'] for x in rows)
    ok=[x['med_mm'] for x in rows if x['med_mm'] is not None]
    print(f'totals recall {M}/{T}, reported {F}, invented {I}, precision {F-I}/{F}, median of plate medians '
          f'{None if not ok else round(float(np.median(ok)),2)} mm, worst {None if not ok else round(max(x["worst_mm"] for x in rows if x["worst_mm"] is not None),2)} mm')
    json.dump(rows,open('/tmp/band_ends.json','w'),indent=1)
