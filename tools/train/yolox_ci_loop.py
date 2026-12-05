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


def load(path, boxes, flip):
    a = np.asarray(Image.open(path).convert('RGB'), dtype=np.float32) / 255.0
    if a.shape[0] != S or a.shape[1] != S:
        a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((S, S)), dtype=np.float32) / 255.0
    if flip:
        a = a[:, ::-1, :].copy()
        boxes = [[c, S - b[3], b[2], S - b[1], b[4]] for c, b in [(0.0, bb[1:]) for bb in boxes]]
    return a.transpose(2, 0, 1), boxes


t0 = time.time()
for ep in range(EPOCHS):
    model.train()
    idx = rng.permutation(len(items))
    acc, n, acc_fg = 0.0, 0, 0.0
    for s in range(steps_per):
        sel = [items[i] for i in idx[s * BATCH:(s + 1) * BATCH]]
        imgs, labs = [], []
        for path, boxes in sel:
            a, b = load(path, boxes, rng.rand() < 0.5)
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
