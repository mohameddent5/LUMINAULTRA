import os
import numpy as np, json, sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import ink_masks, clean_image, find_contacts, photo_for, rep
out=[]
for p in rep:
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a)
    cx=sorted(set(np.where(cyan.any(axis=0))[0].tolist()))
    rx=sorted(set(np.where(red.any(axis=0))[0].tolist()))
    fc=find_contacts(clean); allx=sorted([c['x'] for ar in fc['arches'] for c in ar['contacts']])
    spans=[(allx[i],allx[i+1]) for i in range(len(allx)-1)]
    inside=lambda xs: sum(1 for x in xs if any(s<=x<=e for s,e in spans))
    out.append(dict(plate=p,cyan_cols=len(cx),cyan_in_spans=inside(cx),red_cols=len(rx),red_in_spans=inside(rx),
                    cyan_range=(min(cx),max(cx)) if cx else None, spans=[(round(s),round(e)) for s,e in spans]))
    print(f"{p:10s} cyan {len(cx):4d} cols, in spans {inside(cx):4d} range {out[-1]['cyan_range']} | red {len(rx):4d}, in spans {inside(rx):4d} | spans {out[-1]['spans']}")
json.dump(out,open('/tmp/cyan_cov.json','w'),indent=1)
