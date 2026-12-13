from PIL import Image, ImageDraw
import numpy as np
from scipy.ndimage import binary_fill_holes, binary_closing, binary_opening, gaussian_filter1d
im=Image.open('image-b79995f2.jpg').convert('RGB')
a=np.asarray(im).astype(float)/255.
mx=a.max(2); mn=a.min(2); C=mx-mn
V=mx; S=np.where(mx>0,C/np.maximum(mx,1e-9),0)
H=np.zeros_like(mx)
m=C>1e-6
i=(mx==a[:,:,0])&m; H[i]=((a[:,:,1][i]-a[:,:,2][i])/C[i])%6
i=(mx==a[:,:,1])&m; H[i]=((a[:,:,2][i]-a[:,:,0][i])/C[i])+2
i=(mx==a[:,:,2])&m; H[i]=((a[:,:,0][i]-a[:,:,1][i])/C[i])+4
H*=60
tooth=((H>24)&(H<95)&(V>0.35)&(S>0.02))
tooth=binary_closing(tooth,np.ones((5,5))); tooth=binary_fill_holes(tooth); tooth=binary_opening(tooth,np.ones((3,3)))
sub=tooth[330:500, 645:800]
L=np.full(sub.shape[0],np.nan); R=np.full(sub.shape[0],np.nan)
for r in range(sub.shape[0]):
    c=np.where(sub[r])[0]
    if len(c)>8:
        runs=np.split(c,np.where(np.diff(c)>2)[0]+1); rr=max(runs,key=len)
        if len(rr)>10: L[r]=rr.min(); R[r]=rr.max()
ok=~np.isnan(L)
ys=np.where(ok)[0]
L=np.interp(np.arange(len(L)),ys,L[ok]); R=np.interp(np.arange(len(R)),ys,R[ok])
L=gaussian_filter1d(L,1.6); R=gaussian_filter1d(R,1.6)
y0,y1=ys.min(),ys.max()
print('rows',y0,y1,'w max',(R-L).max(),'w at mid',(R-L)[(y0+y1)//2])
np.save('tplL.npy',L); np.save('tplR.npy',R); np.save('tplY.npy',np.array([y0,y1]))
# render template
h=y1-y0+1; w=int((R-L).max())+2
img=Image.new('RGB',(w*4,h*4),(16,18,22)); d=ImageDraw.Draw(img)
pts=[((R[r]-L.min())*4,(r)*4) for r in range(y0,y1+1)]+[((L[r]-L.min())*4,(r)*4) for r in range(y1,y0-1,-1)]
d.polygon(pts,fill=(245,245,248)); d.line(pts+[pts[0]],fill=(40,40,46),width=2)
img.save('tpl.png'); print('tpl',img.size)
