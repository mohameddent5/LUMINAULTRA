"""Contiguity, stopped by the gum's own red excess, per column.

The contiguous enamel run reproduces the crown height, but its top edge climbs into gum on the
columns where the mask's brightness merges enamel and gum. Gum is redder than enamel, so the run is
stopped where the column's own red excess rises above that column's enamel level by three times its
own enamel spread, sustained for three rows. Per column, no global level, no window, and the level
comes from the column's own incisal third, which is certainly enamel. Contiguity still decides the
height; red excess only decides where contiguity ends.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, photo_for, ink_masks, rep, G
from finder4 import scale_from
from finder5 import find5
from band3 import incisal_rows

def ex_map(clean):
    a=np.asarray(clean).astype(float)
    return a[...,0]-(a[...,1]+a[...,2])/2.0

def run_height(em,EX,inc,x0,x1,upper,k=3.0,sustain=3,skip=8,level_lo=15,level_hi=70):
    H,W=em.shape; out=[]
    step=-1 if upper else 1
    for x in range(x0,x1+1):
        if np.isnan(inc[x]): continue
        e=int(inc[x])
        lv=[EX[e+step*j,x] for j in range(level_lo,level_hi) if 0<=e+step*j<H]
        if len(lv)<20: out.append(np.nan); continue
        lvl=float(np.median(lv)); mad=float(np.median(np.abs(np.array(lv)-lvl)))*1.4826
        thr=lvl+k*max(mad,1.5)
        y=e+step*skip; y0=y; over=0; hit=False
        while 0<=y<H:
            if EX[y,x]>thr:
                over+=1
                if over>=sustain: hit=True; break
            else:
                over=0; y0=y
            y+=step
        out.append(abs(y0-e) if hit else abs((H-1 if upper else 0)-e))
    return out

if __name__=='__main__':
    D=json.load(open('/tmp/final_inv.json'))
    print('plate      span        width    contig  +red-stop  paper   diff(contig)  diff(stop)')
    for r in D:
        p=r['plate']
        if not r['teeth'] or 'w_px' not in r['teeth'][0]: continue
        im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); clean,a=clean_image(im)
        em=enamel_mask(clean); EX=ex_map(clean)
        cyan,blue,red,pen=ink_masks(a)
        g=np.asarray(clean.convert('L')).astype(float); H,W=em.shape
        cols=[x for x in range(W) if em[:,x].any()]
        up_end=np.array([np.where(em[:,x])[0].max() for x in cols],float)
        lo_end=np.array([np.where(em[:,x])[0].min() for x in cols],float)
        def band(end,step):
            v=[]
            for x,e in zip(cols,end):
                ys=[int(e+step*k) for k in range(15,60,5)]; ys=[y for y in ys if 0<=y<H]
                if ys: v.append(np.mean([g[y,x] for y in ys]))
            return float(np.mean(v)) if v else np.nan
        upper=True if (np.isnan(band(lo_end,1)-band(lo_end,-1)) or band(up_end,-1)-band(up_end,+1)>band(lo_end,1)-band(lo_end,-1)) else False
        inc=incisal_rows(em,upper)
        for t in r['teeth']:
            if 'w_px' not in t: continue
            x0,x1=t['x0'],t['x1']
            rs=run_height(em,EX,inc,x0,x1,upper)
            rs=np.array(rs,float); stop=float(np.nanmedian(rs)) if np.isfinite(rs).any() else np.nan
            cont=t['contig_px']; der=t['derived_px']; sp=t['spread_px']
            print(f"{p:10s} x{x0}-{x1:4d} {t['w_px']:5d}px  {cont:6.0f}  {stop:8.0f}  {der:6.0f}   {der-cont:+7.1f}      {der-stop:+7.1f}"
                  + ('   FLAG(stop)' if abs(der-stop)>sp else ''))
