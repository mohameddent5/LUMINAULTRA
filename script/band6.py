"""Cervical end as a continuous curve across the arch, not a per-column decision.

The per-column operator kept landing on lip and shadow boundaries because each column decides
alone. The cervical line is one continuous curve across the arch, so it is fitted as one: every
column offers its steepest red-excess falls as candidate points, and the curve is the quadratic
with the most agreement from columns spread along the arch. No window, no level threshold.
Then the band runs from that curve to the enamel mask's incisal row, and contacts are valleys in
the band height.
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

def curve_cervical(dEX, inc, upper, tol=7.0, iters=600, seed=0):
    H,W=dEX.shape
    cands=[]
    for x in range(W):
        if np.isnan(inc[x]): continue
        col=dEX[:,x]
        i=int(inc[x])
        # candidates anywhere in the column, but on the gum side of the incisal row
        rows=np.arange(3,H-3)
        if upper: rows=rows[rows<i-8]
        else: rows=rows[rows>i+8]
        if len(rows)<20: continue
        seg=col[rows]
        # local minima of the derivative (steepest falls), keep the four strongest
        idx=np.argsort(seg)[:4]
        for k in idx:
            if seg[k] < -1.0: cands.append((x,float(rows[k]),float(-seg[k])))
    if len(cands)<40: return np.full(W,np.nan)
    P=np.array([(c[0],c[1]) for c in cands],float); S=np.array([c[2] for c in cands],float)
    rng=np.random.default_rng(seed)
    best=None
    for _ in range(iters):
        pick=rng.choice(len(P),3,replace=False)
        xs=P[pick,0]
        if xs.max()-xs.min() < 0.35*W: continue
        try: co=np.polyfit(P[pick,0],P[pick,1],2)
        except Exception: continue
        resid=np.abs(np.polyval(co,P[:,0])-P[:,1])
        inl=resid<tol
        # score: number of distinct columns in agreement, weighted by strength
        cols=np.unique(P[inl,0].astype(int))
        sc=len(cols)+0.01*float(S[inl].sum())
        if best is None or sc>best[0]: best=(sc,co,len(cols))
    if best is None: return np.full(W,np.nan)
    xs=np.arange(W)
    return np.polyval(best[1],xs)

if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if arch is None: continue
        upper=arch=='upper'
        EX,EXs,dEX,em=prep(clean)
        inc=incisal_rows(em,upper); W=clean.size[0]
        cerv=curve_cervical(dEX,inc,upper)
        hh=band_height(cerv,inc,upper)
        cnt=contacts_from_band(hh)
        t=cluster(wall_contacts(a))
        sp=[b-a_ for a_,b in zip(cnt[:-1],cnt[1:])]
        mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from(sp)
        d=[];used=set();miss=[]
        for c in t:
            if not cnt: miss.append(c['x']); continue
            cand=sorted(range(len(cnt)),key=lambda j:abs(c['x']-cnt[j]))
            j=next((j for j in cand if j not in used),cand[0])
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
            if len(cs)==0 or np.isnan(cerv[x]): continue
            cc+=1; cer.append(abs(cerv[x]-np.median(cs))*mmpp)
        rows.append(dict(plate=p,arch=arch,band_cols=int((~np.isnan(hh)).sum()),truth=len(t),found=len(cnt),
            matched=len(d),invented=inv,med=None if not d else float(np.median(d)),
            worst=None if not d else float(max(d)),cerv_n=cc,
            cerv_med=None if not cer else float(np.median(cer)),cerv_worst=None if not cer else float(max(cer)),
            missed=[round(x) for x in miss],found_x=cnt))
        r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {arch:5s} band {r['band_cols']:4d} truth {r['truth']} found {r['found']:2d} matched {r['matched']} inv {r['invented']:2d} "
              f"med {f(r['med'])} worst {f(r['worst'])} | cervical n{r['cerv_n']:4d} {f(r['cerv_med'])}/{f(r['cerv_worst'])}")
    M=sum(r['matched'] for r in rows);T=sum(r['truth'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['invented'] for r in rows)
    med=[r['med'] for r in rows if r['med'] is not None]; cer=[r['cerv_med'] for r in rows if r['cerv_med'] is not None]
    print(f"recall {M}/{T}, reported {F}, invented {I}, contact median {None if not med else round(float(np.median(med)),2)} mm, "
          f"cervical median {None if not cer else round(float(np.median(cer)),2)} mm over {len(cer)} plates")
    json.dump(rows,open('/tmp/band6.json','w'),indent=1)
