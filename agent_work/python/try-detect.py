from ultralytics import YOLO
import json, sys
m = YOLO('yolo26n-seg_best-8b56298d.pt')
print('names:', m.names)
for p in ['image-5facbbc0.jpg','image-9cd530f5.jpg']:
    r = m.predict(p, imgsz=640, conf=0.15, verbose=False)[0]
    print('\n==', p, r.orig_shape)
    boxes = r.boxes
    idx = boxes.cls.tolist(); cf = boxes.conf.tolist(); xy = boxes.xyxy.tolist()
    for i in sorted(range(len(idx)), key=lambda k: -cf[k]):
        print(f"  {m.names[int(idx[i])]:>10} {cf[i]:.3f}  {[round(v) for v in xy[i]]}")
