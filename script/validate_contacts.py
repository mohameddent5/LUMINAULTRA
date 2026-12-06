import os
"""Contact finder vs his wall strokes. Error in px and in mm, per plate, per arch.
Scale per plate: paper apparent-width prior (Perez 2019, Abdulkarim 2025) fitted to the
finder's own teeth, class by width rank; stated per plate because these plates carry no ruler."""
import numpy as np, json, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import wall_contacts, clean_image, find_contacts, photo_for, rep, truth, G
from enamel_band import CROWN_MM
from PIL import Image
def cluster(t):
    if len(t)<2: return t
    seps=[b['x']-a['x'] for a,b in zip(t[:-1],t[1:])]
    med=float(np.median(seps)); cl=[[t[0]]]
    for b,d in zip(t[1:],seps):
        if d<0.55*med: cl[-1].append(b)
        else: cl.append([b])
    return [dict(x=float(np.mean([c['x'] for c in g]))) for g in cl]
def scale_from(spans):
    w=np.array(sorted(spans,reverse=True),float)
    if len(w)<2: return None
    cls=[1,1,2,2,3,3,3,3,3,3]
    est=[CROWN_MM[cls[min(i,len(cls)-1)]][2]/s for i,s in enumerate(w)]
    return float(np.median(est))
rows=[]
for p in rep:
    path='/downloads/'+photo_for(p); im=Image.open(path).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    t=cluster(wall_contacts(a)); fc=find_contacts(clean)
    per_arch=[]
    for ai,ar in enumerate(fc['arches']):
        xs=sorted(c['x'] for c in ar['contacts'])
        spans=[b-a_ for a_,b in zip(xs[:-1],xs[1:])]
        per_arch.append(dict(arch=ai,y0=ar['y0'],y1=ar['y1'],n=len(xs),xs=[round(x) for x in xs],
                             min_span=int(min(spans)) if spans else None,mmpx=scale_from(spans)))
    allx=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
    allsp=[b-a_ for a_,b in zip(allx[:-1],allx[1:])]
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else (scale_from(allsp) if allsp else None)
    src='calibrated' if p in G else 'paper apparent-width prior'
    d=[];miss=[];used=set()
    for c in t:
        if not allx: miss.append(c['x']); continue
        cand=sorted(range(len(allx)),key=lambda j:abs(c['x']-allx[j]))
        j=next((j for j in cand if j not in used),cand[0])
        err=abs(c['x']-allx[j])
        if mmpp and err*mmpp<=6.0: d.append((err,err*mmpp)); used.add(j)
        else: miss.append(c['x'])
    unconf=[allx[j] for j in range(len(allx)) if j not in used]
    rows.append(dict(plate=p,size=[W,H],mmpx=None if not mmpp else round(mmpp,4),scale=src,
        truth_n=len(t),found_n=len(allx),matched=len(d),
        med_px=None if not d else round(float(np.median([x[0] for x in d])),1),
        worst_px=None if not d else round(float(max(x[0] for x in d)),1),
        med_mm=None if not d else round(float(np.median([x[1] for x in d])),2),
        worst_mm=None if not d else round(float(max(x[1] for x in d)),2),
        missed=[round(x) for x in miss],unconfirmed=len(unconf),
        min_tooth_px=int(min(allsp)) if allsp else None,
        floor_ok=bool(allsp) and min(allsp)>=40, arches=per_arch))
    r=rows[-1]; f=lambda v:'n/a' if v is None else f'{v:.2f}'
    print(f"{p:10s} mm/px {f(mmpp)} truth {len(t):2d} found {len(allx):2d} matched {len(d):2d} "
          f"med {f(r['med_mm']):>5}mm/{r['med_px']}px worst {f(r['worst_mm']):>5}mm/{r['worst_px']}px "
          f"missed {len(miss)} unconf {len(unconf)} min tooth {r['min_tooth_px']} floor {'ok' if r['floor_ok'] else 'FAIL'}")
    if miss and allx: print('    missed', [round(x) for x in miss], '-> nearest', [round(min(allx,key=lambda q:abs(q-x))) for x in miss])
pooled=[x[1] for r in rows for x in []]
allerr=[r['med_mm'] for r in rows if r['med_mm'] is not None]
print('pooled median of per-plate medians: %.2f mm over %d plates; worst single contact %.2f mm'%(
      float(np.median(allerr)),len(allerr),max(r['worst_mm'] for r in rows if r['worst_mm'] is not None)))
json.dump(rows,open('/tmp/contact_validation.json','w'),indent=1)
