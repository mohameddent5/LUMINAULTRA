"""Per-tooth instance segmentation with torchvision Mask R-CNN (BSD-3), for the GitHub Actions runner.

The AGPL model we cannot ship is a segmentation fine-tune on the same CC BY polygons, so this trains a
permissive instance segmentation model on those polygons instead of on boxes derived from them.
Labels are YOLO-seg polygon files (class x1 y1 x2 y2 ... normalised). Test-only weights, never shipped.
"""
import os, sys, json, time, argparse, numpy as np, torch
from PIL import Image, ImageDraw
import torchvision
from torchvision.models.detection import (maskrcnn_resnet50_fpn_v2, MaskRCNN_ResNet50_FPN_V2_Weights,
                                          maskrcnn_mobilenet_v3_large_fpn, MaskRCNN_MobileNet_V3_Large_FPN_Weights)
from torchvision.models.detection.faster_rcnn import FastRCNNPredictor
from torchvision.models.detection.mask_rcnn import MaskRCNNPredictor
from torchvision.transforms import functional as F

S = int(os.environ.get('SIZE', '512'))
torch.set_num_threads(int(os.environ.get('THREADS', '4')))


def read_polys(path, w, h):
    polys = []
    if not os.path.exists(path):
        return polys
    for line in open(path):
        v = line.split()
        if len(v) < 7:
            continue
        pts = np.array([float(t) for t in v[1:]], dtype=np.float32)
        pts = pts.reshape(-1, 2) * np.array([w, h], dtype=np.float32)
        if len(pts) >= 3:
            polys.append(pts)
    return polys


class TeethSeg(torch.utils.data.Dataset):
    def __init__(self, root, split):
        self.root = root
        self.split = split
        self.img_dir = os.path.join(root, 'images', split)
        self.lab_dir = os.path.join(root, 'labels', split)
        self.names = sorted(f for f in os.listdir(self.img_dir) if f.lower().endswith(('.jpg', '.jpeg', '.png')))

    def __len__(self):
        return len(self.names)

    def __getitem__(self, i):
        n = self.names[i]
        im = Image.open(os.path.join(self.img_dir, n)).convert('RGB').resize((S, S), Image.BILINEAR)
        polys = read_polys(os.path.join(self.lab_dir, os.path.splitext(n)[0] + '.txt'), im.width, im.height)
        boxes, masks = [], []
        for p in polys:
            m = Image.new('L', (im.width, im.height), 0)
            ImageDraw.Draw(m).polygon([tuple(q) for q in p], fill=1)
            arr = np.array(m, dtype=np.uint8)
            if arr.sum() < 40:
                continue
            ys, xs = np.nonzero(arr)
            boxes.append([xs.min(), ys.min(), xs.max() + 1, ys.max() + 1])
            masks.append(arr)
        if not boxes:
            boxes = [[0.0, 0.0, 1.0, 1.0]]
            masks = [np.zeros((im.height, im.width), dtype=np.uint8)]
        target = {
            'boxes': torch.tensor(boxes, dtype=torch.float32),
            'labels': torch.ones(len(boxes), dtype=torch.int64),
            'masks': torch.tensor(np.stack(masks), dtype=torch.uint8),
            'area': torch.tensor([float(m.sum()) for m in masks], dtype=torch.float32),
            'iscrowd': torch.zeros(len(boxes), dtype=torch.int64),
        }
        return F.pil_to_tensor(im).float() / 255.0, target


def collate(batch):
    return tuple(zip(*batch))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.environ.get('DATA', 'data'))
    ap.add_argument('--epochs', type=int, default=int(os.environ.get('EPOCHS', '6')))
    ap.add_argument('--batch', type=int, default=int(os.environ.get('BATCH', '2')))
    ap.add_argument('--lr', type=float, default=float(os.environ.get('LR', '0.005')))
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--out', default=os.environ.get('OUT', 'out'))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    ds = TeethSeg(a.root, 'train')
    if a.limit:
        ds.names = ds.names[:a.limit]
    print('images', len(ds), 'size', S, flush=True)
    dl = torch.utils.data.DataLoader(ds, batch_size=a.batch, shuffle=True, collate_fn=collate, num_workers=0)

    arch = os.environ.get('ARCH', 'mobilenet')
    if arch == 'resnet50':
        model = maskrcnn_resnet50_fpn_v2(weights=MaskRCNN_ResNet50_FPN_V2_Weights.DEFAULT)
    else:
        model = maskrcnn_mobilenet_v3_large_fpn(weights=MaskRCNN_MobileNet_V3_Large_FPN_Weights.DEFAULT)
    print('arch', arch, flush=True)
    # swap the COCO 91-class heads for two classes (background, tooth) and keep the pretrained backbone
    model.roi_heads.box_predictor = FastRCNNPredictor(model.roi_heads.box_predictor.cls_score.in_features, 2)
    model.roi_heads.mask_predictor = MaskRCNNPredictor(model.roi_heads.mask_predictor.conv5_mask.in_channels, 256, 2)
    model.train()
    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.SGD(params, lr=a.lr, momentum=0.9, weight_decay=5e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, a.epochs * max(1, len(dl))))
    t0 = time.time()
    for ep in range(a.epochs):
        acc, n = 0.0, 0
        for imgs, targets in dl:
            loss = model(list(imgs), list(targets))
            total = sum(loss.values())
            opt.zero_grad()
            total.backward()
            torch.nn.utils.clip_grad_norm_(params, 10.0)
            opt.step()
            sched.step()
            acc += float(total.detach())
            n += 1
            if n % 20 == 0:
                print('ep %d step %d loss %.3f sec %.0f' % (ep + 1, n, acc / n, time.time() - t0), flush=True)
        print('epoch %d done loss %.3f sec %.0f' % (ep + 1, acc / max(1, n), time.time() - t0), flush=True)
        torch.save({'model': model.state_dict(), 'epoch': ep + 1}, os.path.join(a.out, 'maskrcnn.pth'))
    print('done', flush=True)


if __name__ == '__main__':
    main()
