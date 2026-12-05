"""Check a YOLOX ONNX against its own training labels: per-GT best-IoU + overlay.

Usage: python3 tools/train/iou_check.py MODEL.onnx [SIZE] [NCONF] [NIMG]

Prints: median best IoU per GT box, share of GT with IoU>0.5, median predicted
w/h vs median GT w/h, median objectness of the matched prediction.
Saves /downloads/train-iou-<k>.png overlays (GT green, predictions red).
"""
import os, sys, json, glob, numpy as np, onnxruntime as ort
from PIL import Image, ImageDraw

onnx_path = sys.argv[1]
S = int(sys.argv[2]) if len(sys.argv) > 2 else 512
conf = float(sys.argv[3]) if len(sys.argv) > 3 else 0.1
NIMG = int(sys.argv[4]) if len(sys.argv) > 4 else 24

ann = json.load(open(os.environ.get('PKG', '/tmp/pkg') + '/annotations/instances_train2017.json'))
imgdir = os.environ.get('PKG', '/tmp/pkg') + '/images/train'
by_img = {}
for a in ann['annotations']:
    by_img.setdefault(a['image_id'], []).append(a['bbox'])
sess = ort.InferenceSession(onnx_path, providers=['CPUExecutionProvider'])
inp = sess.get_inputs()[0].name
print('input', sess.get_inputs()[0].shape, 'output', sess.get_outputs()[0].shape)

def letterbox(im):
    w, h = im.size
    r = min(S / w, S / h)
    nw, nh = int(round(w * r)), int(round(h * r))
    c = Image.new('RGB', (S, S), (114, 114, 114))
    c.paste(im.resize((nw, nh), Image.BILINEAR), ((S - nw) // 2, (S - nh) // 2))
    a = np.asarray(c, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    return a, r, (S - nw) // 2, (S - nh) // 2

def iou(a, b):
    xx1 = max(a[0], b[0]); yy1 = max(a[1], b[1]); xx2 = min(a[2], b[2]); yy2 = min(a[3], b[3])
    i = max(0.0, xx2 - xx1) * max(0.0, yy2 - yy1)
    return i / max((a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - i, 1e-9)

best_ious, pred_wh, gt_wh, objs = [], [], [], []
imgs = ann['images'][:NIMG]
for k, im0 in enumerate(imgs):
    im = Image.open(f"{imgdir}/{im0['file_name']}").convert('RGB')
    a, r, px, py = letterbox(im)
    out = sess.run(None, {inp: a})[0][0]
    obj = out[:, 4]
    keep = obj > conf
    if not keep.any():
        print(k, 'no detections above', conf); continue
    b = out[keep, :4]; o = obj[keep]
    xy = np.stack([b[:, 0]-b[:, 2]/2, b[:, 1]-b[:, 3]/2, b[:, 0]+b[:, 2]/2, b[:, 1]+b[:, 3]/2], 1)
    order = np.argsort(-o)[:200]
    xy = xy[order]; o = o[order]
    preds = [(float((x0-px)/r), float((y0-py)/r), float((x1-px)/r), float((y1-py)/r), float(oo)) for (x0, y0, x1, y1), oo in zip(xy, o)]
    gts = [(x, y, x+w, y+h) for x, y, w, h in by_img.get(im0['id'], [])]
    for g in gts:
        j = max(range(len(preds)), key=lambda i: iou(g, preds[i][:4])) if preds else None
        if j is None: continue
        v = iou(g, preds[j][:4])
        best_ious.append(v)
        gt_wh.append((g[2]-g[0], g[3]-g[1]))
        pred_wh.append((preds[j][2]-preds[j][0], preds[j][3]-preds[j][1]))
        objs.append(preds[j][4])
    if k < 3:
        ov = im.copy(); d = ImageDraw.Draw(ov)
        for g in gts:
            d.rectangle(g, outline=(0, 255, 0), width=2)
        for p in preds:
            d.rectangle(p[:4], outline=(255, 0, 0), width=2)
        d.text((4, 4), f"img {k}: {len(gts)} GT / {len(preds)} pred", fill=(255, 255, 0))
        ov.save(os.path.join(os.environ.get('OVERLAY_DIR', '/downloads'), f'train-iou-{k}.png'))

def med(v):
    v = sorted(v); return v[len(v)//2] if v else 0

n = len(best_ious)
print('GT boxes checked', n)
print('median best IoU %.3f' % med(best_ious))
print('share IoU>0.5 %.3f  >0.3 %.3f  >0.1 %.3f' % (
    sum(v > 0.5 for v in best_ious)/max(n,1), sum(v > 0.3 for v in best_ious)/max(n,1), sum(v > 0.1 for v in best_ious)/max(n,1)))
print('median GT w/h %.0fx%.0f  pred w/h %.0fx%.0f' % (med([w for w, _ in gt_wh]), med([h for _, h in gt_wh]), med([w for w, _ in pred_wh]), med([h for _, h in pred_wh])))
print('median matched objectness %.3f' % med(objs))
