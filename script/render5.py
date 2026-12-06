import os
import numpy as np, json, sys
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import ink_masks, clean_image, photo_for, wall_contacts
from finder5 import find5
from finder4 import cluster
rows={r['plate']:r for r in json.load(open('/tmp/finder5.json'))}
tiles=[]
for p in ['ex5x','c4278a6f','3ec67f9a']:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB')
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a)
    fc=find5(clean)
    base=np.asarray(clean).copy(); base[blue|pen]=[0,200,0]
    d=Image.fromarray(base); dr=ImageDraw.Draw(d)
    for ar in fc['arches']:
        for c in ar['contacts']:
            dr.line([(c['x'],ar['y0']),(c['x'],ar['y1'])],fill=(255,0,0),width=3)
    r=rows.get(p,{})
    dr.rectangle([0,0,d.size[0]-1,16],fill=(0,0,0))
    dr.text((6,3),'%s  found %s  his strokes %s  matched %s  median %s mm'%(
        p,r.get('found_n'),r.get('truth_n'),r.get('matched'),r.get('med_mm')),fill=(255,255,0))
    d.thumbnail((620,620)); tiles.append(d)
Wd=sum(t.width for t in tiles); Hd=max(t.height for t in tiles)
out=Image.new('RGB',(Wd,Hd),(0,0,0)); x=0
for t in tiles: out.paste(t,(x,0)); x+=t.width
out.save('/downloads/contacts-embrasure.png'); print(out.size)
