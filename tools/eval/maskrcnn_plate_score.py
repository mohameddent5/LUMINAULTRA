"""Score a Mask R-CNN checkpoint on the private plates, in the same border harness as the app capture.

  python3 tools/eval/maskrcnn_plate_score.py --ckpt out/maskrcnn.pth --truth tools/eval/plate-truth.json
  python3 tools/eval/maskrcnn_plate_score.py --preds /tmp/mask_preds.json --truth tools/eval/plate-truth.json

Borders come from the per-tooth mask extents, merged within 12 px, exactly as app_borders_score.py derives them
from the app's captured outlines, so the two numbers are comparable. Weights are test-only and never ship.
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image

SIZE = 512
OUTLINE_TOL = 12


def borders_of(extents):
    raw = sorted([e[0] for e in extents] + [e[1] for e in extents])
    mg = []
    for x in raw:
        if mg and x - mg[-1][-1] <= OUTLINE_TOL:
            mg[-1].append(x)
        else:
            mg.append([x])
    return [round(sum(g) / len(g)) for g in mg]


def score(tr, bd):
    return (sum(1 for t in tr if any(abs(t - b) <= 12 for b in bd)),
            sum(1 for t in tr if any(abs(t - b) <= 20 for b in bd)),
            sum(1 for b in bd if not any(abs(t - b) <= 20 for t in tr)))


def predict(ckpt, photo, conf):
    import torch
    from torchvision.models.detection import maskrcnn_resnet50_fpn_v2, MaskRCNN_ResNet50_FPN_V2_Weights
    from torchvision.models.detection.faster_rcnn import FastRCNNPredictor
    from torchvision.models.detection.mask_rcnn import MaskRCNNPredictor
    from torchvision.transforms import functional as F
    torch.set_num_threads(4)
    model = maskrcnn_resnet50_fpn_v2(weights=None)
    model.roi_heads.box_predictor = FastRCNNPredictor(model.roi_heads.box_predictor.cls_score.in_features, 2)
    model.roi_heads.mask_predictor = MaskRCNNPredictor(model.roi_heads.mask_predictor.conv5_mask.in_channels, 256, 2)
    sd = torch.load(ckpt, map_location='cpu')
    model.load_state_dict(sd['model'] if 'model' in sd else sd)
    model.eval()
    im = Image.open(photo).convert('RGB')
    W, H = im.size
    t = F.pil_to_tensor(im.resize((SIZE, SIZE), Image.BILINEAR)).float() / 255.0
    with torch.no_grad():
        out = model([t])[0]
    ext = []
    for m, s, b in zip(out['masks'].numpy()[:, 0], out['scores'].numpy(), out['boxes'].numpy()):
        if s < conf:
            continue
        mm = m > 0.5
        if mm.sum() < 40:
            continue
        xs = np.nonzero(mm.any(axis=0))[0]
        if len(xs) == 0:
            continue
        ext.append((round(float(xs.min()) * W / SIZE, 1), round(float(xs.max()) * W / SIZE, 1), float(s)))
    ext = sorted({(a, b) for a, b, _ in ext})
    return ext


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ckpt')
    ap.add_argument('--preds')
    ap.add_argument('--truth', default='tools/eval/plate-truth.json')
    ap.add_argument('--plates-dir', default='/downloads')
    ap.add_argument('--conf', type=float, default=0.5)
    a = ap.parse_args()
    truth = json.load(open(a.truth))
    preds = json.load(open(a.preds)) if a.preds else {}
    plates = [k for k in ('ex4', 'ex3', 'ex5x', 'ex6x') if k in truth]
    tot = [0, 0, 0]
    for p in plates:
        if p not in preds:
            preds[p] = predict(a.ckpt, os.path.join(a.plates_dir, truth[p]['photo']), a.conf)
        ext = preds[p]
        bd = borders_of([tuple(e[:2]) for e in ext])
        h = score(truth[p]['truth'], bd)
        tot = [tot[i] + h[i] for i in range(3)]
        print('%-5s teeth %d borders %s hits12 %d/%d hits20 %d false %d' % (p, len(ext), bd, h[0], len(truth[p]['truth']), h[1], h[2]))
    print('TOTAL hits12 %d hits20 %d false %d' % tuple(tot))
    if a.preds:
        json.dump(preds, open(a.preds, 'w'))


main()
