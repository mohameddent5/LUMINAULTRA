import os
"""3ec67f9a fill rebuild: the residual comes from ink over near-black interproximal shadow.
Mask = detected ink, dilated, restricted to the low-brightness region; fill by Telea, then by
column-wise median of unfilled neighbours, and measure residual ink pixels for each."""
import numpy as np, json, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import ink_masks, photo_for
import cv2
p='3ec67f9a'
im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float); rgb=np.asarray(im)
cyan,blue,red,pen=ink_masks(a)
ink=(cyan|blue|red|pen)
V=a.max(axis=2)
def residual(clean):
    c=clean.astype(float); R,G,B=c[...,0],c[...,1],c[...,2]
    mx=c.max(axis=2); mn=c.min(axis=2); sat=(mx-mn)/(mx+1e-9)
    return int((((B>110)&(G>110)&(R<120)&(B-R>45)&(G-R>35))|
                ((B>110)&(B-R>55)&(B-G>35)&(R<130))|
                ((R>150)&(G<60)&(B<60)&(sat>0.55))).sum())
def telea(mask,rad):
    m=np.ascontiguousarray(mask.astype(np.uint8))
    out=cv2.inpaint(np.ascontiguousarray(rgb[:,:,::-1]),m,rad,cv2.INPAINT_TELEA)[:,:,::-1]
    return out
base=residual(telea(cv2.dilate(ink.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9))),6))
print('current: 9px dilation + telea 6 ->',base)
best=None
for dil in (9,13,17,21):
    for rad in (4,6,8):
        for lowthr in (None,80,110):
            m=cv2.dilate(ink.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(dil,dil)))
            if lowthr is not None:
                m=((m>0)|((V<lowthr)&ndimage.binary_dilation(m,np.ones((25,25))))).astype(np.uint8)
            out=telea(m,rad)
            r=residual(out)
            if best is None or r<best[0]: best=(r,dil,rad,lowthr,out)
            print(f'  dil {dil:2d} rad {rad} low {lowthr} -> {r}')
print('best',best[:4])
if best:
    Image.fromarray(best[4].astype(np.uint8)).save('/downloads/fill-3ec67f9a.png')
    # unfilled columns: columns where no pixel was in the mask
    m=cv2.dilate(ink.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(best[1],best[1])))
    if best[3] is not None: m=((m>0)|((V<best[3])&ndimage.binary_dilation(m>0,np.ones((25,25))))).astype(np.uint8)
    cols=int((m.sum(axis=0)==0).sum())
    print('columns never filled',cols,'of',W)
