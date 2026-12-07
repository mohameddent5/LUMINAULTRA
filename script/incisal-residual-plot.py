import numpy as np, json, glob
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from PIL import Image, ImageOps
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
tag='out1'
t=fr[tag]['teeth']
X,Y,crown,cxs,V=seam(tag)
drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5
rms,p0,g,coef,ph0=fit(X,Y,mid,W)
ph=phase_of(X,p0,g,mid,W); A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)]); r=Y-A@coef
im=ImageOps.exif_transpose(Image.open(fr[tag]['file'])).convert('RGB')
fig,ax=plt.subplots(2,1,figsize=(11,7),gridspec_kw={'height_ratios':[2,1]})
lo=int(Y.min()-0.9*crown); hi=int(Y.max()+0.6*crown)
ax[0].imshow(np.asarray(im)[max(0,lo):hi,int(X.min())-20:int(X.max())+20])
ax[0].plot(X-X.min()+20, Y-max(0,lo), color='cyan', lw=1, label='trace')
ax[0].plot(X-X.min()+20, (Y+r)-max(0,lo), color='magenta', lw=0.8, label='trace + residual (x3)')
ax[0].set_title(f'{tag}: trace (cyan) and residual added back x3 (magenta)'); ax[0].legend(loc='upper right', fontsize=7)
for d in drawn: ax[0].axvline(d-X.min()+20, color='yellow', lw=0.8, alpha=0.7)
ax[1].plot(X, r, color='magenta', lw=0.9); ax[1].set_xlabel('column'); ax[1].set_ylabel('residual px')
for d in drawn: ax[1].axvline(d, color='yellow', lw=0.8, alpha=0.7)
ax[1].set_title('residual against column, drawn contacts in yellow')
plt.tight_layout(); plt.savefig('/downloads/out1-residual.png', dpi=110); print('saved /downloads/out1-residual.png')
print('residual range', round(float(r.min()),1), round(float(r.max()),1))
