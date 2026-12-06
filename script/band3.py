"""Crown band from two measured ends, no threshold anywhere.

Incisal end: the enamel mask's incisal row per column (0.03-0.04 mm over a thousand columns).
Cervical end: the row of maximum negative derivative of red excess along the column, smoothed,
inside a window set by the PAPER crown-height prior. No level test: the margin is where red excess
changes fastest, not where it crosses a number, and thresholds 18/25/32/45 returning zero columns
was the wrong instrument rather than a tuning failure.
Then the contact is a valley in the band's height across the arch.

Two passes. The provisional pass exists only to place windows, so a provisional span that is 20 or
30 percent wrong cannot propagate: the window comes from the paper prior, not from the span. The
provisional spans are NOT load-bearing and must never be reported as measurements.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, photo_for, ink_masks, wall_contacts, rep, G
from finder4 import cluster, scale_from, medf
from mask_fix import arch_of

def prep(im):
    rgb=np.asarray(im).astype(float)
    EX=rgb[...,0]-(rgb[...,1]+rgb[...,2])/2.0
    EXs=ndimage.gaussian_filter(EX,2.0)
    dEX=np.gradient(EXs,axis=0)          # +ve = red excess increasing downward
    em=enamel_mask(im)
    return EX,EXs,dEX,em

def incisal_rows(em, upper):
    W=em.shape[1]; inc=np.full(W,np.nan)
    for x in range(W):
        ys=np.where(em[:,x])[0]
        if len(ys): inc[x]=ys.max() if upper else ys.min()
    return inc

def cervical_rows(dEX, inc, hpx, upper, frac_lo=0.30, frac_hi=1.50):
    """Row of steepest fall in red excess (the coral-to-enamel margin) inside the paper window."""
    H,W=dEX.shape; out=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(inc[x]): continue
        i=int(inc[x]); h=float(hpx[x]) if hasattr(hpx,'__len__') else float(hpx)
        if upper:
            lo=max(2,int(i-frac_hi*h)); hi=min(H-2,int(i-frac_lo*h))
        else:
            lo=max(2,int(i+frac_lo*h)); hi=min(H-2,int(i+frac_hi*h))
        if hi-lo<10: continue
        seg=dEX[lo:hi,x]
        out[x]=lo+int(np.argmin(seg))
    return out

def provisional_contacts(em, upper, med_w):
    thick=em.sum(axis=0).astype(float)
    prof=medf(thick,25)
    cands=[]
    for x in range(30,len(prof)-30):
        if prof[x]!=prof[x-10:x+11].min(): continue
        lm=prof[max(0,x-90):max(1,x-20)].max(); rm=prof[x+20:x+90].max()
        prom=min(lm,rm)-prof[x]
        if prom<0.05*max(1.0,np.median(prof)): continue
        cands.append((x,float(prom)))
    cands.sort(key=lambda c:-c[1])
    kept=[]
    for c in cands:
        if all(abs(c[0]-k[0])>=40 for k in kept): kept.append(c)
    kept.sort()
    return [c[0] for c in kept]

def contacts_from_band(height):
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
        cands.append(dict(x=x,prom=float(prom),width=wl+wr))
    cands.sort(key=lambda c:-c['prom'])
    kept=[]
    for c in cands:
        if all(abs(c['x']-k['x'])>=22 for k in kept): kept.append(c)
    for c in kept:
        win=[x for x in range(max(0,c['x']-10),min(W,c['x']+11)) if ok[x]]
        if win:
            bx=min(win,key=lambda x:prof[x]); c['x']=int(bx)
    kept.sort(key=lambda c:c['x'])
    return [c['x'] for c in kept]

def band_height(cerv, inc, upper):
    W=len(inc); h=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(cerv[x]) or np.isnan(inc[x]): continue
        a,b=(cerv[x],inc[x]) if upper else (inc[x],cerv[x])
        if b-a>=10: h[x]=b-a
    return h

def hpx_per_span(spans):
    """Paper crown height in px per span: apparent width x crown-height/width ratio by class."""
    widths=[b-a for a,b in spans]
    order=np.argsort(-np.array(widths,float)) if widths else []
    out={}
    for rank,i in enumerate(order):
        k=1 if rank<2 else 2 if rank<4 else 3 if rank<6 else 4
        hmm,sdmm,wmm=CROWN_MM[k]
        out[i]=widths[i]*(hmm/wmm)
    return out

if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if arch is None: print(p,'no arch'); continue
        upper=arch=='upper'
        EX,EXs,dEX,em=prep(clean)
        inc=incisal_rows(em,upper)
        W=clean.size[0]
        prov=provisional_contacts(em,upper,None)
        prov=[0]+prov+[W-1]
        spans=[(prov[i],prov[i+1]) for i in range(len(prov)-1) if prov[i+1]-prov[i]>=60]
        hp=hpx_per_span(spans)
        # pass 1: cervical row per column using the paper window of the span it falls in
        hpx=np.full(W,np.nan)
        for i,(a_,b_) in enumerate(spans):
            hpx[a_:b_+1]=hp[i]
        hpmed=float(np.nanmedian(hpx)) if np.isfinite(hpx).any() else 0.3*clean.size[1]
        hpx=np.where(np.isnan(hpx),hpmed,hpx)
        cerv1=cervical_rows(dEX,inc,hpx,upper)
        h1=band_height(cerv1,inc,upper)
        c1=contacts_from_band(h1)
        # pass 2: refined spans from pass 1 contacts, cervical re-measured in the refined windows
        spans2=[(c1[i],c1[i+1]) for i in range(len(c1)-1) if c1[i+1]-c1[i]>=60]
        hp2=hpx_per_span(spans2)
        hpx2=np.full(W,np.nan)
        for i,(a_,b_) in enumerate(spans2): hpx2[a_:b_+1]=hp2[i]
        hpx2=np.where(np.isnan(hpx2),hpmed,hpx2)
        cerv2=cervical_rows(dEX,inc,hpx2,upper)
        h2=band_height(cerv2,inc,upper)
        c2=contacts_from_band(h2)
        # score both passes against his wall strokes
        t=cluster(wall_contacts(a))
        def score(cnt, cerv):
            allx=cnt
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
            cer=[];cc=0
            for x in range(W):
                cs=np.where(cyan[:,x])[0]
                if len(cs)==0 or np.isnan(cerv[x]): continue
                cc+=1; cer.append(abs(cerv[x]-np.median(cs)))
            return dict(mmpp=mmpp,found=len(allx),matched=len(d),invented=inv,missed=[round(x) for x in miss],
                        med=None if not d else float(np.median(d)),worst=None if not d else float(max(d)),
                        cerv_n=cc,cerv_med=None if not cer else float(np.median(cer))*mmpp,
                        cerv_worst=None if not cer else float(max(cer))*mmpp,found_x=allx)
        s1=score(c1,cerv1); s2=score(c2,cerv2)
        rows.append(dict(plate=p,arch=arch,prov_spans=len(spans),refined_spans=len(spans2),
                         band_cols1=int((~np.isnan(h1)).sum()),band_cols2=int((~np.isnan(h2)).sum()),
                         truth=len(t),pass1=s1,pass2=s2))
        f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {arch:5s} truth {len(t)} | pass1 band {rows[-1]['band_cols1']:4d} found {s1['found']:2d} matched {s1['matched']} inv {s1['invented']} med {f(s1['med'])} | "
              f"pass2 band {rows[-1]['band_cols2']:4d} found {s2['found']:2d} matched {s2['matched']} inv {s2['invented']} med {f(s2['med'])} | "
              f"cervical p1 {f(s1['cerv_med'])} n{s1['cerv_n']} -> p2 {f(s2['cerv_med'])} n{s2['cerv_n']}")
    json.dump(rows,open('/tmp/band3.json','w'),indent=1)
    for k in ('pass1','pass2'):
        M=sum(r[k]['matched'] for r in rows); T=sum(r['truth'] for r in rows)
        F=sum(r[k]['found'] for r in rows); I=sum(r[k]['invented'] for r in rows)
        med=[r[k]['med'] for r in rows if r[k]['med'] is not None]
        cer=[r[k]['cerv_med'] for r in rows if r[k]['cerv_med'] is not None]
        print(f"{k}: recall {M}/{T}, reported {F}, invented {I}, contact median {None if not med else round(float(np.median(med)),2)} mm, "
              f"cervical median {None if not cer else round(float(np.median(cer)),2)} mm over {len(cer)} plates")
