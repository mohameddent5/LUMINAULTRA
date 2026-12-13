from PIL import Image, ImageDraw, ImageFont
import numpy as np
from scipy.ndimage import binary_fill_holes, binary_closing, binary_opening, label, gaussian_filter1d
im=Image.open('image-b79995f2.jpg').convert('RGB')
a=np.asarray(im).astype(float)/255.
mx=a.max(2); mn=a.min(2)
V=mx; S=np.where(mx>0,(mx-mn)/np.maximum(mx,1e-6),0)
Y0,Y1,X0,X1=320,510,380,940
v=V[Y0:Y1,X0:X1]; s=S[Y0:Y1,X0:X1]
tooth=(s<0.155)&(v>0.58)
tooth=binary_closing(tooth,np.ones((7,7)))
tooth=binary_fill_holes(tooth)
tooth=binary_opening(tooth,np.ones((3,3)))
lab,n=label(tooth)
sz=np.bincount(lab.ravel()); sz[0]=0
tm=lab==np.argmax(sz)
print('mask px',tm.sum())
top=np.full(tm.shape[1],np.nan); bot=np.full(tm.shape[1],np.nan)
for j in range(tm.shape[1]):
    c=np.where(tm[:,j])[0]
    if len(c)>6:
        # largest contiguous run
        runs=np.split(c,np.where(np.diff(c)>2)[0]+1)
        r=max(runs,key=len)
        if len(r)>8: top[j]=r.min()+Y0; bot[j]=r.max()+Y0
def sm(x,k=3):
    m=~np.isnan(x); return gaussian_filter1d(np.interp(np.arange(len(x)),np.where(m)[0],x[m]),k)
top=sm(top); bot=sm(bot)
np.save('top.npy',top); np.save('bot.npy',bot)
print('top',[int(top[i]) for i in range(0,len(top),40)])
print('bot',[int(bot[i]) for i in range(0,len(bot),40)])
im2=im.copy(); d=ImageDraw.Draw(im2)
for j,x in enumerate(range(X0,X1)):
    d.ellipse([x-1,int(top[j])-1,x+1,int(top[j])+1],fill=(0,255,0))
    d.ellipse([x-1,int(bot[j])-1,x+1,int(bot[j])+1],fill=(255,0,0))
im2.crop((370,315,950,515)).resize((1400,483),Image.LANCZOS).save('seg2.png')
