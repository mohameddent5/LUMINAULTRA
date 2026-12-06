"""Specular margin where the gloss is patchy: density instead of a contiguous run.

Measured: specular pixels are present on every plate (1145 to 1250 of 1280 columns on the wide
ones) but the longest contiguous vertical run per column has a median of 3 to 6 px and a 90th
percentile of 9 to 19, so a run-length gate of 17 to 24 px was what blinded five plates, not the
level. The margin is therefore taken from specular density in a sliding vertical window, which is
what a patchy highlight actually gives, with every threshold a percentile of that plate's enamel.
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
from band9 import plate_specular

def density_candidates(spec, em, inc, upper, win_frac=0.12, dens=None, pct=65):
    H,W=spec.shape
    med_h=float(np.median([np.ptp(np.where(em[:,x])[0]) for x in range(0,W,25) if em[:,x].any()]))
    win=max(15,int(win_frac*med_h))
    kern=np.ones(win)/win
    dens_map=np.apply_along_axis(lambda c: np.convolve(c.astype(float),kern,mode='same'),0,spec)
    if dens is None:
        dens=float(np.percentile(dens_map, pct))
    cand=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(inc[x]): continue
        col=dens_map[:,x]
        rows=np.arange(H)
        if upper: rows=rows[(rows<inc[x]-4)]
        else: rows=rows[(rows>inc[x]+4)]
        if len(rows)<win: continue
        good=rows[col[rows]>=dens]
        if len(good)<win: continue
        cand[x]=good.min() if upper else good.max()
    return cand,win,med_h,dens

if __name__=='__main__':
    for dens in (55,65,75):
        rows=[]; print('--- density percentile',dens)
        for p in rep:
            path='/downloads/'+photo_for(p)
            if not os.path.exists(path): continue
            im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
            cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
            if arch is None: continue
            upper=arch=='upper'
            m=plate_specular(clean); em=m['em']
            inc=incisal_rows(em,upper); W=clean.size[0]
            cand,win,med_h,dth=density_candidates(m['spec'],em,inc,upper,dens=None,pct=dens)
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
                             cerv=None if not cer else float(np.median(cer)),cerv_worst=None if not cer else float(max(cer))))
            print(f"  {p:10s} cand {offered:4d} kept {kept:4d} found {len(cnt):2d} matched {len(d)} inv {inv:2d} "
                  f"med {None if not d else round(float(np.median(d)),2)} | cervical n{len(cer):4d} "
                  f"{None if not cer else round(float(np.median(cer)),2)}/{None if not cer else round(float(max(cer)),2)}")
        pl=sum(1 for r in rows if r['offered']>0)
        M=sum(r['matched'] for r in rows);T=sum(r['truth'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['inv'] for r in rows)
        med=[r['med'] for r in rows if r['med'] is not None];cer=[r['cerv'] for r in rows if r['cerv'] is not None]
        print(f"dens {dens}: plates {pl}/{len(rows)}, recall {M}/{T}, reported {F}, invented {I}, contact median "
              f"{None if not med else round(float(np.median(med)),2)}, cervical median {None if not cer else round(float(np.median(cer)),2)} over {len(cer)}")
