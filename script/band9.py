"""Specular margin, normalised per plate.

Every threshold is a percentile of that plate's own enamel core, never a number: brightness over
135 is a statement about one exposure. The highlight test is "brighter than this plate's enamel by
a margin", the saturation ceiling and the texture ceiling come from the same distribution, and the
run length is a fraction of crown height. Gap closing along the column so a patchy highlight still
forms a run. If a plate has no specular columns after this, it was lit diffusely and its cervical
end is reported unmeasured rather than filled in by another operator.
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

def plate_specular(im, dv_pct=88, s_pct=80, tex_pct=85, run_frac=0.05, close=5):
    a=np.asarray(im).astype(float)
    V=a.max(axis=2); mn=a.min(axis=2); S=(V-mn)/(V+1e-9)
    em=enamel_mask(im)
    core=ndimage.binary_erosion(em,np.ones((7,7)))
    if core.sum()<500: core=em
    Vsm=ndimage.gaussian_filter(V,3.0)
    mu=ndimage.uniform_filter(V,7); mu2=ndimage.uniform_filter(V*V,7)
    tex=np.sqrt(np.maximum(0.0,mu2-mu*mu))
    dv=float(np.percentile((V-Vsm)[core],dv_pct))
    sth=float(np.percentile(S[core],s_pct))
    tth=float(np.percentile(tex[core],tex_pct))
    spec=(V-Vsm>dv)&(S<sth)&(tex<tth)
    return dict(spec=spec,tex=tex,dv=dv,sth=sth,tth=tth,em=em)

def candidates(spec, em, inc, upper, run_frac=0.05):
    H,W=spec.shape; cand=np.full(W,np.nan)
    med_h=float(np.median([np.ptp(np.where(em[:,x])[0]) for x in range(0,W,25) if em[:,x].any()])) if em.any() else 0.2*H
    minrun=max(8,int(run_frac*med_h))
    for x in range(W):
        if np.isnan(inc[x]): continue
        col=ndimage.binary_closing(spec[:,x],np.ones(5))
        lab,n=ndimage.label(col)
        best=None
        for i in range(1,n+1):
            ys=np.where(lab==i)[0]
            if len(ys)<minrun: continue
            if upper:
                if ys.max()>inc[x]: continue
                if best is None or ys.min()>best: best=ys.min()
            else:
                if ys.min()<inc[x]: continue
                if best is None or ys.max()<best: best=ys.max()
        if best is not None: cand[x]=best
    return cand,minrun

if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if arch is None: continue
        upper=arch=='upper'
        m=plate_specular(clean); em=m['em']
        inc=incisal_rows(em,upper); W=clean.size[0]
        cand,minrun=candidates(m['spec'],em,inc,upper)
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
        rows.append(dict(plate=p,arch=arch,dv=round(m['dv'],1),sth=round(m['sth'],2),tth=round(m['tth'],1),
            minrun=minrun,spec_cols=offered,kept=kept,found=len(cnt),truth=len(t),matched=len(d),inv=inv,
            med=None if not d else float(np.median(d)),cerv_n=len(cer),
            cerv=None if not cer else float(np.median(cer)),cerv_worst=None if not cer else float(max(cer))))
        r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {arch:5s} dv {r['dv']:5.1f} S<{r['sth']:.2f} tex<{r['tth']:4.1f} run>={r['minrun']:3d} | spec {r['spec_cols']:4d} kept {r['kept']:4d} "
              f"found {r['found']:2d} matched {r['matched']} inv {r['inv']:2d} med {f(r['med'])} | cervical n{r['cerv_n']:4d} {f(r['cerv'])}/{f(r['cerv_worst'])}")
    pl=sum(1 for r in rows if r['spec_cols']>0)
    M=sum(r['matched'] for r in rows);T=sum(r['truth'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['inv'] for r in rows)
    med=[r['med'] for r in rows if r['med'] is not None];cer=[r['cerv'] for r in rows if r['cerv'] is not None]
    print(f"plates with specular {pl}/{len(rows)}, recall {M}/{T}, reported {F}, invented {I}, contact median "
          f"{None if not med else round(float(np.median(med)),2)}, cervical median {None if not cer else round(float(np.median(cer)),2)} over {len(cer)}")
    json.dump(rows,open('/tmp/band9.json','w'),indent=1)
