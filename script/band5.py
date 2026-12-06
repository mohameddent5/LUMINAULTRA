"""Crown band from two measured ends, cervical end by the steepest fall of red excess inside the
mask's own column extent.

The mask's cervical end over-includes (it takes in lit gum), so the true margin is always inside
the mask's own column span. That makes the mask a superset window rather than a measurement: the
cervical end is the row of steepest fall of red excess between the mask's top and its incisal row.
No paper prior, no level threshold, and the window cannot reach the lip because the mask stops
before it.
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

def cervical_in_mask(dEX, em, inc, upper):
    H,W=dEX.shape; out=np.full(W,np.nan)
    for x in range(W):
        ys=np.where(em[:,x])[0]
        if len(ys)<10 or np.isnan(inc[x]): continue
        t0,b0=int(ys.min()),int(ys.max())
        if upper: lo,hi=t0+2,min(b0-6,int(inc[x])-4)
        else:     lo,hi=max(t0+6,int(inc[x])+4),b0-2
        if hi-lo<12: continue
        seg=dEX[lo:hi,x]
        out[x]=lo+int(np.argmin(seg))
    return out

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
        cerv=cervical_in_mask(dEX,em,inc,upper)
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
    json.dump(rows,open('/tmp/band5.json','w'),indent=1)
