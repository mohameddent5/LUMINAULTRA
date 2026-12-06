"""Crown band with the gingival margin found by gloss and texture, not by red excess.

Enamel is glossy and smooth; gum is matte and textured. Two maps:
  specular  locally bright, low saturation, brighter than its own neighbourhood (the flash on enamel)
  texture   local standard deviation of brightness over a small window (high on gum)
The candidate margin in a column is the end of the specular enamel run on the gum side. Candidates
are then fitted as one scalloped curve across the arch, rejecting columns whose candidate departs
from the curve by more than the scallop amplitude, so the rejection is a shape with a name rather
than a smoothness penalty. No window, no level threshold on red excess.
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

def maps(im):
    a=np.asarray(im).astype(float)
    V=a.max(axis=2); mn=a.min(axis=2); S=(V-mn)/(V+1e-9)
    Vsm=ndimage.gaussian_filter(V,3.0)
    spec=(V>Vsm+4)&(S<0.28)&(V>135)
    mu=ndimage.uniform_filter(V,7); mu2=ndimage.uniform_filter(V*V,7)
    tex=np.sqrt(np.maximum(0.0,mu2-mu*mu))
    return V,Vsm,S,spec,tex

def candidates(spec, tex, inc, upper, minrun=18, texmax=14.0):
    H,W=spec.shape; cand=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(inc[x]): continue
        col=spec[:,x]&(tex[:,x]<texmax)
        lab,n=ndimage.label(col)
        if n==0: continue
        best=None
        for i in range(1,n+1):
            ys=np.where(lab==i)[0]
            if len(ys)<minrun: continue
            if upper:
                if ys.max()>inc[x]: continue
                if best is None or ys.min()>best[0]: best=(ys.min(),len(ys))
            else:
                if ys.min()<inc[x]: continue
                if best is None or ys.max()<best[0]: best=(ys.max(),len(ys))
        if best: cand[x]=best[0]
    return cand

def scallop_curve(cand, W, tol_frac=0.18):
    """Quadratic through the candidates, rejecting columns off the curve by more than a scallop."""
    ok=~np.isnan(cand)
    if ok.sum()<50: return np.full(W,np.nan),0,0
    xs=np.arange(W)
    co=np.polyfit(xs[ok],cand[ok],2)
    fit=np.polyval(co,xs)
    amp=max(6.0,tol_frac*float(np.nanmedian(np.abs(cand[ok]-fit[ok])))*6)
    keep=ok&(np.abs(cand-fit)<=amp)
    if keep.sum()<40: return fit,0,int(ok.sum())
    co=np.polyfit(xs[keep],cand[keep],2)
    fit=np.polyval(co,xs)
    return fit,int(keep.sum()),int(ok.sum())

if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if arch is None: continue
        upper=arch=='upper'
        V,Vsm,S,spec,tex=maps(clean)
        em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
        cand=candidates(spec,tex,inc,upper)
        curve,kept,offered=scallop_curve(cand,W)
        hh=band_height(curve,inc,upper)
        cnt=contacts_from_band(hh)
        t=cluster(wall_contacts(a))
        sp=[b-a_ for a_,b in zip(cnt[:-1],cnt[1:])]
        mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from(sp)
        d=[];used=set();miss=[]
        for c in t:
            if not cnt: miss.append(c['x']); continue
            cands=sorted(range(len(cnt)),key=lambda j:abs(c['x']-cnt[j]))
            j=next((j for j in cands if j not in used),cands[0])
            err=abs(c['x']-cnt[j])
            if mmpp and err*mmpp<=6.0: d.append(err*mmpp); used.add(j)
            else: miss.append(c['x'])
        med_tooth=float(np.median(sp)) if sp else None
        inv=0
        if med_tooth:
            for j,x in enumerate(cnt):
                if j in used: continue
                if not t or min(abs(x-c['x']) for c in t)>med_tooth: inv+=1
        cer=[];cc=0
        for x in range(W):
            cs=np.where(cyan[:,x])[0]
            if len(cs)==0 or np.isnan(curve[x]): continue
            cc+=1; cer.append(abs(curve[x]-np.median(cs))*mmpp)
        rows.append(dict(plate=p,arch=arch,spec_cols=offered,curve_kept=kept,band_cols=int((~np.isnan(hh)).sum()),
            truth=len(t),found=len(cnt),matched=len(d),invented=inv,
            med=None if not d else float(np.median(d)),worst=None if not d else float(max(d)),
            cerv_n=cc,cerv_med=None if not cer else float(np.median(cer)),
            cerv_worst=None if not cer else float(max(cer)),missed=[round(x) for x in miss]))
        r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {arch:5s} spec cols {r['spec_cols']:4d} kept {r['curve_kept']:4d} band {r['band_cols']:4d} | "
              f"truth {r['truth']} found {r['found']:2d} matched {r['matched']} inv {r['invented']:2d} med {f(r['med'])} worst {f(r['worst'])} | "
              f"cervical n{r['cerv_n']:4d} {f(r['cerv_med'])}/{f(r['cerv_worst'])}")
    M=sum(r['matched'] for r in rows);T=sum(r['truth'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['invented'] for r in rows)
    med=[r['med'] for r in rows if r['med'] is not None]; cer=[r['cerv_med'] for r in rows if r['cerv_med'] is not None]
    print(f"recall {M}/{T}, reported {F}, invented {I}, contact median {None if not med else round(float(np.median(med)),2)} mm, "
          f"cervical median {None if not cer else round(float(np.median(cer)),2)} mm over {len(cer)} plates")
    json.dump(rows,open('/tmp/band7.json','w'),indent=1)
