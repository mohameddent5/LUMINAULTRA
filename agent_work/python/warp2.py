from PIL import Image, ImageDraw, ImageFont
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter1d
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
im=Image.open('image-b79995f2.jpg').convert('RGB')
A=np.asarray(im).astype(np.float32)
Hh,Ww=A.shape[:2]
SC=15.9; XM=648.0; YINC=476.0
CW,CH=8.8,8.3; LW,LH=6.6,7.6; DROP=0.55
DES=[(-(CW+LW/2),LW,LH,DROP),(-CW/2,CW,CH,0.0),(CW/2,CW,CH,0.0),(CW+LW/2,LW,LH,DROP)]
SH=[tooth(XM+cx*SC, YINC-dr*SC, w*SC, h*SC) for cx,w,h,dr in DES]
# ---- horizontal remap (single LUT, boundaries are vertical)
src_b=np.array([0,412,513,648,792,874,Ww],float)
dst_b=np.array([0,403,508,648,788,893,Ww],float)
xs=np.arange(Ww)
src_x=np.interp(xs,dst_b,src_b)
src_x=gaussian_filter1d(src_x,6)
gx,gy=np.meshgrid(src_x,np.arange(Hh))
Himg=np.stack([map_coordinates(A[:,:,c],[gy,gx],order=1,mode='nearest') for c in range(3)],axis=2)
# ---- vertical remap
top=np.load('top.npy'); bot=np.load('bot.npy'); X0=380
def Ts(x):
    xx=np.clip(x-X0,0,len(top)-1); return np.interp(xx,np.arange(len(top)),top)
def Bs(x):
    xx=np.clip(x-X0,0,len(bot)-1); return np.interp(xx,np.arange(len(bot)),bot)
# source top/bot at the horizontally-warped columns: the column x in H came from src_x[x]
sh_t=np.array([Ts(s) for s in src_x]); sh_b=np.array([Bs(s) for s in src_x])
# design top/bot per column
dtop=np.full(Ww,np.nan); dbot=np.full(Ww,np.nan)
for o in SH:
    x0i=int(np.floor(o[:,0].min())); x1i=int(np.ceil(o[:,0].max()))
    for x in range(max(0,x0i),min(Ww-1,x1i)+1):
        m=(o[:,0]>=x-0.5)&(o[:,0]<x+0.5)
        if m.sum()>0:
            t=o[m,1].min(); b=o[m,1].max()
            dtop[x]=t if np.isnan(dtop[x]) else min(dtop[x],t)
            dbot[x]=b if np.isnan(dbot[x]) else max(dbot[x],b)
ok=~np.isnan(dtop)
dtop=np.interp(xs,xs[ok],dtop[ok]); dbot=np.interp(xs,xs[ok],dbot[ok])
dtop=gaussian_filter1d(dtop,5); dbot=gaussian_filter1d(dbot,5)
sh_t=gaussian_filter1d(sh_t,5); sh_b=gaussian_filter1d(sh_b,5)
# blend target with source outside the smile so the warp fades
fade=np.clip(1-(np.abs(xs-XM)-300)/120,0,1)
dtop_f=sh_t*(1-fade)+dtop*fade
dbot_f=sh_b*(1-fade)+dbot*fade
yy=np.arange(Hh)[:,None]
col_t=sh_t[None,:]; col_b=sh_b[None,:]
tg_t=dtop_f[None,:]; tg_b=dbot_f[None,:]
frac=np.clip((yy-tg_t)/np.maximum(tg_b-tg_t,1),0,1)
mid=col_t+frac*(col_b-col_t)
src_y=np.where(yy<tg_t, yy, np.where(yy>tg_b, yy+(col_b-tg_b), mid))
gx2,gy2=np.meshgrid(xs,np.arange(Hh).astype(float))
Wimg=np.stack([map_coordinates(Himg[:,:,c],[src_y,gx2],order=1,mode='nearest') for c in range(3)],axis=2)
Image.fromarray(np.clip(Wimg,0,255).astype(np.uint8)).save('warped2.png'); print('ok')
