"""Cervical correction gated on the plate's own photometry: pull the mask's cervical end toward
the crown only where the row just outside it is coral (red excess above 25), which is the case the
correction exists for. Where the mask already ends on the margin the gate leaves it alone."""
import numpy as np, sys, json, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from mask_fix import arch_of
from enamel_band import CROWN_MM as _CM
from contact_finder import G as _G, rep as _rep
def mmpx_of(p):
    if p in _G: return float(_G[p]['mm_per_px_from_central'])
    est=[]
    for r in _rep.get(p,{}).get('rows',[]):
        k=min(max(int(r.get('cls') or 2),1),5); w=r['x1']-r['x0']
        if w>40: est.append(_CM[k][2]/w)
    return float(np.median(est)) if est else 0.05
def fix_gated(im, upper, gate=25.0, smooth=1.5, maxfrac=0.45):
    a=np.asarray(im).astype(float)
    V=a.max(axis=2); EX=a[...,0]-(a[...,1]+a[...,2])/2.0
    EXs=ndimage.gaussian_filter(EX,smooth)
    core=enamel_mask(im); H,W=V.shape
    out=core.copy(); moved=[]
    for x in range(W):
        ys=np.where(core[:,x])[0]
        if len(ys)<5: continue
        t0,b0=int(ys.min()),int(ys.max()); h=b0-t0
        if h<10: continue
        if upper:
            outside=EXs[max(0,t0-4):max(1,t0),x]
            if len(outside)==0 or np.median(outside)<gate: continue
            lo=t0+2; hi=min(b0-5,int(t0+maxfrac*h))
            if hi-lo<4: continue
            sig=np.abs(np.diff(EXs[lo:hi+1,x]))
            if len(sig)==0: continue
            t1=lo+int(np.argmax(sig))+1
            out[t0:t1,x]=False; moved.append(t1-t0)
        else:
            outside=EXs[min(H-1,b0+1):min(H,b0+5),x]
            if len(outside)==0 or np.median(outside)<gate: continue
            lo=max(t0+5,int(b0-maxfrac*h)); hi=b0-2
            if hi-lo<4: continue
            sig=np.abs(np.diff(EXs[lo:hi+1,x]))
            if len(sig)==0: continue
            b1=lo+int(np.argmax(sig))+1
            out[b1+1:b0+1,x]=False; moved.append(b0-b1)
    return out, (np.array(moved) if moved else np.array([0]))
if __name__=='__main__':
    from contact_finder import clean_image, photo_for, ink_masks, rep
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if not arch: continue
        mmpp=mmpx_of(p)
        def score(em):
            cer=[];inc=[]
            for x in range(em.shape[1]):
                ys=np.where(em[:,x])[0]
                if len(ys)==0: continue
                cs=np.where(cyan[:,x])[0]; rs=np.where(red[:,x])[0]
                if len(cs): cer.append(abs((ys.min() if arch=='upper' else ys.max())-np.median(cs))*mmpp)
                if len(rs): inc.append(abs((ys.max() if arch=='upper' else ys.min())-np.median(rs))*mmpp)
            return (len(cer),None if not cer else float(np.median(cer)),None if not cer else float(max(cer)),
                    len(inc),None if not inc else float(np.median(inc)),None if not inc else float(max(inc)))
        base=enamel_mask(clean); g,moved=fix_gated(clean,arch=='upper')
        b=score(base); f=score(g)
        rows.append(dict(plate=p,arch=arch,moved_cols=int((moved>0).sum()),move_med_px=float(np.median(moved)),
            before=dict(n_cer=b[0],cer_med=b[1],cer_worst=b[2],n_inc=b[3],inc_med=b[4],inc_worst=b[5]),
            after=dict(n_cer=f[0],cer_med=f[1],cer_worst=f[2],n_inc=f[3],inc_med=f[4],inc_worst=f[5])))
        ff=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} {arch:5s} gated moves {rows[-1]['moved_cols']:4d} cols | cervical n{b[0]:4d} {ff(b[1])}/{ff(b[2])} -> n{f[0]:4d} {ff(f[1])}/{ff(f[2])} | incisal n{b[3]:4d} {ff(b[4])}/{ff(b[5])} -> {ff(f[4])}/{ff(f[5])}")
    ce=[r['after']['cer_med'] for r in rows if r['after']['cer_med'] is not None]
    cb=[r['before']['cer_med'] for r in rows if r['before']['cer_med'] is not None]
    print('pooled cervical median: brightness %.2f -> gated %.2f over %d plates'%(
        float(np.median(cb)),float(np.median(ce)),len(ce)))
    json.dump(rows,open('/tmp/mask_fix2.json','w'),indent=1)
