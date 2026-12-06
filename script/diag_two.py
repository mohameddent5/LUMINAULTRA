import os
import numpy as np, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, ink_masks
from enamel_band import enamel_mask
from mask_fix import arch_of
for p in ['ec39b78c','aff43226']:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a)
    arch=arch_of(cyan,red)
    em=enamel_mask(clean)
    g=np.asarray(clean.convert('L')).astype(float)
    rgb=np.asarray(clean).astype(float); EX=rgb[...,0]-(rgb[...,1]+rgb[...,2])/2.0
    cols=[x for x in range(W) if cyan[:,x].any()]
    print('==',p,W,'x',H,arch,'cyan cols',len(cols))
    for x in cols[:4]:
        yc=int(np.median(np.where(cyan[:,x])[0]))
        ys=np.where(em[:,x])[0]
        t0,b0=(ys.min(),ys.max()) if len(ys) else (None,None)
        print(f'  x{x}: his cyan row {yc}, mask rows {t0}-{b0}, mask cervical end {t0 if arch=="upper" else b0}')
        for y in range(max(0,yc-30),min(H,yc+31),6):
            print(f'      y{y}: V {g[y,x]:.0f} EX {EX[y,x]:.0f} enamel {int(em[y,x])}')
