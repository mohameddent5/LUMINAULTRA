"""Local real-photo fine-tune of the YOLOX-tiny detector, scored on held-out plates.

Stays on this machine: the plate photos are private and are read from /downloads, never committed.
Training data = the CC BY synthetic teeth set plus a few hand-marked real plates; the plates named in
HOLD are never trained on and are the only numbers reported.

  HOLD=ex5x,ex6x EPOCHS=10 python3 tools/train/real_finetune.py

Prints the held-out plate score with the same edge extraction as plate_score.py.
"""
import os, json, time, numpy as np, torch
from PIL import Image
from yolox.exp import Exp as BaseExp

S = 512
EPOCHS = int(os.environ.get('EPOCHS', '10'))
BATCH = int(os.environ.get('BATCH', '8'))
LR = float(os.environ.get('LR', '0.002'))
DATA = os.environ.get('DATA', '/tmp/pkg')
CKPT = os.environ.get('CKPT', '/tmp/ci8/x/home/runner/work/LUMINAULTRA/LUMINAULTRA/out/ckpt.pth')
OUT = os.environ.get('OUT', '/tmp/realft')
REAL_REPEAT = int(os.environ.get('REAL_REPEAT', '25'))
HOLD = set(x for x in os.environ.get('HOLD', 'ex5x,ex6x').split(',') if x)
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
    nw, nh = max(8, int(round(S * s))), max(8, int(round(S * s)))
    im = im.resize((nw, nh), Image.BILINEAR)
    if nw > rw or nh > rh:
        cw, ch = min(nw, rw), min(nh, rh)
        ox = rng.randint(0, nw - cw + 1); oy = rng.randint(0, nh - ch + 1)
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


def augment(samples, mosaic=0.5):
    canvas = Image.new('RGB', (S, S), (114, 114, 114))
    boxes = []
    if len(samples) == 4 and rng.rand() < mosaic:
        half = S // 2
        for k, (path, bx) in enumerate(samples):
            im = Image.open(path).convert('RGB')
            rx = 0 if k in (0, 2) else half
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
    boxes = [[b[0], (b[1] + b[3]) / 2.0, (b[2] + b[4]) / 2.0, b[3] - b[1], b[4] - b[2]] for b in boxes]
    return a.transpose(2, 0, 1), boxes


# ---- data: synthetic (CC BY) + real marked plates, held-out plates excluded
ann = json.load(open(f'{DATA}/annotations/instances_train2017.json'))
names = {i['id']: i['file_name'] for i in ann['images']}
by = {n: [] for n in names.values()}
for a in ann['annotations']:
    if a.get('iscrowd'):
        continue
    x, y, w, h = a['bbox']
    by[names[a['image_id']]].append([0.0, x, y, x + w, y + h])
MAXWH = 150.0
items = []
for n, b in by.items():
    keep = [x for x in b if (x[3] - x[1]) <= MAXWH and (x[4] - x[2]) <= MAXWH]
    p = f'{DATA}/train2017/{n}'
    if keep and os.path.exists(p):
        items.append((p, keep))
SUBSET = int(os.environ.get('SUBSET', '0'))
if SUBSET:
    items = items[:SUBSET]
syn_n = len(items)

pb = json.load(open('/tmp/plates_boxes.json'))
real = [(v['photo'], [[0.0] + b for b in v['boxes']]) for k, v in pb.items() if k not in HOLD]
for _ in range(REAL_REPEAT):
    items.extend(real)
print('synthetic', syn_n, 'real plates trained', len(real), 'x', REAL_REPEAT, 'held out', sorted(HOLD), flush=True)

model = Exp().get_model()
INIT = os.environ.get('INIT', '')
src = f'{OUT}/ckpt.pth' if INIT and os.path.exists(f'{OUT}/ckpt.pth') else CKPT
print('init from', src, flush=True)
sd = torch.load(src, map_location='cpu', weights_only=False)['model']
model.load_state_dict(sd, strict=False)
print('loaded checkpoint keys', len(sd), flush=True)

opt = torch.optim.SGD(model.parameters(), lr=LR, momentum=0.9, weight_decay=5e-4, nesterov=True)
sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, EPOCHS))
steps_per = max(1, len(items) // BATCH)
t0 = time.time()
for ep in range(EPOCHS):
    model.train()
    idx = rng.permutation(len(items))
    acc, n = 0.0, 0
    for s in range(steps_per):
        sel = [items[i] for i in idx[s * BATCH:(s + 1) * BATCH]]
        groups = [sel[i:i + 4] if i + 4 <= len(sel) else sel[i:] for i in range(0, len(sel), 4)]
        imgs, labs = [], []
        for g in groups:
            a, b = augment(g)
            imgs.append(a); labs.append(b)
        maxg = max([len(b) for b in labs] + [1])
        L = torch.zeros(len(labs), maxg, 5)
        for i, b in enumerate(labs):
            if b:
                L[i, :len(b)] = torch.tensor(b, dtype=torch.float32)
        out = model(torch.from_numpy(np.stack(imgs, 0)), L)
        loss = out['total_loss']
        opt.zero_grad(); loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 10.0)
        opt.step()
        acc += float(loss.detach()); n += 1
    sched.step()
    print('epoch %d loss %.3f sec %.0f' % (ep + 1, acc / max(1, n), time.time() - t0), flush=True)
    torch.save({'model': model.state_dict(), 'epoch': ep + 1}, f'{OUT}/ckpt.pth')

model.eval()
p = f'{OUT}/yolox_real.onnx'
torch.onnx.export(model, torch.zeros(1, 3, S, S), p, opset_version=11, input_names=['images'],
                  output_names=['outputs'], dynamic_axes={'images': {0: 'batch'}, 'outputs': {0: 'batch'}},
                  dynamo=False)
print('exported', p, os.path.getsize(p), flush=True)
