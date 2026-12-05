"""Score a YOLOX ONNX on the rebuilt dev plates (labelled offline).

Usage: python3 tools/train/plate_score.py MODEL.onnx PLATES.json [SIZE] [CONF]

PLATES.json: [{"name": str, "photo": path, "truth": [x, ...]}, ...]
truth = interproximal/outer border x positions in 1280-wide coordinates.
Prints per plate and the total of [hits12, hits20, false] with the same edge
extraction as yolox_offline_size.py (median-width filter, expected-count trim).
"""
import sys, json, numpy as np, onnxruntime as ort
from PIL import Image

onnx_path = sys.argv[1]
plates = json.load(open(sys.argv[2]))
S = int(sys.argv[3]) if len(sys.argv) > 3 else 512
conf = float(sys.argv[4]) if len(sys.argv) > 4 else 0.3
iou_thr = 0.5
sess = ort.InferenceSession(onnx_path, providers=['CPUExecutionProvider'])
inp = sess.get_inputs()[0].name


def letterbox(im):
    w, h = im.size
    r = min(S / w, S / h)
    nw, nh = int(round(w * r)), int(round(h * r))
    canvas = Image.new('RGB', (S, S), (114, 114, 114))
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
for pl in plates:
    im = Image.open(pl['photo']).convert('RGB')
    a, r, px, py = letterbox(im)
    out = sess.run(None, {inp: a})[0][0]
    scores = out[:, 4] * (out[:, 5] if out.shape[1] > 5 else 1.0)
    m = scores > conf
    if not m.any():
        per[pl['name']] = (0, 0, 0); continue
    b = out[m, :4].copy(); s = scores[m]
    xy = np.stack([b[:, 0] - b[:, 2] / 2, b[:, 1] - b[:, 3] / 2, b[:, 0] + b[:, 2] / 2, b[:, 1] + b[:, 3] / 2], 1)
    keep = nms(xy, s, iou_thr)
    xy = xy[keep]
    xy[:, [0, 2]] = (xy[:, [0, 2]] - px) / r
    xy[:, [1, 3]] = (xy[:, [1, 3]] - py) / r
    boxes = [{'x0': float(x0), 'y0': float(y0), 'x1': float(x1), 'y1': float(y1), 'conf': 1.0} for x0, y0, x1, y1 in xy]
    mw0 = med([bb['x1'] - bb['x0'] for bb in boxes])
    B = sorted([bb for bb in boxes if bb['x1'] - bb['x0'] >= 0.5 * mw0], key=lambda bb: bb['x0'])
    if len(B) > 2:
        mwB = med([bb['x1'] - bb['x0'] for bb in B]); span = B[-1]['x1'] - B[0]['x0']
        exp = max(1, round(span / max(mwB, 1)))
        if len(B) > exp:
            B = sorted(B, key=lambda bb: -bb['conf'])[:exp]; B.sort(key=lambda bb: bb['x0'])
    edges = sorted([v for bb in B for v in (bb['x0'], bb['x1'])])
    sc = 1280.0 / im.size[0]
    edges = [x * sc for x in edges]
    tr = pl['truth']
    h12 = sum(1 for t in tr if any(abs(t - x) <= 12 for x in edges))
    h20 = sum(1 for t in tr if any(abs(t - x) <= 20 for x in edges))
    fa = sum(1 for x in edges if not any(abs(t - x) <= 20 for t in tr))
    per[pl['name']] = (h12, h20, fa)
    tot = [p + q for p, q in zip(tot, per[pl['name']])]
    print('%-6s truth %2d edges %2d  hits12 %2d hits20 %2d false %2d' % (pl['name'], len(tr), len(edges), h12, h20, fa), flush=True)
print('TOTAL', tot, 'of', sum(len(p['truth']) for p in plates), '(hits12, hits20, false)')
