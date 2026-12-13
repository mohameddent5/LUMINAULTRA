from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
top=np.load('top.npy'); bot=np.load('bot.npy'); X0=380
def T(x): return top[int(x)-X0]
def Bo(x): return bot[int(x)-X0]
B=[412,513,648,792,874]
def outline(i):
    a,b=B[i]+3,B[i+1]-3
    xs=np.arange(a,b+1)
    tp=np.array([T(x) for x in xs]); bt=np.array([Bo(x) for x in xs])
    h=bt-tp; ok=h>30
    xs,tp,bt=xs[ok],tp[ok],bt[ok]
    up=list(zip(xs,tp)); dn=list(zip(xs[::-1],bt[::-1]))
    return np.array(up+dn+[up[0]])
OL=[outline(i) for i in range(4)]
for i,o in enumerate(OL): print(i,len(o),'x',o[:,0].min(),o[:,0].max(),'y',o[:,1].min(),o[:,1].max())
np.save('ol.npy',np.array(OL,dtype=object),allow_pickle=True)
