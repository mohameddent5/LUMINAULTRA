import os
import numpy as np, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, ink_masks
from mask_fix import arch_of
from band9 import plate_specular
from band3 import incisal_rows
for p in ['36e79a73','ec39b78c','e1618ec4','aff43226','ex5x']:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB')
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
    m=plate_specular(clean); em=m['em']; upper=arch=='upper'
    inc=incisal_rows(em,upper); H,W=em.shape
    med_h=float(np.median([np.ptp(np.where(em[:,x])[0]) for x in range(0,W,25) if em[:,x].any()]))
    minrun=max(8,int(0.05*med_h))
    anycol=0; runs=[]; maxrun=[]
    for x in range(W):
        if np.isnan(inc[x]): continue
        col=ndimage.binary_closing(m['spec'][:,x],np.ones(5))
        if col.any(): anycol+=1
        lab,n=ndimage.label(col)
        if n:
            sz=[int((lab==i).sum()) for i in range(1,n+1)]
            runs.append(max(sz)); maxrun.append(max(sz))
    runs=np.array(runs) if runs else np.array([0])
    print(f'{p:10s} {arch:5s} med crown {med_h:.0f}px minrun {minrun} | cols with any specular {anycol:4d}/{W} | '
          f'longest run per col: median {np.median(runs):.0f} p90 {np.percentile(runs,90):.0f} max {runs.max()} | cols with run>=minrun {int((runs>=minrun).sum())}')
