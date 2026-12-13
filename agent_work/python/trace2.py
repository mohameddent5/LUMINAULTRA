from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import gaussian_filter1d, uniform_filter1d
im=Image.open('image-b79995f2.jpg').convert('RGB')
a=np.asarray(im).astype(float)/255.
mx=a.max(2); mn=a.min(2)
V=mx; S=np.where(mx>0,(mx-mn)/np.maximum(mx,1e-6),0)
S=uniform_filter1d(S,3,axis=1)
xa,xb=390,910
Y0,Y1=330,470
gum=[]
for x in range(xa,xb):
    col=S[Y0:Y1,x]; v=V[Y0:Y1,x]
    isg=(col>0.165)&(v>0.45)
    # find last y of the topmost gum run
    y=None
    for i in range(len(isg)-1):
        if isg[i] and not isg[i+1]:
            y=Y0+i
    gum.append(y if y else np.nan)
g=np.array(gum,float)
m=~np.isnan(g); print('found',m.sum(),'/',len(g))
g=np.interp(np.arange(len(g)),np.where(m)[0],g[m])
g=gaussian_filter1d(g,3.0)
np.save('gumline.npy',g)
print([int(g[i]) for i in range(0,len(g),30)])
im2=im.copy(); d=ImageDraw.Draw(im2)
for x,y in zip(range(xa,xb),g): d.ellipse([x-1,int(y)-1,x+1,int(y)+1],fill=(0,255,0))
im2.crop((380,320,920,500)).resize((1400,467),Image.LANCZOS).save('gum3.png')
