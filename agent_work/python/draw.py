from PIL import Image, ImageDraw, ImageFont
import numpy as np
from scipy.ndimage import gaussian_filter1d
im=Image.open('image-b79995f2.jpg').convert('RGB')
a=np.asarray(im).astype(float)/255.
V=a.max(2)
X0,X1=380,930
G=np.load('gl.npy')
xs=np.arange(X0,X1)
inc=[]
for x in xs:
    col=V[400:505,x]; y=None
    for i in range(len(col)-4):
        if col[i:i+4].max()<0.36: y=400+i; break
    inc.append(y if y else np.nan)
inc=np.array(inc,float)
m=~np.isnan(inc); inc=np.interp(np.arange(len(inc)),np.where(m)[0],inc[m])
inc=gaussian_filter1d(inc,2.0)
bad=inc<G+25
inc[bad]=np.nan
m=~np.isnan(inc); inc=np.interp(np.arange(len(inc)),np.where(m)[0],inc[m])
inc=gaussian_filter1d(inc,2.0)
np.save('inc2.npy',inc)
print('inc',[int(inc[i]) for i in range(0,len(inc),40)])
print('gum',[int(G[i]) for i in range(0,len(G),40)])
