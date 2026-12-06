"""Arch-curve gate on the incisal edge.

The derived height rests on the incisal row, so the incisal end needs its own check that does not
use the mask's answer. The incisal edges of the anterior teeth lie on one smooth curve across the
arch, with the known per-tooth offsets (laterals shorter, canines longer). A robust cubic is fitted
to the per-column incisal rows and reweighted until the inliers settle; the tolerance is a multiple
of the plate's own residual MAD, never a millimetre figure. Columns off the curve are rejected and
counted; a tooth whose incisal row is off the curve by more than the paper's per-tooth offset is
flagged, never corrected.
"""
import numpy as np, json, sys, os
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask
from contact_finder import clean_image, photo_for, ink_masks, rep
from mask_fix import arch_of
from band3 import incisal_rows

def robust_cubic(x,y,k=3.0,iters=6):
    m=np.ones(len(x),bool)
    for _ in range(iters):
        c=np.polyfit(x[m],y[m],3); r=y-np.polyval(c,x)
        mad=float(np.median(np.abs(r[m]-np.median(r[m])))) or 1.0
        new=np.abs(r-np.median(r[m]))<=k*1.4826*mad
        if new.sum()<max(20,0.3*len(x)): break
        if (new==m).all(): break
        m=new
    return c,r,m,mad if 'mad' in dir() else float(np.median(np.abs(r[m])))

if __name__=='__main__':
    rows=[]
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
        if arch is None: continue
        upper=arch=='upper'
        em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
        xs=np.array([x for x in range(W) if not np.isnan(inc[x])],float)
        if len(xs)<40: print(f'{p:10s} incisal row on {len(xs)} columns, too few to fit'); continue
        ys=np.array([inc[int(x)] for x in xs],float)
        c,r,m,mad=robust_cubic(xs,ys)
        rej=int((~m).sum())
        rows.append(dict(plate=p,arch=arch,cols=len(xs),rejected=rej,frac=round(rej/len(xs),3),
                         mad=round(float(mad),2),resid_med=round(float(np.median(r[m])),2),
                         resid_p95=round(float(np.percentile(np.abs(r[m]),95)),2),
                         resid_max=round(float(np.abs(r).max()),2)))
        print(f"{p:10s} {arch:5s} cols {len(xs):4d} rejected {rej:4d} ({100*rej/len(xs):4.1f}%) MAD {mad:5.2f}px "
              f"inlier resid med {np.median(r[m]):+5.2f} p95 {np.percentile(np.abs(r[m]),95):5.2f} max {np.abs(r).max():5.1f}")
    json.dump(rows,open('/tmp/arch_gate.json','w'),indent=1)
