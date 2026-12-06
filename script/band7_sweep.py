import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, ink_masks, wall_contacts, rep, G
from enamel_band import enamel_mask
from finder4 import cluster, scale_from
from mask_fix import arch_of
from band3 import prep, incisal_rows, contacts_from_band, band_height
from band7 import scallop_curve

def maps2(im, dv=4, smax=0.28, vmin=135, texmax=14.0):
    a=np.asarray(im).astype(float)
    V=a.max(axis=2); mn=a.min(axis=2); S=(V-mn)/(V+1e-9)
    Vsm=ndimage.gaussian_filter(V,3.0)
    spec=(V>Vsm+dv)&(S<smax)&(V>vmin)
    mu=ndimage.uniform_filter(V,7); mu2=ndimage.uniform_filter(V*V,7)
    tex=np.sqrt(np.maximum(0.0,mu2-mu*mu))
    return spec,tex

def cands(spec,tex,inc,upper,minrun=18,texmax=14.0):
    H,W=spec.shape; cand=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(inc[x]): continue
        col=spec[:,x]&(tex[:,x]<texmax)
        lab,n=ndimage.label(col)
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

variants=[('strict',dict(dv=4,smax=0.28,vmin=135,texmax=14.0)),
          ('loose',dict(dv=2,smax=0.40,vmin=105,texmax=20.0)),
          ('mid',dict(dv=3,smax=0.35,vmin=120,texmax=17.0))]
for name,kw in variants:
    rows=[];print('---',name,kw)
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if arch is None: continue
        upper=arch=='upper'
        spec,tex=maps2(clean,**kw)
        em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
        cand=cands(spec,tex,inc,upper,texmax=kw['texmax'])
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
        rows.append(dict(plate=p,spec=offered,kept=kept,found=len(cnt),truth=len(t),matched=len(d),inv=inv,
                         med=None if not d else float(np.median(d)),cerv_n=len(cer),
                         cerv=None if not cer else float(np.median(cer))))
        print(f"  {p:10s} spec {offered:4d} kept {kept:4d} found {len(cnt):2d} matched {len(d)} inv {inv:2d} "
              f"med {None if not d else round(float(np.median(d)),2)} cerv n{len(cer)} {None if not cer else round(float(np.median(cer)),2)}")
    plates=sum(1 for r in rows if r['spec']>0)
    M=sum(r['matched'] for r in rows);T=sum(r['truth'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['inv'] for r in rows)
    med=[r['med'] for r in rows if r['med'] is not None];cer=[r['cerv'] for r in rows if r['cerv'] is not None]
    print(f"{name}: plates with specular {plates}/{len(rows)}, recall {M}/{T}, reported {F}, invented {I}, "
          f"median {None if not med else round(float(np.median(med)),2)}, cervical {None if not cer else round(float(np.median(cer)),2)} over {len(cer)}")
