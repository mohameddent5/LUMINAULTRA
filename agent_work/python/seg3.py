from PIL import Image, ImageDraw
import numpy as np, colorsys
from scipy.ndimage import binary_fill_holes, binary_closing, binary_opening, label, gaussian_filter1d
im=Image.open('image-b79995f2.jpg').convert('RGB')
a=np.asarray(im).astype(float)/255.
r,g,b=a[:,:,0],a[:,:,1],a[:,:,2]
mx=a.max(2); mn=a.min(2); C=mx-mn
V=mx; S=np.where(mx>0,C/np.maximum(mx,1e-9),0)
H=np.zeros_like(mx)
m=C>1e-6
idx=(mx==r)&m; H[idx]=((g[idx]-b[idx])/C[idx])%6
idx=(mx==g)&m; H[idx]=((b[idx]-r[idx])/C[idx])+2
idx=(mx==b)&m; H[idx]=((r[idx]-g[idx])/C[idx])+4
H=H*60
Y0,Y1,X0,X1=320,515,380,940
h=H[Y0:Y1,X0:X1]; s=S[Y0:Y1,X0:X1]; v=V[Y0:Y1,X0:X1]
tooth=((h>22)&(h<95)&(v>0.35)&(s>0.02))|((s<0.10)&(v>0.55))
tooth=binary_closing(tooth,np.ones((5,5)))
tooth=binary_fill_holes(tooth)
tooth=binary_opening(tooth,np.ones((3,3)))
lab,n=label(tooth); sz=np.bincount(lab.ravel()); sz[0]=0
tm=lab==np.argmax(sz)
print('mask px',tm.sum())
top=np.full(tm.shape[1],np.nan); bot=np.full(tm.shape[1],np.nan)
for j in range(tm.shape[1]):
    c=np.where(tm[:,j])[0]
    if len(c)>6:
        runs=np.split(c,np.where(np.diff(c)>2)[0]+1)
        rr=max(runs,key=len)
        if len(rr)>8: top[j]=rr.min()+Y0; bot[j]=rr.max()+Y0
def sm(x,k=3):
    mm=~np.isnan(x); return gaussian_filter1d(np.interp(np.arange(len(x)),np.where(mm)[0],x[mm]),k)
top=sm(top); bot=sm(bot)
np.save('top.npy',top); np.save('bot.npy',bot)
print('top',[int(top[i]) for i in range(0,len(top),40)])
print('bot',[int(bot[i]) for i in range(0,len(bot),40)])
im2=im.copy(); d=ImageDraw.Draw(im2)
for j,x in enumerate(range(X0,X1)):
    d.ellipse([x-1,int(top[j])-1,x+1,int(top[j])+1],fill=(0,255,0))
    d.ellipse([x-1,int(bot[j])-1,x+1,int(bot[j])+1],fill=(255,0,0))
im2.crop((370,315,950,520)).resize((1400,495),Image.LANCZOS).save('seg3.png')
