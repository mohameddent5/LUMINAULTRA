"""Per-tooth closed contours, drawn the way his reference plates draw them.

Reference: his plate image-b262ced3 (single panel, full arch, one closed contour
per tooth, one continuous incisal curve, a vertical midline and a horizontal
reference line) and its pair image-a0ed7769 (boxes and contours above, contours
only below, with a dotted incisal curve).

Status: partial. The sides and the incisal edge follow the crown, but the cervical
outline is a clipped shoulder rather than the smooth curved margin his contours
show, and posterior teeth are not drawn because the enamel mask merges them. Do
not present this as matching the reference.

Per-tooth closed contours across the visible arch, one component per tooth.

A tooth is the enamel-mask connected component that carries its cervical point,
so a stray highlight on the lip cannot become a stripe: a component that does not
contain the crown is not drawn. The contour is that component's top profile left
to right plus its bottom profile right to left, closed, so it follows the crown -
widest at the contact, narrowing at the cervix.
"""
import json, sys, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from enamel_band import enamel_mask

PLATE=sys.argv[1]
truth=json.load(open('/tmp/plate-truth.json'))
photo=truth.get(PLATE,{}).get('photo') or json.load(open('/tmp/cyan_gate.json'))[PLATE]['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
mask=enamel_mask(im); lab,_=ndimage.label(mask)
if PLATE in json.load(open('/tmp/ten_plate_report.json')):
    rows=sorted(json.load(open('/tmp/ten_plate_report.json'))[PLATE]['rows'], key=lambda r:r['x0'])
    v6={t['x0']:t for t in json.load(open('/tmp/edges_v6.json'))[PLATE]['per']}
    spans=[(r['x0'], r['x1'], v6.get(r['x0'],{}).get('top')) for r in rows]
else:
    cg=json.load(open('/tmp/cyan_gate.json'))[PLATE]
    spans=[(t['x0'], t['x1'], None) for t in cg['teeth']]
a=np.asarray(im).astype(float); _R,_G,_B=a[...,0],a[...,1],a[...,2]
EX=_R-(_G+_B)/2.0; VV=a.max(axis=2)
def margin_y(cx, lo, hi):
    col=EX[:,cx]; vv=VV[:,cx]; run=0
    for i in range(max(0,lo), min(len(col),hi)):
        if col[i]<25 and vv[i]>110:
            run+=1
            if run>=5: return i-run+1
        else: run=0
    return None
canvas=im.copy(); d=ImageDraw.Draw(canvas)
polys=[]
for (x0,x1,top) in spans:
    if x1-x0 < 40: continue
    win=lab[:, x0:x1]
    if top is None:
        # seed at the tallest column of the window inside the upper band
        sub=mask[:int(H*0.70), x0:x1]
        if not sub.any(): continue
        cy=int(np.median(np.where(sub)[0]))
    else:
        cy=int(top + 0.30*max(20, 60))
    c=0
    for dy in range(0,80):
        for yy in (cy+dy, cy-dy):
            if 0<=yy<H and win[yy].any():
                col=win[yy]
                idx=np.where(col>0)[0]
                if len(idx):
                    c=col[idx[len(idx)//2]]
                    break
        if c: break
    if not c: continue
    m=(win==c)
    # the component can leak upward into the lip highlight; the crown starts at its
    # measured cervical line, so the contour is clipped there
    ytop = int(top) if top is not None else 0
    if ytop: m[:max(0,ytop-2), :] = False
    if m.sum() < 2000: continue
    top_p=[]; bot_p=[]
    lo = int(ytop-0.25*(x1-x0)) if ytop else 0
    for cx in range(x1-x0):
        rows_=np.where(m[:,cx])[0]
        if len(rows_)==0: continue
        my = margin_y(x0+cx, lo, int(rows_.min())+6) if ytop else None
        top_p.append((x0+cx, my if my is not None else int(rows_.min())))
        bot_p.append((x0+cx, int(rows_.max())))
    if len(top_p)<25: continue
    poly=top_p+bot_p[::-1]; polys.append(poly)
    d.line(poly+[poly[0]], fill=(255,255,255), width=2)
if polys:
    pts=sorted((float(np.mean([p[0] for p in c])), float(max(p[1] for p in c))) for c in polys)
    d.line(pts, fill=(255,255,255), width=2)
    midx=int(np.median([p[0] for p in pts])); d.line([(midx,0),(midx,H)], fill=(230,60,60), width=2)
    yref=int(np.median([p[1] for p in pts])); d.line([(0,yref),(W,yref)], fill=(230,60,60), width=1)
canvas.save(f'/downloads/contour-{PLATE}.png')
print(f'{PLATE}: {len(polys)} closed contours of {len(spans)} spans')
