import os
import numpy as np, json, sys
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, wall_contacts, rep, G
from finder4 import cluster, scale_from
from finder7 import grown_enamel, find7
for kw in ({'gthr':45,'seed_v':120},{'gthr':60,'seed_v':120},{'gthr':45,'seed_v':100}):
    im=Image.open('/downloads/'+photo_for('ex5x')).convert('RGB'); clean,a=clean_image(im)
    em,_=grown_enamel(clean,**kw)
    col=em[:,588]; ys=np.where(col)[0]
    print('params',kw,'ex5x x588 enamel rows',ys.min(),ys.max(),'count',len(ys))
    rows=[];tot=0;mat=0;inv=0
    for p in rep:
        path='/downloads/'+photo_for(p)
        import os
        if not os.path.exists(path): continue
        im=Image.open(path).convert('RGB'); cl,aa=clean_image(im)
        t=cluster(wall_contacts(aa)); fc=find7(cl,**kw)
        allx=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
        sp=[b-a_ for a_,b in zip(allx[:-1],allx[1:])]
        med_tooth=float(np.median(sp)) if sp else None
        mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from(sp)
        d=[];used=set();invp=0
        for c in t:
            if not allx: continue
            cand=sorted(range(len(allx)),key=lambda j:abs(c['x']-allx[j]))
            j=next((j for j in cand if j not in used),cand[0])
            err=abs(c['x']-allx[j])
            if mmpp and err*mmpp<=6.0: d.append(err*mmpp); used.add(j)
        if med_tooth:
            for j,x in enumerate(allx):
                if j in used: continue
                if not t or min(abs(x-c['x']) for c in t)>med_tooth: invp+=1
        rows.append(dict(plate=p,med=None if not d else float(np.median(d)),worst=None if not d else float(max(d)),
                         n=len(d),truth=len(t),found=len(allx),inv=invp))
        tot+=len(t); mat+=len(d); inv+=invp
    ok=[r['med'] for r in rows if r['med'] is not None]
    print('   recall %d/%d, found %d, invented %d, median %s, worst %s'%(mat,tot,sum(r['found'] for r in rows),inv,
        None if not ok else round(float(np.median(ok)),2), None if not ok else round(max(r['worst'] for r in rows if r['worst'] is not None),2)))
