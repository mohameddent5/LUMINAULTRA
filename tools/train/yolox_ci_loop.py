"""Full-backbone YOLOX-tiny training with a plain loop, for a GitHub Actions CPU runner.

YOLOX's own DataLoader needs opencv and worker processes, which died silently on the runner, so this
loop reads the COCO json and the 512 px images with PIL, applies a horizontal flip, and calls the YOLOX
model's own training forward (backbone + head + SimOTA loss). Test-only weights, never shipped.
"""
import os, json, time, numpy as np, torch
from PIL import Image
from yolox.exp import Exp as BaseExp

EPOCHS = int(os.environ.get('EPOCHS', '30'))
BATCH = int(os.environ.get('BATCH', '8'))
DATA = os.environ.get('DATA', 'data')
OUT = os.environ.get('OUT', 'out')
LR = float(os.environ.get('LR', '0.01'))
S = 512
torch.set_num_threads(int(os.environ.get('THREADS', '4')))
os.makedirs(OUT, exist_ok=True)


class Exp(BaseExp):
    def __init__(self):
        super().__init__()
        self.depth = 0.33
        self.width = 0.375
        self.num_classes = 1
        self.input_size = (S, S)


exp = Exp()
model = exp.get_model()
pre = os.environ.get('PRETRAINED', '/tmp/yolox_tiny.pth')
if os.path.exists(pre):
    sd = torch.load(pre, map_location='cpu')['model']
    tgt = model.state_dict()
    sd = {k: v for k, v in sd.items() if k in tgt and tgt[k].shape == v.shape}
    model.load_state_dict(sd, strict=False)
    print('pretrained keys loaded', len(sd), 'of', len(tgt), flush=True)
else:
    print('no pretrained weights, training from scratch', flush=True)

ann = json.load(open(f'{DATA}/annotations/instances_train2017.json'))
names = {i['id']: i['file_name'] for i in ann['images']}
by = {n: [] for n in names.values()}
for a in ann['annotations']:
    if a.get('iscrowd'):
        continue
    x, y, w, h = a['bbox']
    by[names[a['image_id']]].append([0.0, x, y, x + w, y + h])
items = [(f'{DATA}/train2017/{n}', b) for n, b in by.items() if os.path.exists(f'{DATA}/train2017/{n}')]
print('train images', len(items), flush=True)

opt = torch.optim.SGD(model.parameters(), lr=LR, momentum=0.9, weight_decay=5e-4, nesterov=True)
sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, EPOCHS))
rng = np.random.RandomState(0)
steps_per = max(1, len(items) // BATCH)


def load(path, boxes, flip, scale):
    """Random scale plus shift on a 512 canvas. The training photos are close-up crops where a tooth is
    about 58x69 px, while on a smile photo it is nearer 30x60, so the model has to see many tooth sizes."""
    im = Image.open(path).convert('RGB')
    nw, nh = max(8, int(round(S * scale))), max(8, int(round(S * scale)))
    im = im.resize((nw, nh), Image.BILINEAR)
    canvas = Image.new('RGB', (S, S), (114, 114, 114))
    if nw > S or nh > S:
        ox, oy = rng.randint(0, nw - S + 1), rng.randint(0, nh - S + 1)
        canvas = im.crop((ox, oy, ox + S, oy + S))
        shift_x, shift_y = -ox, -oy
    else:
        ox, oy = rng.randint(0, S - nw + 1), rng.randint(0, S - nh + 1)
        canvas.paste(im, (ox, oy))
        shift_x, shift_y = ox, oy
    a = np.asarray(canvas, dtype=np.float32) / 255.0
    out = []
    for bb in boxes:
        x1 = bb[1] * scale + shift_x; y1 = bb[2] * scale + shift_y
        x2 = bb[3] * scale + shift_x; y2 = bb[4] * scale + shift_y
        x1, x2 = max(0.0, x1), min(float(S), x2)
        y1, y2 = max(0.0, y1), min(float(S), y2)
        if x2 - x1 >= 6 and y2 - y1 >= 6:
            out.append([0.0, x1, y1, x2, y2])
    if flip:
        a = a[:, ::-1, :].copy()
        out = [[0.0, S - b[3], b[1], S - b[2], b[4]] for b in out]
    return a.transpose(2, 0, 1), out


t0 = time.time()
for ep in range(EPOCHS):
    model.train()
    idx = rng.permutation(len(items))
    acc, n, acc_fg = 0.0, 0, 0.0
    for s in range(steps_per):
        sel = [items[i] for i in idx[s * BATCH:(s + 1) * BATCH]]
        imgs, labs = [], []
        for path, boxes in sel:
            a, b = load(path, boxes, rng.rand() < 0.5, rng.uniform(0.45, 1.35))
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
        n += 1
        if s % 20 == 0:
            print('ep %d step %d/%d loss %.3f fg %.0f lr %.5f sec %.0f' % (
                ep + 1, s, steps_per, acc / n, acc_fg / n, opt.param_groups[0]['lr'], time.time() - t0), flush=True)
    sched.step()
    print('epoch %d done loss %.3f sec %.0f' % (ep + 1, acc / max(1, n), time.time() - t0), flush=True)
    torch.save({'model': model.state_dict(), 'epoch': ep + 1}, f'{OUT}/ckpt.pth')

model.eval()
onnx_path = f'{OUT}/yolox_ci.onnx'
torch.onnx.export(model, torch.zeros(1, 3, S, S), onnx_path, opset_version=11,
                  input_names=['images'], output_names=['outputs'],
                  dynamic_axes={'images': {0: 'batch'}, 'outputs': {0: 'batch'}}, dynamo=False)
print('exported', onnx_path, os.path.getsize(onnx_path), flush=True)
