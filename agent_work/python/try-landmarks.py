from ultralytics import YOLO
import json, numpy as np
m = YOLO('yolo26n-seg_best-8b56298d.pt')
P = 'image-9cd530f5.jpg'
r = m.predict(P, imgsz=640, conf=0.15, retina_masks=True, verbose=False)[0]
names = m.names; H, W = r.orig_shape
polys = r.masks.xy if r.masks is not None else []
cls = r.boxes.cls.tolist(); cf = r.boxes.conf.tolist()
want = {'Central Incisor','Lateral Incisor','Canine'}
cands = []
for i,(c,p) in enumerate(zip(cls,polys)):
    if names[int(c)] not in want or len(p) < 3: continue
    cands.append(dict(name=names[int(c)], conf=float(cf[i]), cx=float((p[:,0].min()+p[:,0].max())/2),
                      cy=float((p[:,1].min()+p[:,1].max())/2), poly=p.tolist()))
cands.sort(key=lambda d: -d['conf'])
# keep non-overlapping masks, best conf first
keep = []
for d in cands:
    if all(abs(d['cx']-q['cx']) > 30 or abs(d['cy']-q['cy']) > 30 for q in keep):
        keep.append(d)
keep = keep[:6]
keep.sort(key=lambda d: d['cx'])
order = ['t13','t12','t11','t21','t22','t23']
print('picked:', [(order[k], d['name'], round(d['conf'],3), round(d['cx'])) for k,d in enumerate(keep)])
teeth = {}
for tid, d in zip(order, keep):
    p = np.array(d['poly'])
    y0, y1 = p[:,1].min(), p[:,1].max()
    band = p[(p[:,1] >= y0 + 0.55*(y1-y0)) & (p[:,1] <= y1)]
    x0, x1 = band[:,0].min(), band[:,0].max()
    teeth[tid] = dict(conf=d['conf'], cx=float((x0+x1)/2), width=float(x1-x0),
                      incisalY=float(y1), zenithY=float(y0), length=float(y1-y0))
json.dump({'W':W,'H':H,'teeth':teeth}, open('/tmp/real-obs.json','w'))
for k in order: print(k, {kk: round(v,1) for kk,v in teeth[k].items()})
