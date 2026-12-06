"""Measure both ends of each crown on a plate.

Top: the gingival margin found by RED EXCESS, R minus (G+B)/2, per column inside
the tooth's own span, inside a window anchored on the paper top (-0.20h to
+0.45h of the crown height). Gingiva is coral and enamel is white, so the margin
is a colour transition, not a brightness one; a luminance or saturation test
measures a different anatomical line. Validated on 23d3965c against the
operator's own cyan cervical marks: median -0.37 mm, p10 -0.48, p90 -0.21, n=11
teeth. That plate's pink scalloped free-gingival-margin stroke sits a further
+2.40 mm above the cyan mark (n=8), which is why a margin measured against the
pink line reads high by a constant and is not an error.

Bottom: the lowest row of the enamel-mask connected component that carries the
tooth's cervical point, so the incisal edge cannot run onto the lower arch by
construction. Validated against the operator's red incisal ink: +0.01, +0.05,
+0.03 mm on the three control plates c4278a6f, ex5x, ex6x, and 36e79a73 pulled
in from +1.12 to +0.30 mm. ec39b78c does not separate (its mask is one component
for the whole row) and is excluded from any panel that needs a height.

Local only: reads /tmp/ten_plate_report.json and /tmp/plate-truth.json, writes
/tmp/edges_v6.json. No plate, mark or measurement leaves this machine.
"""
import json, numpy as np
from PIL import Image
from scipy import ndimage
from enamel_band import enamel_mask
rep=json.load(open('/tmp/ten_plate_report.json')); truth=json.load(open('/tmp/plate-truth.json'))
order=['c4278a6f','36e79a73','ec39b78c','3ec67f9a','e1618ec4','aff43226','ex4','ex3','ex5x','ex6x']
PAPER={'central':9.67,'lateral':8.12,'canine':9.13,'posterior':7.37}
out={}
for p in order:
    rec=truth.get(p)
    if not rec: continue
    im=Image.open('/downloads/'+rec['photo']).convert('RGB')
    a=np.asarray(im).astype(float); R,G,B=a[...,0],a[...,1],a[...,2]
    E=R-(G+B)/2.0; V=a.max(axis=2)
    mask=enamel_mask(im); lab,_=ndimage.label(mask)
    rows=sorted(rep[p]['rows'],key=lambda r:r['x0'])
    widths=[r['x1']-r['x0'] for r in rows]; mid=len(rows)//2
    mmpp=8.5/((widths[mid-1]+widths[mid])/2)
    per=[]
    for i,r in enumerate(rows):
        x0,x1,ptop,pbot=r['x0'],r['x1'],r['grad_top'],r['bottom']
        h=pbot-ptop
        slot=(mid-i) if i<mid else (i-mid+1)
        cls={1:'central',2:'lateral',3:'canine'}.get(slot,'posterior')
        # the window is anchored on the paper top within a quarter of the crown height:
        # further up than that the transition found is the lip or the retractor
        y0=max(0,int(ptop-0.20*h)); y1=min(E.shape[0],int(ptop+0.45*h))
        cols=[]
        for cx in range(int(x0+0.15*(x1-x0)), int(x1-0.15*(x1-x0))):
            col=E[y0:y1,cx]; vv=V[y0:y1,cx]; run=0; found=None
            for k,v in enumerate(col):
                if v<25 and vv[k]>110:
                    run+=1
                    if run>=5: found=y0+k-run+1; break
                else: run=0
            if found is not None: cols.append(found)
        top=float(np.median(cols)) if len(cols)>=8 else None
        # component carrying the cervical point
        bottom=None; csize=0
        if top is not None:
            cx=int((x0+x1)/2); cy=int(top+0.35*(pbot-top))
            for dy in range(0,60):
                hit=None
                for yy in (cy+dy, cy-dy):
                    if 0<=yy<lab.shape[0] and lab[yy,cx]>0: hit=yy; break
                if hit is not None:
                    c=lab[hit,cx]
                    ys,_=np.where(lab[:,x0:x1]==c)
                    bottom=float(ys.max()); csize=int((lab==c).sum()); break
        hm=None if (top is None or bottom is None) else (bottom-top)*mmpp
        per.append({'x0':x0,'x1':x1,'paper_top':ptop,'paper_bottom':pbot,'cls':cls,
                    'top':None if top is None else round(top,1),
                    'bottom':None if bottom is None else round(bottom,1),'comp_px':csize,
                    'h_mm':None if hm is None else round(hm,2),
                    'paper_h_mm':round(PAPER[cls],2),
                    'h_old_mm':round((pbot-ptop)*mmpp,2)})
    out[p]={'mmpp':round(mmpp,5),'per':per}
    print(f"{p:9} measured {[t['h_mm'] for t in per]}")
    print(f"          paper    {[t['paper_h_mm'] for t in per]}")
json.dump(out,open('/tmp/edges_v6.json','w'),indent=1)
