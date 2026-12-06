import numpy as np, sys, os, json
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import photo_for, ink_masks
from finder5 import find5
from contact_finder import clean_image
from scipy import ndimage
for p in ['c4278a6f','ex5x']:
    a=np.asarray(Image.open('/downloads/'+photo_for(p)).convert('RGB')).astype(float)
    cyan,blue,red,pen=ink_masks(a)
    im=Image.fromarray(a.astype(np.uint8)).convert('RGB'); d=ImageDraw.Draw(im)
    for m,col in ((blue,(0,0,255)),(pen,(0,0,0)),(cyan,(0,255,255)),(red,(255,0,0))):
        lab,n=ndimage.label(ndimage.binary_dilation(m,np.ones((5,5))))
        for i,sl in enumerate(ndimage.find_objects(lab),1):
            part=(lab[sl]==i); ar=int(part.sum())
            h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
            if ar>=120 and h>=25 and w<=70:
                x=(sl[1].start+sl[1].stop)//2
                d.rectangle([sl[1].start,sl[0].start,sl[1].stop,sl[0].stop],outline=col,width=3)
                d.text((x-10,sl[0].start-12),str(x),fill=col)
    clean,_=clean_image(Image.open('/downloads/'+photo_for(p)).convert('RGB'))
    fc=find5(clean)
    for ar in fc['arches']:
        for c in ar['contacts']:
            d.line([(c['x'],ar['y0']),(c['x'],ar['y1'])],fill=(0,255,0),width=2)
            d.text((c['x']+4,ar['y0']+4),'F%d'%c['x'],fill=(0,255,0))
    out='/downloads/inv-%s.png'%p
    im.save(out); print(out, im.size)
