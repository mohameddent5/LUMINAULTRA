from ultralytics import YOLO
import json
m=YOLO('yolo26n-seg_best-8b56298d.pt')
files={'060817':'20261207_060817-6bb20e31.jpg','053751':'20261207_053751-915883e4.jpg',
       '161929':'20261207_161929-41448861.jpg','045504':'20261206_045504-33e2ed72.jpg',
       '9cd530f5':'image-9cd530f5.jpg'}
names=m.names; want={'Central Incisor','Lateral Incisor','Canine'}
order=['t13','t12','t11','t21','t22','t23']
out={}
for tag,f in files.items():
    r=m.predict(f,imgsz=640,conf=0.15,retina_masks=True,verbose=False)[0]
    H,W=r.orig_shape
    polys=r.masks.xy if r.masks is not None else []
    c=[]
    for i,p in enumerate(polys):
        if names[int(r.boxes.cls[i])] not in want or len(p)<3: continue
        c.append(dict(name=names[int(r.boxes.cls[i])],conf=float(r.boxes.conf[i]),
            cx=float((p[:,0].min()+p[:,0].max())/2),cy=float((p[:,1].min()+p[:,1].max())/2),
            poly=[[round(float(x),1),round(float(y),1)] for x,y in p]))
    c.sort(key=lambda d:-d['conf']); keep=[]
    for d in c:
        if all(abs(d['cx']-q['cx'])>30 or abs(d['cy']-q['cy'])>30 for q in keep): keep.append(d)
    keep=keep[:6]; keep.sort(key=lambda d:d['cx'])
    out[tag]={'file':f,'size':[W,H],
              'teeth':{tid:{'label':d['name'],'conf':round(d['conf'],3),'polygon':d['poly']} for tid,d in zip(order,keep)}}
    print(tag, f, (W,H), len(keep), 'teeth:', [d['name'][:5] for d in keep])
json.dump(out,open('real-masks-five-frames.json','w'))
