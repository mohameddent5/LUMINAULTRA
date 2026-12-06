import os
"""Cervical line by the steepest saturation rise, per column, no absolute threshold.

Per column walk apically from the incisal row, build the saturation profile, smooth it over 5 rows,
and take the row of maximum positive rise inside the plausible band (0.35 to 0.95 of the tooth's
own height above the incisal edge). Reported as photo-minus-drawn; positive means the photograph's
line is coronal of the drawn one, i.e. the drawn margin is too apical and the height is inflated.
"""
import json,sys,numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from render_tooth import chain
from contact_finder import clean_image, photo_for
D=json.load(open('/tmp/final_inv.json'))
def cervical(A,x0,x1,inc,upper,lo,hi):
    H,W,_=A.shape
    sat=(A.max(2)-A.min(2))/np.maximum(A.max(2),1)
    out=np.full(x1-x0+1,np.nan); step=-1 if upper else 1
    for j,x in enumerate(range(x0,x1+1)):
        y=int(inc[x]) if np.isfinite(inc[x]) else None
        if y is None: continue
        n=min(hi+10,H-abs(y)-2)
        prof=np.array([sat[min(max(y+step*k,0),H-1),x] for k in range(n)])
        k=np.ones(5)/5.0
        sm=np.convolve(prof,k,mode='same')
        d=np.diff(sm)
        a,b=int(lo),int(min(hi,len(d)-2))
        if b-a<20: continue
        i=a+int(np.argmax(d[a:b]))
        out[j]=y+step*i
    return out
for p in sys.argv[1:]:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB')
    clean,a=clean_image(im); A=np.asarray(clean).astype(float)
    R=chain(clean,p)
    row=[r for r in D if r['plate']==p][0]; mm=row['mmpp']
    for t in R['teeth']:
        tab=[q for q in row['teeth'] if q['x0']==t['x0'] and q['x1']==t['x1']]
        if not tab: continue
        tab=tab[0]; mf=tab.get('margin_final')
        if not mf: continue
        x=np.array(mf['x']); y=np.array(mf['y'],float)
        hpx=tab['contig_px']
        ph=cervical(A,t['x0'],t['x1'],t['inc'],R['upper'],0.35*hpx,0.95*hpx)
        ok=np.isfinite(ph)&np.isfinite(y)
        d=(ph[ok]-y[ok]) if R['upper'] else (y[ok]-ph[ok])
        print(f"{p} x{t['x0']}-{t['x1']} n{ok.sum()} photo-minus-drawn median {np.median(d):+.1f}px ({np.median(d)*mm:+.2f}mm)"
              f"  IQR {np.percentile(d,25):+.0f}..{np.percentile(d,75):+.0f}  drawn apical of photo >15px: {np.mean(d<-15)*100:.0f}%"
              f"  | drawn H {tab['contig_mm']:.2f}mm  photo H {(hpx-np.median(d)):+.0f}px {(hpx-np.median(d))*mm:.2f}mm")
