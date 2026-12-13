from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import binary_fill_holes, binary_closing, binary_opening, label, gaussian_filter1d
im=Image.open('image-b79995f2.jpg').convert('RGB')
a=np.asarray(im).astype(float)/255.
mx=a.max(2); mn=a.min(2)
V=mx; S=np.where(mx>0,(mx-mn)/np.maximum(mx,1e-6),0)
H,W=V.shape
Y0,Y1=325,500; X0,X1=380,930
sub=slice(Y0,Y1),slice(X0,X1)
v=V[sub]; s=S[sub]

gum=(s>0.165)&(v>0.42)
gum=binary_closing(gum,np.ones((5,5)))
gum=binary_fill_holes(gum)
gum=binary_opening(gum,np.ones((5,5)))
lab,n=label(gum)
# component touching the top rows
sizes=np.bincount(lab.ravel()); sizes[0]=0
top=np.unique(lab[:6,:]); top=top[top>0]
best=max(top,key=lambda k:sizes[k]) if len(top) else np.argmax(sizes)
gm=lab==best
print('gum comp size',gm.sum())

tooth=(s<0.15)&(v>0.60)
tooth=binary_closing(tooth,np.ones((5,5)))
tooth=binary_fill_holes(tooth)
tooth=binary_opening(tooth,np.ones((5,5)))
lab2,n2=label(tooth)
sz2=np.bincount(lab2.ravel()); sz2[0]=0
tm=lab2==np.argmax(sz2)
print('tooth comp size',tm.sum())

gl=[];ie=[]
for j in range(gm.shape[1]):
    c=np.where(gm[:,j])[0]; gl.append(c.max()+Y0 if len(c) else np.nan)
    c2=np.where(tm[:,j])[0]; ie.append(c2.max()+Y0 if len(c2) else np.nan)
gl=np.array(gl,float); ie=np.array(ie,float)
def sm(v,k=4):
    m=~np.isnan(v); v=np.interp(np.arange(len(v)),np.where(m)[0],v[m]); return gaussian_filter1d(v,k)
gl=sm(gl); ie=sm(ie)
print('gum',[int(gl[i]) for i in range(0,len(gl),30)])
print('inc',[int(ie[i]) for i in range(0,len(ie),30)])
np.save('gl.npy',gl); np.save('ie.npy',ie)
im2=im.copy(); d=ImageDraw.Draw(im2)
for j,(x) in enumerate(range(X0,X1)):
    d.ellipse([x-1,int(gl[j])-1,x+1,int(gl[j])+1],fill=(0,255,0))
    d.ellipse([x-1,int(ie[j])-1,x+1,int(ie[j])+1],fill=(255,0,0))
im2.crop((370,320,940,510)).resize((1400,467),Image.LANCZOS).save('trace3.png')
