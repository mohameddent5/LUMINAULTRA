import os
import numpy as np, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, ink_masks
from enamel_band import enamel_mask
from mask_fix import arch_of
for p in ['c4278a6f','ex6x','3ec67f9a','aff43226','ec39b78c','36e79a73','e1618ec4']:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    rgb=np.asarray(clean).astype(float); V=rgb.max(axis=2); mn=rgb.min(axis=2); S=(V-mn)/(V+1e-9)
    em=enamel_mask(clean)
    Vsm=ndimage.gaussian_filter(V,3.0)
    mu=ndimage.uniform_filter(V,7); mu2=ndimage.uniform_filter(V*V,7)
    tex=np.sqrt(np.maximum(0.0,mu2-mu*mu))
    reg=em
    print(f'{p:10s} V med {np.median(V[reg]):.0f} p95 {np.percentile(V[reg],95):.0f} max {V[reg].max():.0f} | '
          f'S med {np.median(S[reg]):.2f} p10 {np.percentile(S[reg],10):.2f} | tex med {np.median(tex[reg]):.1f} | '
          f'spec strict {np.mean((V>Vsm+4)&(S<0.28)&(V>135)&(tex<14))[0:0].sum() if False else ((V>Vsm+4)&(S<0.28)&(V>135)&(tex<14))[reg].mean():.3f} | '
          f'spec no-vmin {((V>Vsm+4)&(S<0.28))[reg].mean():.3f} | spec dv2 {((V>Vsm+2)&(S<0.35))[reg].mean():.3f}')
