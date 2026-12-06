import numpy as np, json, sys, os
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, wall_contacts, rep, G
from finder4 import cluster, scale_from
from finder5 import find5
rows=[]
for p in rep:
    path='/downloads/'+photo_for(p)
    if not os.path.exists(path): continue
    im=Image.open(path).convert('RGB'); cl,a=clean_image(im)
    t=cluster(wall_contacts(a)); fc=find5(cl)
    allx=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
    sp=[b-a_ for a_,b in zip(allx[:-1],allx[1:])]
    med_tooth=float(np.median(sp)) if sp else None
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from(sp)
    d=[];used=set();invented=[]
    for c in t:
        if not allx: continue
        cand=sorted(range(len(allx)),key=lambda j:abs(c['x']-allx[j]))
        j=next((j for j in cand if j not in used),cand[0])
        err=abs(c['x']-allx[j])
        if mmpp and err*mmpp<=6.0: d.append(err*mmpp); used.add(j)
    if med_tooth:
        for j,x in enumerate(allx):
            if j in used: continue
            near=min([abs(x-c['x']) for c in t]) if t else None
            if near is None or near>med_tooth: invented.append(x)
    rows.append(dict(plate=p,truth=len(t),found=len(allx),matched=len(d),invented=len(invented),
        med_mm=None if not d else float(np.median(d)),worst_mm=None if not d else float(max(d)),
        med_tooth_px=None if not med_tooth else int(med_tooth),invented_x=invented,found_x=allx))
    r=rows[-1]
    print(f"{p:10s} truth {r['truth']} found {r['found']} matched {r['matched']} invented {r['invented']} "
          f"(> one tooth width {r['med_tooth_px']} px) med {None if r['med_mm'] is None else round(r['med_mm'],2)} worst {None if r['worst_mm'] is None else round(r['worst_mm'],2)}")
T=sum(r['truth'] for r in rows);M=sum(r['matched'] for r in rows);F=sum(r['found'] for r in rows);I=sum(r['invented'] for r in rows)
print(f'totals: truth {T} matched {M} recall {M}/{T}, contacts reported {F}, invented {I}, precision {F-I}/{F}')
json.dump(rows,open('/tmp/precision5.json','w'),indent=1)
