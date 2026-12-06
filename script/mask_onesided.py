"""One-sided mask: the brightness mask's bottom is frozen, its top is extended upward.

The bottom is proven (1 to 2 px against his red stroke over a thousand columns), so nothing here
touches it. The top walks up from the core top through enamel with a lower brightness floor and
stops on the strongest gradient in a bounded window. A column whose top has to move by more than
a third of its crown height is a top failure, reported rather than smoothed over.
"""
import numpy as np, sys, json, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from finder4 import medf
def onesided(im, vfloor=80, smax=115, exmax=30, smooth=1.5, maxfrac=1.0/3.0):
    a=np.asarray(im).astype(float)
    V=a.max(axis=2); mn=a.min(axis=2); S=(V-mn)/(V+1e-9)
    EX=a[...,0]-(a[...,1]+a[...,2])/2.0
    Vs=ndimage.gaussian_filter(V,smooth); EXs=ndimage.gaussian_filter(EX,smooth)
    core=enamel_mask(im)
    H,W=V.shape
    out=np.zeros((H,W),bool)
    ext=[];fails=0
    for x in range(W):
        ys=np.where(core[:,x])[0]
        if len(ys)<5: continue
        t0,b0=int(ys.min()),int(ys.max())
        h=b0-t0
        if h<10: continue
        walk=(V[:,x]>vfloor)&(S[:,x]<(smax/255.0))&(EX[:,x]<exmax)
        lo=max(2,int(t0-min(2.0*h,0.6*H)))
        t1=t0
        for y in range(t0,lo,-1):
            if not walk[y]: break
            t1=y
        # stop on the strongest gradient inside the walked span
        if t1<t0:
            seg=slice(max(2,t1-2),t0+1)
            sig=np.abs(np.diff(EXs[seg,x]))+0.5*np.abs(np.diff(Vs[seg,x]))
            if len(sig):
                t1=max(2,t1-2)+int(np.argmax(sig))+1
        move=t0-t1
        if move>maxfrac*h:
            fails+=1; t1=t0; move=0
        ext.append(move)
        out[t1:b0+1,x]=True
    return out, np.array(ext), fails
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
        em,ext,fails=onesided(clean)
        mmpp=mmpx_of(p)
        tops=[];bots=[];px_t=[];px_b=[]
        for x in range(em.shape[1]):
            ys=np.where(em[:,x])[0]
            if len(ys)==0: continue
            cs=np.where(cyan[:,x])[0]; rs=np.where(red[:,x])[0]
            if len(cs): tops.append(abs(ys.min()-np.median(cs))*mmpp); px_t.append(abs(ys.min()-np.median(cs)))
            if len(rs): bots.append(abs(ys.max()-np.median(rs))*mmpp); px_b.append(abs(ys.max()-np.median(rs)))
        r=dict(plate=p,mmpx=round(mmpp,4),cols=int((ext>0).sum()),cols_total=len(ext),
               ext_med_px=None if not len(ext) else float(np.median(ext)),
               ext_worst_px=None if not len(ext) else float(ext.max()),top_fails=fails,
               n_top=len(tops),n_bot=len(bots),
               top_med=None if not tops else float(np.median(tops)),
               top_worst=None if not tops else float(max(tops)),
               bot_med=None if not bots else float(np.median(bots)),
               bot_worst=None if not bots else float(max(bots)))
        rows.append(r)
        f=lambda v:'n/a' if v is None else f'{v:.2f}'
        print(f"{p:10s} extended {r['cols']}/{r['cols_total']} cols, median move {r['ext_med_px']} px, worst {r['ext_worst_px']} px, "
              f"top fails {fails} | top n{r['n_top']} med {f(r['top_med'])} worst {f(r['top_worst'])} | "
              f"bottom n{r['n_bot']} med {f(r['bot_med'])} worst {f(r['bot_worst'])}")
    tt=[r['top_med'] for r in rows if r['top_med'] is not None]
    bb=[r['bot_med'] for r in rows if r['bot_med'] is not None]
    print('pooled top median %.2f over %d plates | bottom median %.2f over %d'%(
        float(np.median(tt)),len(tt),float(np.median(bb)),len(bb)))
    json.dump(rows,open('/tmp/mask_onesided.json','w'),indent=1)
