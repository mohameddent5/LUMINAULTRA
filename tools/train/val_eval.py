"""Val-split check of a YOLOX ONNX on the CC BY teeth dataset: precision/recall at IoU 0.5.

Usage: python3 tools/train/val_eval.py MODEL.onnx [SIZE] [CONF]

Distinct from the dev-plate score: this is the dataset's own 18-image val split.
"""
import os, sys, json, numpy as np, onnxruntime as ort
from PIL import Image

onnx_path = sys.argv[1]
S = int(sys.argv[2]) if len(sys.argv) > 2 else 512
conf = float(sys.argv[3]) if len(sys.argv) > 3 else 0.3

ann = json.load(open(os.environ.get('PKG', '/tmp/pkg') + '/annotations/instances_val2017.json'))
imgdir = os.environ.get('PKG', '/tmp/pkg') + '/images/valid'
by_img = {}
for a in ann['annotations']:
    by_img.setdefault(a['image_id'], []).append(a['bbox'])
sess = ort.InferenceSession(onnx_path, providers=['CPUExecutionProvider'])
inp = sess.get_inputs()[0].name


def letterbox(im):
    w, h = im.size
    r = min(S / w, S / h)
    nw, nh = int(round(w * r)), int(round(h * r))
    c = Image.new('RGB', (S, S), (114, 114, 114))
    c.paste(im.resize((nw, nh), Image.BILINEAR), ((S - nw) // 2, (S - nh) // 2))
    return np.asarray(c, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0, r, (S - nw) // 2, (S - nh) // 2


def nms(boxes, scores, thr=0.5):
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


def iou(a, b):
    xx1 = max(a[0], b[0]); yy1 = max(a[1], b[1]); xx2 = min(a[2], b[2]); yy2 = min(a[3], b[3])
    i = max(0.0, xx2 - xx1) * max(0.0, yy2 - yy1)
    return i / max((a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - i, 1e-9)


TP = FP = FN = 0
for im0 in ann['images']:
    im = Image.open(f"{imgdir}/{im0['file_name']}").convert('RGB')
    a, r, px, py = letterbox(im)
    out = sess.run(None, {inp: a})[0][0]
    obj = out[:, 4]
    m = obj > conf
    if m.any():
        b = out[m, :4]; o = obj[m]
        xy = np.stack([b[:, 0]-b[:, 2]/2, b[:, 1]-b[:, 3]/2, b[:, 0]+b[:, 2]/2, b[:, 1]+b[:, 3]/2], 1)
        keep = nms(xy, o)
        xy = xy[keep]; o = o[keep]
        preds = [((x0-px)/r, (y0-py)/r, (x1-px)/r, (y1-py)/r) for x0, y0, x1, y1 in xy]
        order = np.argsort(-o)
        preds = [preds[i] for i in order]
    else:
        preds = []
    gts = [(x, y, x+w, y+h) for x, y, w, h in by_img.get(im0['id'], [])]
    used = set()
    for p in preds:
        j = max(range(len(gts)), key=lambda k: iou(gts[k], p)) if gts else None
        if j is not None and j not in used and iou(gts[j], p) >= 0.5:
            used.add(j); TP += 1
        else:
            FP += 1
    FN += len(gts) - len(used)

P = TP / max(TP + FP, 1); R = TP / max(TP + FN, 1)
print('val images %d  TP %d FP %d FN %d' % (len(ann['images']), TP, FP, FN))
print('precision %.3f  recall %.3f  F1 %.3f  (conf %.2f, size %d)' % (P, R, 2*P*R/max(P+R, 1e-9), conf, S))
