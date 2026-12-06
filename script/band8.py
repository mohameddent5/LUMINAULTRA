"""Cervical end from texture alone: enamel is smooth, gum is textured.

Per column, walking from the incisal edge toward the gum, the margin is where local texture rises
above the column's own enamel level (a fraction of its own median, so no absolute level). The
candidates are then fitted as one scalloped curve across the arch with off-curve columns rejected.
Specular was measured unreliable across plates and is not used here.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask
from contact_finder import clean_image, photo_for, ink_masks, wall_contacts, rep, G
from finder4 import cluster, scale_from
from mask_fix import arch_of
from band3 import prep, incisal_rows, contacts_from_band, band_height
from band7 import scallop_curve

def texture_candidates(im, inc, upper, win=7, frac=1.8, run=12):
    a=np.asarray(im).astype(float); V=a.max(axis=2)
    mu=ndimage.uniform_filter(V,win); mu2=ndimage.uniform_filter(V*V,win)
    tex=ndimage.gaussian_filter(np.sqrt(np.maximum(0.0,mu2-mu*mu)),1.0)
    H,W=tex.shape; cand=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(inc[x]): continue
        i=int(inc[x])
        if upper:
            rows=np.arange(max(2,i-3),2,-1)
        else:
            rows=np.arange(min(H-3,i+3),H-2)
        if len(rows)<30: continue
        t=tex[rows,x]
        lvl=float(np.median(t[:max(10,len(t)//4)]))    # enamel level at the incisal end of the column
        thr=lvl*frac
        run_=0; found=None
        for k in range(len(rows)):
            if t[k]<=thr: run_+=1
            else:
                if run_>=run: found=rows[k]; break
                run_=0
        if found is not None: cand[x]=found
    return cand

if __name__=='__main__':
    for frac in (1.6,2.0,2.5):
        rows=[]; print('--- frac',frac)
        for p in rep:
            path='/downloads/'+photo_for(p)
            if not os.path.exists(path): continue
            im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
            cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
            if arch is None: continue
            upper=arch=='upper'
            em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
            cand=texture_candidates(clean,inc,upper,frac=frac)
            curve,kept,offered=scallop_curve(cand,W)
            hh=band_height(curve,inc,upper); cnt=contacts_from_band(hh)
            t=cluster(wall_contacts(a))
            sp=[b-a_ for a_,b in zip(cnt[:-1],cnt[1:])]
            mmpp=float(G[p]['mm_per_px_from_central']) if p in G else (scale_from(sp) or 0.04)
            d=[];used=set()
            for c in t:
                if not cnt: continue
                cs=sorted(range(len(cnt)),key=lambda j:abs(c['x']-cnt[j]))
                j=next((j for j in cs if j not in used),cs[0])
                err=abs(c['x']-cnt[j])
                if mmpp and err*mmpp<=6.0: d.append(err*mmpp); used.add(j)
            med_tooth=float(np.median(sp)) if sp else None
            inv=0
            if med_tooth:
                for j,x in enumerate(cnt):
                    if j in used: continue
                    if not t or min(abs(x-c['x']) for c in t)>med_tooth: inv+=1
            cer=[]
            for x in range(W):
                cs=np.where(cyan[:,x])[0]
                if len(cs)==0 or np.isnan(curve[x]): continue
                cer.append(abs(curve[x]-np.median(cs))*mmpp)
            rows.append(dict(plate=p,offered=offered,kept=kept,found=len(cnt),truth=len(t),matched=len(d),inv=inv,
                             med=None if not d else float(np.median(d)),cerv_n=len(cer),
                             cerv=None if not cer else float(np.median(cer))))
            print(f"  {p:10s} cand {offered:4d} kept {kept:4d} found {len(cnt):2d} matched {len(d)} inv {inv:2d} "
                  f"med {None if not d else round(float(np.median(d)),2)} cerv n{len(cer)} {None if not cer else round(float(np.median(cer)),2)}")
        pl=sum(1 for r in rows if r['offered']>0)
        M=sum(r['matched'] for r in rows);T=sum(r['truth'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['inv'] for r in rows)
        med=[r['med'] for r in rows if r['med'] is not None];cer=[r['cerv'] for r in rows if r['cerv'] is not None]
        print(f"frac {frac}: plates with candidates {pl}/{len(rows)}, recall {M}/{T}, reported {F}, invented {I}, "
              f"median {None if not med else round(float(np.median(med)),2)}, cervical {None if not cer else round(float(np.median(cer)),2)} over {len(cer)}")
