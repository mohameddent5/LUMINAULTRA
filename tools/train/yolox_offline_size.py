"""Offline score of a YOLOX ONNX on the nine dev plates at a chosen input size (labelled offline).

YOLOX export with decode_in_inference=True emits (1, N, 5+nc): cx, cy, w, h, obj, cls...
Boxes are in letterboxed 512x512 coordinates.
"""
import sys, json, numpy as np, onnxruntime as ort
from PIL import Image

onnx_path = sys.argv[1]
conf = float(sys.argv[2]) if len(sys.argv) > 2 else 0.3
S = int(sys.argv[3]) if len(sys.argv) > 3 else 512
iou_thr = 0.5
man = {i["name"]: i["photo"] for i in json.load(open("/downloads/border-manifest.private.json"))}
plates = ["ex2", "ex4", "ex5", "ex6", "ex7", "ex8", "ex9", "ex10", "ex12"]
sess = ort.InferenceSession(onnx_path, providers=["CPUExecutionProvider"])
inp = sess.get_inputs()[0].name

def letterbox(im):
    w, h = im.size
    r = min(S / w, S / h)
    nw, nh = int(round(w * r)), int(round(h * r))
    canvas = Image.new("RGB", (S, S), (114, 114, 114))
    canvas.paste(im.resize((nw, nh), Image.BILINEAR), ((S - nw) // 2, (S - nh) // 2))
    a = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    return a, r, (S - nw) // 2, (S - nh) // 2

def nms(boxes, scores, thr):
    order = scores.argsort()[::-1]; keep = []
    while order.size:
        i = order[0]; keep.append(i)
        if order.size == 1: break
        rest = order[1:]
        xx1 = np.maximum(boxes[i, 0], boxes[rest, 0]); yy1 = np.maximum(boxes[i, 1], boxes[rest, 1])
        xx2 = np.minimum(boxes[i, 2], boxes[rest, 2]); yy2 = np.minimum(boxes[i, 3], boxes[rest, 3])
        inter = np.clip(xx2 - xx1, 0, None) * np.clip(yy2 - yy1, 0, None)
        a1 = (boxes[i, 2] - boxes[i, 0]) * (boxes[i, 3] - boxes[i, 1])
        a2 = (boxes[rest, 2] - boxes[rest, 0]) * (boxes[rest, 3] - boxes[rest, 1])
        order = rest[inter / np.maximum(a1 + a2 - inter, 1e-9) <= thr]
    return keep

def med(a):
    a = sorted(a); return a[len(a) // 2] if a else 0

tot = [0, 0, 0]; per = {}
for n in plates:
    im = Image.open(man[n]).convert("RGB")
    a, r, px, py = letterbox(im)
    out = sess.run(None, {inp: a})[0][0]
    scores = out[:, 4] * (out[:, 5] if out.shape[1] > 5 else 1.0)
    m = scores > conf
    if not m.any():
        per[n] = (0, 0, 0); continue
    b = out[m, :4].copy(); s = scores[m]
    xy = np.stack([b[:, 0] - b[:, 2] / 2, b[:, 1] - b[:, 3] / 2, b[:, 0] + b[:, 2] / 2, b[:, 1] + b[:, 3] / 2], 1)
    keep = nms(xy, s, iou_thr)
    xy = xy[keep]
    # back to original image coords
    xy[:, [0, 2]] = (xy[:, [0, 2]] - px) / r
    xy[:, [1, 3]] = (xy[:, [1, 3]] - py) / r
    boxes = [{"x0": float(x0), "y0": float(y0), "x1": float(x1), "y1": float(y1), "conf": 1.0} for x0, y0, x1, y1 in xy]
    mw0 = med([b["x1"] - b["x0"] for b in boxes])
    B = sorted([b for b in boxes if b["x1"] - b["x0"] >= 0.5 * mw0], key=lambda b: b["x0"])
    if len(B) > 2:
        mwB = med([b["x1"] - b["x0"] for b in B]); span = B[-1]["x1"] - B[0]["x0"]
        exp = max(1, round(span / max(mwB, 1)))
        if len(B) > exp:
            B = sorted(B, key=lambda b: -b["conf"])[:exp]; B.sort(key=lambda b: b["x0"])
    edges = sorted([v for b in B for v in (b["x0"], b["x1"])])
    sc = 1280.0 / im.size[0]
    edges = [x * sc for x in edges]
    tr = json.load(open(f"/tmp/box/{n}.json"))["truth"]
    h12 = sum(1 for t in tr if any(abs(t - x) <= 12 for x in edges))
    h20 = sum(1 for t in tr if any(abs(t - x) <= 20 for x in edges))
    fa = sum(1 for x in edges if not any(abs(t - x) <= 20 for t in tr))
    per[n] = (h12, h20, fa)
    tot = [p + q for p, q in zip(tot, per[n])]
print(onnx_path, "conf", conf, "->", tot, "of 94")
print(" per plate hits12", {n: per[n][0] for n in plates})
