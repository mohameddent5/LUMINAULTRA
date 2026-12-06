"""Crown band from two measured ends, cervical end by the red-excess derivative with an
anatomical check instead of a level threshold.

Cervical end per column: inside the window set by the PAPER crown-height prior, among rows where
red excess falls steeply, take the steepest one that also passes the anatomy: enamel present just
below it (the crown side) and red excess higher just above it (the gum side). The check is a sign
and a difference, not a threshold on a level, and it removes the lip and skin boundaries that the
bare argmax was picking.
Incisal end: the enamel mask's incisal row per column.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, photo_for, ink_masks, wall_contacts, rep, G
from finder4 import cluster, scale_from, medf
from mask_fix import arch_of
from band3 import prep, incisal_rows, provisional_contacts, contacts_from_band, band_height, hpx_per_span

def cervical_rows_anat(dEX, EXs, em, inc, hpx, upper, lo_f=0.45, hi_f=1.25):
    H,W=dEX.shape; out=np.full(W,np.nan)
    for x in range(W):
        if np.isnan(inc[x]): continue
        i=int(inc[x]); h=float(hpx[x]) if hasattr(hpx,'__len__') else float(hpx)
        if upper: lo=max(2,int(i-hi_f*h)); hi=min(H-4,int(i-lo_f*h))
        else:     lo=max(2,int(i+lo_f*h)); hi=min(H-4,int(i+hi_f*h))
        if hi-lo<10: continue
        seg=dEX[lo:hi,x]
        order=np.argsort(seg)[:20]           # steepest falls first
        best=None
        for k in order:
            y=lo+int(k)
            if upper:
                crown=em[y+2:y+14,x]; gum=EXs[max(0,y-7):y-1,x]; tooth=EXs[y+1:y+8,x]
            else:
                crown=em[max(0,y-13):y-1,x]; gum=EXs[y+1:y+8,x]; tooth=EXs[max(0,y-7):y-1,x]
            if len(gum)<3 or len(tooth)<3: continue
            if crown.sum()<3: continue
            if np.median(gum)-np.median(tooth)<6: continue
            best=y; break
        if best is not None: out[x]=best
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
        prov=[0]+provisional_contacts(em,upper,None)+[W-1]
        spans=[(prov[i],prov[i+1]) for i in range(len(prov)-1) if prov[i+1]-prov[i]>=60]
        hp=hpx_per_span(spans)
        hpx=np.full(W,np.nan)
        for i,(a_,b_) in enumerate(spans): hpx[a_:b_+1]=hp[i]
        hpmed=float(np.nanmedian(hpx)) if np.isfinite(hpx).any() else 0.3*clean.size[1]
        hpx=np.where(np.isnan(hpx),hpmed,hpx)
        cerv=cervical_rows_anat(dEX,EXs,em,inc,hpx,upper)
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
            missed=[round(x) for x in miss]))
        r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {arch:5s} band {r['band_cols']:4d} truth {r['truth']} found {r['found']:2d} matched {r['matched']} inv {r['invented']:2d} "
              f"med {f(r['med'])} worst {f(r['worst'])} | cervical n{r['cerv_n']:4d} {f(r['cerv_med'])}/{f(r['cerv_worst'])}")
    M=sum(r['matched'] for r in rows);T=sum(r['truth'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['invented'] for r in rows)
    med=[r['med'] for r in rows if r['med'] is not None]; cer=[r['cerv_med'] for r in rows if r['cerv_med'] is not None]
    print(f"recall {M}/{T}, reported {F}, invented {I}, contact median {None if not med else round(float(np.median(med)),2)} mm, "
          f"cervical median {None if not cer else round(float(np.median(cer)),2)} mm over {len(cer)} plates")
    json.dump(rows,open('/tmp/band4.json','w'),indent=1)
