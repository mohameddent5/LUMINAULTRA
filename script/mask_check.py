import os
import numpy as np, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, wall_contacts
from finder4 import cluster, medf
from finder7 import grown_enamel
from enamel_band import enamel_mask
for p in ['ex5x','c4278a6f']:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    t=cluster(wall_contacts(a))
    for name,em in (('brightness-cut (V>130)',enamel_mask(clean)),('grown (gthr24)',grown_enamel(clean)[0])):
        frac=em.sum(axis=1)/float(W)
        rows=np.where(frac>=0.05)[0]
        print(f'== {p} {name}: enamel frac {em.mean():.2f}, rows with enamel {rows.min()}-{rows.max()}, mean frac in 60-200 {frac[60:200].mean():.2f}')
        for c in t:
            x=int(round(c['x'])); col=em[:,x]
            ys=np.where(col)[0]
            print(f'   contact x{x}: enamel rows {ys.min() if len(ys) else None}-{ys.max() if len(ys) else None}, count {len(ys)}/{H}')
