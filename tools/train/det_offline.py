"""Offline detector scoring on the nine dev plates, same script for any ONNX detector.

Boxes -> edges using the app's border rule (box edges, narrow-box filter, span/median cap),
then scored at 12 px and 20 px against the hand marks. Labelled offline: this is not the app path.
"""
import sys, json, numpy as np, types
tv = types.ModuleType('torchvision'); tv.__version__ = '0.0'; sys.modules['torchvision'] = tv

import torch as _t
_tvops = types.ModuleType('torchvision.ops')
def _nms(boxes, scores, iou_thres):
    b = boxes.cpu().numpy(); sc = scores.cpu().numpy()
    order = sc.argsort()[::-1]; keep = []
    while order.size:
        i = order[0]; keep.append(int(i))
        if order.size == 1: break
        rest = order[1:]
        xx1 = np.maximum(b[i,0], b[rest,0]); yy1 = np.maximum(b[i,1], b[rest,1])
        xx2 = np.minimum(b[i,2], b[rest,2]); yy2 = np.minimum(b[i,3], b[rest,3])
        w = np.clip(xx2-xx1, 0, None); h = np.clip(yy2-yy1, 0, None)
        inter = w*h
        a1 = (b[i,2]-b[i,0])*(b[i,3]-b[i,1]); a2 = (b[rest,2]-b[rest,0])*(b[rest,3]-b[rest,1])
        iou = inter/np.maximum(a1+a2-inter, 1e-9)
        order = rest[iou <= iou_thres]
    return _t.tensor(keep, dtype=_t.long)
_tvops.nms = _nms
def _iou(b1, b2):
    b1 = b1.cpu().numpy(); b2 = b2.cpu().numpy()
    lt = np.maximum(b1[:,None,:2], b2[None,:,:2]); rb = np.minimum(b1[:,None,2:], b2[None,:,2:])
    wh = np.clip(rb-lt, 0, None); inter = wh[...,0]*wh[...,1]
    a1 = ((b1[:,2]-b1[:,0])*(b1[:,3]-b1[:,1]))[:,None]; a2 = ((b2[:,2]-b2[:,0])*(b2[:,3]-b2[:,1]))[None,:]
    return _t.from_numpy(inter/np.maximum(a1+a2-inter, 1e-9))
_tvops.box_iou = _iou
tv.ops = _tvops
sys.modules['torchvision.ops'] = _tvops
from ultralytics import YOLO

onnx_path = sys.argv[1]
conf = float(sys.argv[2]) if len(sys.argv) > 2 else 0.6
man = {i["name"]: i["photo"] for i in json.load(open("/downloads/border-manifest.private.json"))}
plates = ["ex2", "ex4", "ex5", "ex6", "ex7", "ex8", "ex9", "ex10", "ex12"]
m = YOLO(onnx_path, task="detect" if "yolox" in onnx_path.lower() else "segment")

def med(a):
    a = sorted(a); return a[len(a) // 2] if a else 0

tot = [0, 0, 0]
per = {}
for n in plates:
    r = m.predict(man[n], imgsz=512, conf=conf, verbose=False)[0]
    boxes = []
    if r.boxes is not None and len(r.boxes):
        xyxy = r.boxes.xyxy.cpu().numpy()
        for (x0, y0, x1, y1) in xyxy:
            boxes.append({"x0": float(x0), "y0": float(y0), "x1": float(x1), "y1": float(y1), "conf": 1.0})
    if not boxes:
        per[n] = (0, 0, 0); continue
    mw0 = med([b["x1"] - b["x0"] for b in boxes])
    B = [b for b in boxes if b["x1"] - b["x0"] >= 0.5 * mw0]
    B.sort(key=lambda b: b["x0"])
    if len(B) > 2:
        mwB = med([b["x1"] - b["x0"] for b in B])
        span = B[-1]["x1"] - B[0]["x0"]
        exp = max(1, round(span / max(mwB, 1)))
        if len(B) > exp:
            B = sorted(B, key=lambda b: -b["conf"])[:exp]; B.sort(key=lambda b: b["x0"])
    edges = sorted([v for b in B for v in (b["x0"], b["x1"])])
    # harness scores at 1280 width; ultralytics predicts at native size, so scale
    W = r.orig_shape[1]; sc = 1280.0 / W
    edges = [x * sc for x in edges]
    tr = json.load(open(f"/tmp/box/{n}.json"))["truth"]
    h12 = sum(1 for t in tr if any(abs(t - x) <= 12 for x in edges))
    h20 = sum(1 for t in tr if any(abs(t - x) <= 20 for x in edges))
    fa = sum(1 for x in edges if not any(abs(t - x) <= 20 for t in tr))
    per[n] = (h12, h20, fa)
    tot = [a + b for a, b in zip(tot, per[n])]
print(onnx_path, "conf", conf, "->", tot, "of 94")
print(" per plate", {n: per[n][0] for n in plates})
