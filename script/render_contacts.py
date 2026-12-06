import os
import numpy as np, json, sys
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import ink_masks, clean_image, find_contacts, photo_for, wall_contacts
import importlib
vc=json.load(open('/tmp/contact_validation.json'))
plates=['ex5x','c4278a6f','ec39b78c']
tiles=[]
for p in plates:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB')
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a)
    fc=find_contacts(clean)
    base=np.asarray(clean).copy()
    d=Image.fromarray(base); dr=ImageDraw.Draw(d)
    for ar in fc['arches']:
        dr.rectangle([0,ar['y0'],d.size[0]-1,ar['y1']],outline=(0,120,255))
        for c in ar['contacts']:
            dr.line([(c['x'],ar['y0']),(c['x'],ar['y1'])],fill=(255,0,0),width=3)
    # his wall strokes in green
    m=(blue|pen)
    base2=np.asarray(d).copy(); base2[m]=[0,200,0]
    d=Image.fromarray(base2); dr=ImageDraw.Draw(d)
    r=[x for x in vc if x['plate']==p][0]
    dr.text((10,10),'%s  finder contacts %d  his strokes %d  matched %d  median %s mm  worst %s mm'%(
        p,r['found_n'],r['truth_n'],r['matched'],r['med_mm'],r['worst_mm']),fill=(255,255,0))
    d.thumbnail((640,640))
    tiles.append(d)
Wd=sum(t.width for t in tiles); Hd=max(t.height for t in tiles)
out=Image.new('RGB',(Wd,Hd),(0,0,0)); x=0
for t in tiles: out.paste(t,(x,0)); x+=t.width
out.save('/downloads/contacts-validate.png')
print('saved',out.size)
