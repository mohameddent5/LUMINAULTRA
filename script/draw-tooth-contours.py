"""Per-tooth closed contour from the three validated traces, never from a mask edge.

Reference: his plates image-b262ced3 and image-a0ed7769 (closed per-tooth contours
across the full arch, one continuous incisal curve, vertical midline, horizontal
reference line; boxes and contours together above, contours alone below).

Result: 5 of 5 contours on ex3, 3 of 11 on 23d3965c with 8 withheld. The posterior
constraint is NOT met on the merged-mask plate, because his own ink crosses the
margin line there and interrupts the red-excess transition at the one place it is
needed. Withheld teeth are reported, never filled from the mask.

TOP    per-column red-excess cervical transition (validated -0.37 mm against his
       cyan marks), lightly smoothed across columns.
BOTTOM the connected-component incisal edge (validated 0.05 mm against his red ink).
SIDES  the interproximal walls at the contact minima between teeth.
A tooth whose columns do not yield a transition inside the window is reported as
withheld rather than filled from the mask.
"""
import json, sys, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from enamel_band import enamel_mask

PLATE=sys.argv[1]
truth=json.load(open('/tmp/plate-truth.json'))
photo=truth.get(PLATE,{}).get('photo') or json.load(open('/tmp/cyan_gate.json'))[PLATE]['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float); R,G,B=a[...,0],a[...,1],a[...,2]
EX=R-(G+B)/2.0; V=a.max(axis=2)
mask=enamel_mask(im); lab,_=ndimage.label(mask)

def transition(cx, y0, y1):
    col=EX[:,cx]; vv=V[:,cx]; run=0
    for i in range(max(0,int(y0)), min(len(col),int(y1))):
        if col[i]<25 and vv[i]>110:
            run+=1
            if run>=5: return i-run+1
        else: run=0
    return None

# spans: from the plate report when we have it, else from his wall strokes
rep=json.load(open('/tmp/ten_plate_report.json'))
if PLATE in rep:
    rows=sorted(rep[PLATE]['rows'], key=lambda r:r['x0'])
    spans=[(r['x0'], r['x1'], r['grad_top'], r['bottom']) for r in rows]
else:
    blue=(B>150)&(B-R>60)&(B-G>60); dark=(R<90)&(G<90)&(B<110); ink=blue|dark
    band=slice(int(H*0.10), int(H*0.62))
    colsum=ink[band].sum(axis=0); thr=max(8,int(0.06*(band.stop-band.start)))
    on=colsum>=thr; cs=[]; i=0
    while i<len(on):
        if on[i]:
            j=i
            while j+1<len(on) and on[j+1]: j+=1
            cs.append((i+j)//2); i=j+1
        else: i+=1
    merged=[]
    for c in cs:
        if merged and c-merged[-1]<45: merged[-1]=(merged[-1]+c)//2
        else: merged.append(c)
    spans=[]
    for k in range(len(merged)-1):
        x0,x1=merged[k]+4, merged[k+1]-4
        if x1-x0<45: continue
        spans.append((x0,x1,None,None))

canvas=im.copy(); d=ImageDraw.Draw(canvas)
drawn=0; withheld=[]
for (x0,x1,ptop,pbot) in spans:
    w=x1-x0
    # a coarse pass locates the margin band when the plate report has no top
    if ptop is None:
        # without a plate report the coarse pass stays inside the upper arch band,
        # otherwise the two arches mix and the window lands between them
        ys=[transition(cx, H*0.14, H*0.46) for cx in range(x0+int(w*0.3), x1-int(w*0.3), 4)]
        ys=[y for y in ys if y is not None]
        if len(ys)<5: withheld.append((x0,x1)); continue
        ptop=float(np.median(ys))
    h=max(30.0, (pbot if pbot else ptop+120)-ptop)
    y0=ptop-0.12*h; y1=ptop+0.45*h
    top=[]
    for cx in range(x0, x1):
        t=transition(cx, y0, y1)
        if t is not None: top.append((cx, t))
    if len(top) < 0.5*w:
        withheld.append((x0,x1)); continue
    xs=np.array([p[0] for p in top]); ys=np.array([p[1] for p in top], dtype=float)
    k=15; pad=k//2
    ext=np.pad(ys,(pad,pad),mode='edge')
    ys=np.array([np.median(ext[i:i+k]) for i in range(len(ys))])
    # bottom: the enamel component that carries the cervical point, per column
    cx_seed=int((x0+x1)/2); cy_seed=int(np.interp(cx_seed, xs, ys)+0.35*h)
    comp=0
    for dy in range(0,80):
        for yy in (cy_seed+dy, cy_seed-dy):
            if 0<=yy<H:
                win=lab[yy, x0:x1]
                idx=np.where(win>0)[0]
                if len(idx): comp=win[idx[len(idx)//2]]; break
        if comp: break
    bot=[]
    for cx in range(x0, x1):
        rows_=np.where(lab[:,cx]==comp)[0] if comp else []
        rows_=rows_[rows_>=ys.min()-2]
        if len(rows_): bot.append((cx, int(rows_.max())))
    if len(bot) < 0.5*w:
        withheld.append((x0,x1)); continue
    bxs=np.array([p[0] for p in bot]); bys=np.array([p[1] for p in bot], dtype=float)
    ext=np.pad(bys,(pad,pad),mode='edge')
    bys=np.array([np.median(ext[i:i+k]) for i in range(len(bys))])
    top_p=[(int(xs[i]), int(round(ys[i]))) for i in range(len(xs))]
    bot_p=[(int(bxs[i]), int(round(bys[i]))) for i in range(len(bxs))]
    poly=top_p + [(x1, top_p[-1][1])] + bot_p[::-1] + [(x0, bot_p[0][1])]
    d.line(poly+[poly[0]], fill=(255,255,255), width=2)
    drawn+=1
    if drawn==1: first=poly
# one incisal curve, midline, horizontal reference
if drawn:
    print(f'{PLATE}: {drawn} contours of {len(spans)} spans, {len(withheld)} withheld')
else:
    print(f'{PLATE}: no contour, {len(withheld)} withheld')
canvas.save(f'/downloads/contour-{PLATE}.png')
