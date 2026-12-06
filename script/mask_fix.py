"""Mask correction in the right direction, with the anatomy named rather than top and bottom.

His cyan is the cervical end, his red the incisal end; which of them is the mask's top depends on
the arch, so the table is split by arch first (cyan above red = upper arch). The incisal end of
the brightness mask is proven, so it is frozen. The cervical end is the one that is wrong, and the
correction moves it toward the crown to the strongest red-excess step, which is the coral-to-enamel
margin; on these plates the brightness mask is over-inclusive at the cervical end, so the fix is
to pull it in, not to extend it.
"""
import numpy as np, sys, json, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from finder4 import medf
def arch_of(cyan,red):
    cy=np.where(cyan.any(axis=1))[0]; ry=np.where(red.any(axis=1))[0]
    if len(cy)==0 or len(ry)==0: return None
    return 'upper' if np.median(cy)<np.median(ry) else 'lower'
def fix_cervical(im, upper, smooth=1.5, maxfrac=0.45):
    a=np.asarray(im).astype(float)
    V=a.max(axis=2); EX=a[...,0]-(a[...,1]+a[...,2])/2.0
    EXs=ndimage.gaussian_filter(EX,smooth)
    core=enamel_mask(im); H,W=V.shape
    out=core.copy(); moved=[];fails=0
    for x in range(W):
        ys=np.where(core[:,x])[0]
        if len(ys)<5: continue
        t0,b0=int(ys.min()),int(ys.max()); h=b0-t0
        if h<10: continue
        if upper:   # cervical end is the top: pull it down to the margin
            lo=t0+2; hi=min(b0-5,int(t0+maxfrac*h))
            if hi-lo<4: continue
            sig=np.abs(np.diff(EXs[lo:hi+1,x]))
            if len(sig)==0: continue
            t1=lo+int(np.argmax(sig))+1
            out[t0:t1,x]=False
            moved.append(t1-t0)
        else:       # cervical end is the bottom: pull it up to the margin
            lo=max(t0+5,int(b0-maxfrac*h)); hi=b0-2
            if hi-lo<4: continue
            sig=np.abs(np.diff(EXs[lo:hi+1,x]))
            if len(sig)==0: continue
            b1=lo+int(np.argmax(sig))+1
            out[b1+1:b0+1,x]=False
            moved.append(b0-b1)
    return out, np.array(moved) if moved else np.array([0]), fails
if __name__=='__main__':
    from contact_finder import clean_image, photo_for, ink_masks, rep, G
    def mmpx_of(p):
        if p in G: return float(G[p]['mm_per_px_from_central'])
        est=[]
        for r in rep.get(p,{}).get('rows',[]):
            k=min(max(int(r.get('cls') or 2),1),5); w=r['x1']-r['x0']
            if w>40: est.append(CROWN_MM[k][2]/w)
        return float(np.median(est)) if est else 0.05
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a)
        arch=arch_of(cyan,red); mmpp=mmpx_of(p)
        def score(em,label):
            cer=[];inc=[]
            for x in range(em.shape[1]):
                ys=np.where(em[:,x])[0]
                if len(ys)==0: continue
                cs=np.where(cyan[:,x])[0]; rs=np.where(red[:,x])[0]
                if len(cs): cer.append(abs((ys.min() if arch=='upper' else ys.max())-np.median(cs))*mmpp)
                if len(rs): inc.append(abs((ys.max() if arch=='upper' else ys.min())-np.median(rs))*mmpp)
            return dict(label=label,n_cer=len(cer),n_inc=len(inc),
                        cer_med=None if not cer else float(np.median(cer)),
                        cer_worst=None if not cer else float(max(cer)),
                        inc_med=None if not inc else float(np.median(inc)),
                        inc_worst=None if not inc else float(max(inc)))
        base=enamel_mask(clean)
        fixed,moved,fails=fix_cervical(clean,arch=='upper') if arch else (base,np.array([0]),0)
        r=dict(plate=p,arch=arch,mmpx=round(mmpp,4),moved_cols=int((moved>0).sum()),
               move_med_px=float(np.median(moved)),move_worst_px=float(moved.max()),
               before=score(base,'brightness'),after=score(fixed,'corrected'))
        rows.append(r)
        f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {str(arch):5s} mm/px {r['mmpx']} moved {r['moved_cols']} cols med {r['move_med_px']:.0f} worst {r['move_worst_px']:.0f} px | "
              f"cervical {f(r['before']['cer_med'])}/{f(r['before']['cer_worst'])} -> {f(r['after']['cer_med'])}/{f(r['after']['cer_worst'])} | "
              f"incisal {f(r['before']['inc_med'])}/{f(r['before']['inc_worst'])} -> {f(r['after']['inc_med'])}/{f(r['after']['inc_worst'])}")
    json.dump(rows,open('/tmp/mask_fix.json','w'),indent=1)
