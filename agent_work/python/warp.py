from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import uniform_filter
im=Image.open('image-b79995f2.jpg').convert('RGB')
A=np.asarray(im).astype(np.float32)
OL=np.load('ol2.npy',allow_pickle=True)
SC=15.9
CW,CH=8.8*SC,8.3*SC; LW,LH=6.6*SC,7.6*SC
XM=648.0; YINC=476.0; DROP=0.55*SC
targets=[(XM-CW/2-LW/2,LW,LH,YINC-DROP),(XM-CW/2,CW,CH,YINC),(XM+CW/2,CW,CH,YINC),(XM+CW/2+LW/2,LW,LH,YINC-DROP)]
SS=3
full=Image.new('L',(im.width*SS,im.height*SS),0); fd=ImageDraw.Draw(full)
for o in OL: fd.polygon([(x*SS,y*SS) for x,y in o],fill=255)
hole=np.asarray(full.resize((im.width,im.height),Image.LANCZOS)).astype(np.float32)/255.
blur=np.stack([uniform_filter(A[:,:,c],size=41) for c in range(3)],axis=2)
out=A*(1-hole[...,None])+blur*hole[...,None]
def mask_from(poly,w,h):
    m=Image.new('L',(w*SS,h*SS),0)
    ImageDraw.Draw(m).polygon([(x*SS,y*SS) for x,y in poly],fill=255)
    return np.asarray(m.resize((w,h),Image.LANCZOS)).astype(np.float32)/255.
for i in [0,3,1,2]:
    poly=OL[i]; xs=poly[:,0]; ys=poly[:,1]
    x0,x1=int(xs.min()),int(np.ceil(xs.max())); y0,y1=int(ys.min()),int(np.ceil(ys.max()))
    sub=A[y0:y1+1,x0:x1+1]
    m=mask_from(poly-[x0,y0],sub.shape[1],sub.shape[0])
    cx_t,w_t,h_t,yinc_t=targets[i]
    tw,th=int(round(w_t)),int(round(h_t))
    src=np.asarray(Image.fromarray(np.clip(sub,0,255).astype(np.uint8)).resize((tw,th),Image.LANCZOS)).astype(np.float32)
    m2=np.asarray(Image.fromarray((m*255).astype(np.uint8)).resize((tw,th),Image.LANCZOS)).astype(np.float32)/255.
    px=int(round(cx_t-tw/2)); py=int(round(yinc_t-th))
    reg=out[py:py+th,px:px+tw]
    reg[:]=reg*(1-m2[...,None])+src*m2[...,None]
Image.fromarray(np.clip(out,0,255).astype(np.uint8)).save('warped.png'); print('ok')
