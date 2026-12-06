"""Shape-based separation of his black pen from the interproximal shadow.

A pen stroke is thin and elongated and runs roughly along the crown's vertical axis at a
contact. A shadow fills a thick irregular wedge between crowns. Thickness is measured from
the distance transform, so darkness plays no part in the decision.
"""
import numpy as np, json
from PIL import Image
from scipy import ndimage
PLATE='23d3965c'
G=json.load(open('/tmp/cyan_gate.json'))[PLATE]
MMPX=float(G['mm_per_px_from_central']); photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2)
blue=(B>110)&(B-R>55)&(B-Gc>35)&(R<130)
dark=(mx<95)&~blue
lab,n=ndimage.label(dark)
dt=ndimage.distance_transform_edt(dark)
rows=[]
for i,sl in enumerate(ndimage.find_objects(lab),1):
    part=(lab[sl]==i); area=int(part.sum())
    if area<120: continue
    h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
    thick=2.0*float(dt[sl][part].max())
    elong=max(h,w)/max(1.0,thick)
    vertical = h>=1.2*w
    ys,xs=np.where(part)
    rows.append(dict(area=area,x=sl[1].start,w=w,h=h,thick=round(thick,1),elong=round(elong,1),
                     vertical=bool(vertical),xc=float(np.median(xs+sl[1].start)),
                     y0=sl[0].start,y1=sl[0].stop))
rows.sort(key=lambda r:-r['area'])
print(f'{len(rows)} dark components of 120 px or more')
print(f"{'area':>7} {'x':>5} {'w':>4} {'h':>4} {'thick':>6} {'elong':>6} {'vert':>5}  verdict")
keep=[]
for r in rows:
    verdict = 'PEN' if (r['thick']<=9 and r['elong']>=4 and r['vertical']) else 'shadow'
    if verdict=='PEN': keep.append(r)
    print(f"{r['area']:7d} {int(r['xc']):5d} {r['w']:4d} {r['h']:4d} {r['thick']:6.1f} {r['elong']:6.1f} {str(r['vertical']):>5}  {verdict}")
print(f'\npen strokes recovered: {len(keep)}  (darkness rule gave 16)')
json.dump(keep,open('/tmp/black-pen-23d3965c.json','w'),indent=1)
