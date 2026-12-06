"""Which arch is which, without his ink.

The height chain uses no ink anywhere except one place: deciding whether the enamel sits above or
below its incisal edge. That was taken from where his cyan and red strokes sit. Gum is the
high-red-excess tissue, so the arch is decided photometrically instead: if the red-excess mass over
the enamel's columns sits above the enamel's own centroid the arch is upper, else lower. Checked
against his ink's verdict on every plate.
"""
import numpy as np, sys, os
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask
from contact_finder import clean_image, photo_for, ink_masks, rep
from finder4 import medf
from mask_fix import arch_of

def arch_photo(im):
    a=np.asarray(im).astype(float)
    EX=a[...,0]-(a[...,1]+a[...,2])/2.0
    em=enamel_mask(im)
    if em.sum()<2000: return None
    cols=np.where(em.any(axis=0))[0]
    x0,x1=int(cols.min()),int(cols.max())
    ey=ndimage_centroid=np.average(np.where(em)[0],weights=None)
    sub=EX[:,x0:x1+1]
    gy=np.average(np.arange(sub.shape[0])[:,None]*np.clip(sub-30,0,None),weights=np.clip(sub-30,0,None)+1e-9)
    return 'upper' if gy<ey else 'lower'

if __name__=='__main__':
    agree=0; tot=0
    for p in rep:
        path='/downloads/'+photo_for(p)
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
        cyan,blue,red,pen=ink_masks(a); ink=arch_of(cyan,red)
        ph=arch_photo(clean)
        tot+=1; agree+=int(ink==ph)
        print(f"{p:10s} ink {str(ink):6s} photometric {str(ph):6s} {'agree' if ink==ph else 'DISAGREE'}")
    print(f'{agree}/{tot} plates agree with his ink')
