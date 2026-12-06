"""His extracted strokes alone, on black: the reference, with nothing added.

cyan = cervical, blue = mesial walls, black = distal walls, red = incisal.
No photograph, no joins, no contours. If this reads as his drawing, the extraction is right.
"""
import numpy as np, json
from PIL import Image, ImageDraw
from scipy import ndimage
PLATE='23d3965c'
G=json.load(open('/tmp/cyan_gate.json'))[PLATE]
photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
blue=(B>110)&(B-R>55)&(B-Gc>35)&(R<130)
black=(mx<95)&~blue
red =(R>150)&(Gc<60)&(B<60)&(sat>0.55)
out=np.zeros((H,W,3),np.uint8)
# thin each mask so the strokes read as lines, not blobs
def thin(m, it=3):
    m=m.astype(np.uint8)
    for _ in range(it):
        m=ndimage.binary_erosion(m).astype(np.uint8)|0
    return m.astype(bool)
# shadow is not a stroke: drop dark blobs that touch the frame edge or are not thin
lab,nb=ndimage.label(black)
keep=np.zeros_like(black)
for i,sl in enumerate(ndimage.find_objects(lab),1):
    if sl is None: continue
    part=(lab[sl]==i)
    touches = sl[0].start<=2 or sl[1].start<=2 or sl[0].stop>=H-3 or sl[1].stop>=W-3
    thinness = part.sum()/max(1,(sl[0].stop-sl[0].start))
    if not touches and thinness<=9: keep[sl]|=part
black=keep
for m,col,thin_it in ((cyan,(0,255,120),1),(blue,(80,140,255),1),(black,(255,255,255),1),(red,(255,0,200),0)):
    mm=thin(m,thin_it) if (m.sum()>0 and thin_it) else m
    out[mm]=col
Image.fromarray(out).save('/downloads/strokes-23d3965c.png')
for name,m in (('cervical cyan',cyan),('mesial blue',blue),('distal black',black),('incisal red',red)):
    lab,n=ndimage.label(ndimage.binary_dilation(m,np.ones((5,5))))
    sizes=[(lab[sl]==i).sum() for i,sl in enumerate(ndimage.find_objects(lab),1)]
    big=[s for s in sizes if s>=150]
    print(f'{name:15s} {int(m.sum()):6d} px  {len(big)} strokes >=150 px')
print('wrote /downloads/strokes-23d3965c.png')
