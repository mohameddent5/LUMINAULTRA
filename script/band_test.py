import os
import numpy as np, sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, wall_contacts, rep
from enamel_band import enamel_mask
from finder4 import cluster, medf
def band_photometric(im):
    W,H=im.size; a=np.asarray(im).astype(float)
    EX=a[...,0]-(a[...,1]+a[...,2])/2.0
    g=np.asarray(im.convert('L')).astype(float)
    ex=medf(EX.mean(axis=1),9); v=medf(g.mean(axis=1),9)
    ok=(ex<30)&(v>85)
    best=None;s=None
    for y in range(H):
        if ok[y] and s is None: s=y
        elif not ok[y] and s is not None:
            if best is None or y-s>best[1]-best[0]: best=(s,y)
            s=None
    if s is not None and (best is None or H-s>best[1]-best[0]): best=(s,H)
    return best
for p in rep:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    b=band_photometric(clean)
    if not b: print(p,'no band'); continue
    r0,r1=b; h=r1-r0
    g=np.asarray(clean.convert('L')).astype(float)
    rows=np.arange(r0,r1+1); rowmed=np.array([np.median(g[y,:]) for y in rows])
    t=cluster(wall_contacts(a))
    stats=[]
    for c in t:
        x=int(round(c['x']))
        out=[]
        for off in (18,12,8):
            cd=(g[rows,x]<rowmed-off)
            lab,n=__import__('scipy.ndimage',fromlist=['x']).label(cd)
            sz=__import__('scipy.ndimage',fromlist=['x']).sum(cd,lab,range(1,n+1)) if n else np.array([0])
            out.append(round(float(sz.max())/h,2))
        stats.append((x,out))
    em=enamel_mask(clean)
    print(p, 'band', b, 'h', h, 'enamelfrac', round(float(em[r0:r1+1].mean()),2), 'darkrun18/12/8', stats)
