"""Full-backbone YOLOX-tiny training with a plain loop, for a GitHub Actions CPU runner.

YOLOX's own DataLoader needs opencv and worker processes, which died silently on the runner, so this
loop reads the COCO json and the images with PIL and calls the YOLOX model's own training forward.

Augmentation is biased to zoom OUT, because the CC BY photos are close-up crops where a tooth measures
about 58x69 px at 512, while on a smile photo it is nearer 30x60: half the samples are a mosaic of four
images shrunk into quadrants, the rest a single image shrunk to 0.3-1.0 and padded. Test-only weights.
"""
import os, json, time, numpy as np, torch
from PIL import Image
from yolox.exp import Exp as BaseExp

EPOCHS = int(os.environ.get('EPOCHS', '30'))
BATCH = int(os.environ.get('BATCH', '8'))
DATA = os.environ.get('DATA', 'data')
OUT = os.environ.get('OUT', 'out')
LR = float(os.environ.get('LR', '0.01'))
MOSAIC = float(os.environ.get('MOSAIC', '0.5'))
S = 512
torch.set_num_threads(int(os.environ.get('THREADS', '4')))
os.makedirs(OUT, exist_ok=True)
rng = np.random.RandomState(0)


class Exp(BaseExp):
    def __init__(self):
        super().__init__()
        self.depth = 0.33
        self.width = 0.375
        self.num_classes = 1
        self.input_size = (S, S)


def place(im, boxes, s, rx, ry, rw, rh):
    """Scale the image by s, fit it inside the region (rx, ry, rw, rh) with a random offset, return the
    canvas-space array plus the transformed boxes."""
    nw, nh = max(8, int(round(S * s))), max(8, int(round(S * s)))
    im = im.resize((nw, nh), Image.BILINEAR)
    if nw > rw or nh > rh:
        # crop a region-sized window and paste it exactly over the region, so the paste position is the
        # region origin and the box offset is that origin minus the crop offset
        cw, ch = min(nw, rw), min(nh, rh)
        ox = rng.randint(0, nw - cw + 1)
        oy = rng.randint(0, nh - ch + 1)
        im = im.crop((ox, oy, ox + cw, oy + ch))
        px, py = rx, ry
        sx, sy = rx - ox, ry - oy
    else:
        px = rx + rng.randint(0, rw - nw + 1)
        py = ry + rng.randint(0, rh - nh + 1)
        sx, sy = px, py
    out = []
    for bb in boxes:
        x1 = bb[1] * s + sx; y1 = bb[2] * s + sy
        x2 = bb[3] * s + sx; y2 = bb[4] * s + sy
        cx1, cy1 = max(rx, x1), max(ry, y1)
        cx2, cy2 = min(rx + rw, x2), min(ry + rh, y2)
        if cx2 - cx1 >= 6 and cy2 - cy1 >= 6:
            out.append([0.0, cx1, cy1, cx2, cy2])
    return im, (px, py), out


def augment(samples):
    canvas = Image.new('RGB', (S, S), (114, 114, 114))
    boxes = []
    if len(samples) == 4 and rng.rand() < MOSAIC:
        half = S // 2
        for k, (path, bx) in enumerate(samples):
            im = Image.open(path).convert('RGB')
            rx, ry = (0, 0) if k in (0, 2) else (half, 0)
            ry = 0 if k in (0, 1) else half
            s = rng.uniform(0.45, 0.95)
            tile, (px, py), tb = place(im, bx, s, rx, ry, half, half)
            canvas.paste(tile, (px, py))
            boxes.extend(tb)
    else:
        path, bx = samples[0]
        im = Image.open(path).convert('RGB')
        s = rng.uniform(0.3, 1.0)
        tile, (px, py), tb = place(im, bx, s, 0, 0, S, S)
        canvas.paste(tile, (px, py))
        boxes = tb
    a = np.asarray(canvas, dtype=np.float32) / 255.0
    if rng.rand() < 0.5:
        a = a[:, ::-1, :].copy()
        boxes = [[0.0, S - b[3], b[1], S - b[2], b[4]] for b in boxes]
    # YOLOX's head reads label columns 1:5 as cx, cy, w, h in pixels (yolo_head.get_losses line 299),
    # not x1, y1, x2, y2: passing xyxy trained the box branch to regress w = x2 and h = y2, which is why
    # every prediction came out ~300 px wide.
    boxes = [[b[0], (b[1] + b[3]) / 2.0, (b[2] + b[4]) / 2.0, b[3] - b[1], b[4] - b[2]] for b in boxes]
    return a.transpose(2, 0, 1), boxes


exp = Exp()
model = exp.get_model()
pre = os.environ.get('PRETRAINED', '/tmp/yolox_tiny.pth')
if os.path.exists(pre):
    sd = torch.load(pre, map_location='cpu', weights_only=False)['model']
    tgt = model.state_dict()
    sd = {k: v for k, v in sd.items() if k in tgt and tgt[k].shape == v.shape}
    model.load_state_dict(sd, strict=False)
    print('pretrained keys loaded', len(sd), 'of', len(tgt), flush=True)

ann = json.load(open(f'{DATA}/annotations/instances_train2017.json'))
names = {i['id']: i['file_name'] for i in ann['images']}
by = {n: [] for n in names.values()}
for a in ann['annotations']:
    if a.get('iscrowd'):
        continue
    x, y, w, h = a['bbox']
    by[names[a['image_id']]].append([0.0, x, y, x + w, y + h])
# 4.1% of the boxes are oversized: their median is 108x151 px at 512 against 58x69 for a tooth, they sit
# in 40% of the images, and on a training image the strongest predictions match them, not the teeth. Drop
# anything wider or taller than MAXWH so the model learns one box per tooth.
MAXWH = float(os.environ.get('MAXWH', '150'))
kept = dropped = 0
for n, b in list(by.items()):
    keep = [x for x in b if (x[3] - x[1]) <= MAXWH and (x[4] - x[2]) <= MAXWH]
    dropped += len(b) - len(keep)
    kept += len(keep)
    by[n] = keep
items = [(f'{DATA}/train2017/{n}', b) for n, b in by.items() if b and os.path.exists(f'{DATA}/train2017/{n}')]
print('train images', len(items), 'boxes kept', kept, 'oversized dropped', dropped, 'mosaic prob', MOSAIC, flush=True)

opt = torch.optim.SGD(model.parameters(), lr=LR, momentum=0.9, weight_decay=5e-4, nesterov=True)
sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, EPOCHS))
steps_per = max(1, len(items) // BATCH)
t0 = time.time()
for ep in range(EPOCHS):
    model.train()
    idx = rng.permutation(len(items))
    acc, n, acc_fg, acc_gt = 0.0, 0, 0.0, 0.0
    for s in range(steps_per):
        sel = [items[i] for i in idx[s * BATCH:(s + 1) * BATCH]]
        if MOSAIC > 0:
            groups = [sel[i:i + 4] if i + 4 <= len(sel) else sel[i:] for i in range(0, len(sel), 4)]
        else:
            groups = [[x] for x in sel]
        imgs, labs = [], []
        for g in groups:
            a, b = augment(g)
            imgs.append(a)
            labs.append(b)
        maxg = max([len(b) for b in labs] + [1])
        L = torch.zeros(len(labs), maxg, 5)
        for i, b in enumerate(labs):
            if b:
                L[i, :len(b)] = torch.tensor(b, dtype=torch.float32)
        x = torch.from_numpy(np.stack(imgs, 0))
        out = model(x, L)
        loss = out['total_loss']
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 10.0)
        opt.step()
        acc += float(loss.detach())
        acc_fg += float(out['num_fg'])
        acc_gt += float((L.sum(dim=2) > 0).sum())
        n += 1
        if s % 20 == 0:
            print('ep %d step %d/%d loss %.3f fg/gt %.2f boxes %.0f lr %.5f sec %.0f' % (
                ep + 1, s, steps_per, acc / n, acc_fg / n, acc_gt / n, opt.param_groups[0]['lr'],
                time.time() - t0), flush=True)
    sched.step()
    print('epoch %d done loss %.3f sec %.0f' % (ep + 1, acc / max(1, n), time.time() - t0), flush=True)
    torch.save({'model': model.state_dict(), 'epoch': ep + 1}, f'{OUT}/ckpt.pth')

model.eval()
for size in (512, 768):
    p = f'{OUT}/yolox_ci_{size}.onnx'
    torch.onnx.export(model, torch.zeros(1, 3, size, size), p, opset_version=11,
                      input_names=['images'], output_names=['outputs'],
                      dynamic_axes={'images': {0: 'batch'}, 'outputs': {0: 'batch'}}, dynamo=False)
    print('exported', p, os.path.getsize(p), flush=True)
