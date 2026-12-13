from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
from scipy.ndimage import gaussian_filter
def F(s,b=False): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
def catmull(pts,n=40):
    p=np.array(pts,float); P=np.vstack([p[-1],p,p[0],p[1]]); out=[]
    for i in range(len(p)):
        p0,p1,p2,p3=P[i],P[i+1],P[i+2],P[i+3]
        t=np.linspace(0,1,n)[:,None]
        out.append(0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t**2+(-p0+3*p1-3*p2+p3)*t**3))
    return np.vstack(out)
U=[(-0.93,0.00),(-1.00,0.12),(-1.00,0.36),(-0.97,0.60),(-0.90,0.80),(-0.79,0.94),
   (-0.40,1.00),(0.00,1.03),(0.40,1.00),(0.79,0.94),(0.90,0.80),(0.97,0.60),
   (1.00,0.36),(1.00,0.12),(0.93,0.00),(0.50,-0.035),(0.00,-0.05),(-0.50,-0.035)]
def tooth(cx,y_inc,w,h):
    o=catmull(U,40); return np.column_stack([cx+o[:,0]*w/2, y_inc-o[:,1]*h])
CW,CH=8.8,8.3; LW,LH=6.6,7.6; DROP=0.55
MM=34.0
DES=[(-(CW+LW/2),LW,LH,DROP),(-CW/2,CW,CH,0.0),(CW/2,CW,CH,0.0),(CW+LW/2,LW,LH,DROP)]
W,H=1400,1000
OX=W/2; OY=700
SS=3
def poly_mask(pts,w,h,ss=SS):
    im=Image.new('L',(w*ss,h*ss),0); ImageDraw.Draw(im).polygon([(x*ss,y*ss) for x,y in pts],fill=255)
    return np.asarray(im.resize((w,h),Image.LANCZOS)).astype(np.float32)/255.
shapes=[tooth(OX+cx*MM, OY-dr*MM, w*MM, h*MM) for cx,w,h,dr in DES]
masks=[poly_mask([tuple(p) for p in s],W,H) for s in shapes]
union=np.clip(np.sum(masks,axis=0),0,1)
# --- gum
gum=np.zeros((H,W),np.float32)
for m in masks:
    for d in range(4,150,3):
        sh=np.zeros_like(m); sh[:-d,:]=m[d:,:]
        gum=np.maximum(gum,sh*(1.0-0.0))
gum=np.clip(gum-union,0,1)
gum=gaussian_filter(gum,3)
# gum colour: vertical gradient
yy=np.arange(H)[:,None].astype(np.float32)
top=gum.shape[0]
c0=np.array([196,110,120],np.float32); c1=np.array([222,150,158],np.float32)
gmix=np.clip((yy-330)/150,0,1)
gcol=c0[None,None,:]*(1-gmix[...,None])+c1[None,None,:]*gmix[...,None]
img=np.zeros((H,W,3),np.float32)
bg=np.array([20,22,27],np.float32)
img[:]=bg
img=img*(1-gum[...,None])+gcol*gum[...,None]
# --- teeth
for i,(m,s) in enumerate(zip(masks,shapes)):
    if m.max()<0.01: continue
    ys,xs=np.where(m>0.02)
    y0,y1=ys.min(),ys.max(); x0,x1=xs.min(),xs.max()
    h=max(1,y1-y0)
    # vertical gradient: cervix slightly warmer/darker, incisal brighter & translucent
    v=np.clip((yy-y0)/h,0,1)
    base=np.array([249,244,232],np.float32)
    tip =np.array([252,252,250],np.float32)
    col=base[None,None,:]*(1-v[...,None])+tip[None,None,:]*v[...,None]
    # incisal translucency: cool slightly at the very bottom
    cool=np.clip((v-0.86)/0.14,0,1)*0.35
    col=col*(1-cool[...,None])+np.array([236,242,246],np.float32)[None,None,:]*cool[...,None]
    # interproximal darkening: distance from the tooth edge
    edge=gaussian_filter(m,7)
    shade=0.80+0.20*np.clip(edge*1.35,0,1)
    # cervical darkening band
    cerv=np.exp(-((v-0.97)/0.06)**2)*0.16
    shade=shade-cerv
    col=col*shade[...,None]
    # specular highlight
    hx=x0+0.38*(x1-x0); hy=y0+0.30*h
    gx=np.arange(W)[None,:].astype(np.float32); gy=np.arange(H)[:,None].astype(np.float32)
    sp=np.exp(-(((gx-hx)/(0.22*(x1-x0)))**2+((gy-hy)/(0.30*h))**2))
    col=col+ (sp*46)[...,None]
    img=img*(1-m[...,None])+np.clip(col,0,255)*m[...,None]
# contact shadows between teeth
for i in range(3):
    xb=(shapes[i][:,0].max()+shapes[i+1][:,0].min())/2
    band=np.exp(-((np.arange(W)[None,:]-xb)/2.2)**2)
    both=np.clip(masks[i]+masks[i+1],0,1)*band
    img=img*(1-(both*0.55)[...,None])+np.array([120,110,105],np.float32)[None,None,:]*(both*0.55)[...,None]
out=Image.fromarray(np.clip(img,0,255).astype(np.uint8))
d=ImageDraw.Draw(out)
for yy2 in range(120,OY+10,14): d.line([(OX,yy2),(OX,min(yy2+7,OY+10))],fill=(255,0,170),width=2)
out.save('render.png'); print('ok')
