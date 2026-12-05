"""Head-only training on cached frozen-backbone FPN features (CPU, 2 GB box).

The backbone never runs in the loop: /tmp/feat holds p0/p1/p2 for every training image at 512 px,
produced once by /tmp/cache_feats.py from the COCO-pretrained YOLOX-tiny backbone. Only the YOLOX
head learns, with the standard YOLOX loss (SimOTA + BCE + IoU). Weights here are test-only.
"""
import sys, os, json, time, argparse, glob
sys.path.insert(0, '/tmp')
import numpy as np
import torch
from yolox_common import Exp

FEAT = '/tmp/feat'
OUTDIR = '/tmp/head'
os.makedirs(OUTDIR, exist_ok=True)
CKPT = f'{OUTDIR}/head.pth'
LOG = f'{OUTDIR}/log.json'


def load_ann(path, imgdir):
    d = json.load(open(path))
    names = {i['id']: i['file_name'] for i in d['images']}
    by = {n: [] for n in names.values()}
    for a in d['annotations']:
        if a.get('iscrowd'):
            continue
        x, y, w, h = a['bbox']
        by[names[a['image_id']]].append([0.0, x, y, x + w, y + h])
    items = []
    for n, boxes in by.items():
        f = f'{FEAT}/{n}.npz'
        if os.path.exists(f):
            items.append((f, boxes))
    return items


def batch_feats(files):
    ps = [[], [], []]
    for f in files:
        d = np.load(f)
        for k in range(3):
            ps[k].append(d[f'p{k}'])
    return [torch.from_numpy(np.concatenate(p, 0)).float() for p in ps]


def batch_labels(boxlists, device='cpu'):
    maxg = max([len(b) for b in boxlists] + [1])
    t = torch.zeros(len(boxlists), maxg, 5)
    for i, b in enumerate(boxlists):
        if b:
            t[i, :len(b)] = torch.tensor(b, dtype=torch.float32)
    return t


def build():
    exp = Exp()
    m = exp.get_model()
    m.eval()
    sd = torch.load('/tmp/yw/yolox_tiny.pth', map_location='cpu')['model']
    tgt = m.state_dict()
    sd = {k: v for k, v in sd.items() if k in tgt and tgt[k].shape == v.shape}
    m.load_state_dict(sd, strict=False)
    return exp, m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--epochs', type=int, default=20)
    ap.add_argument('--bs', type=int, default=8)
    ap.add_argument('--lr', type=float, default=0.01)
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--smoke', action='store_true')
    ap.add_argument('--steps', type=int, default=0)
    ap.add_argument('--deadline', type=float, default=0)
    a = ap.parse_args()

    exp, m = build()
    head = m.head
    head.train()
    for p in head.parameters():
        p.requires_grad_(True)
    imgs_dummy = None
    if getattr(exp, 'use_l1', False):
        imgs_dummy = torch.zeros(a.bs, 3, exp.input_size[0], exp.input_size[1])
        print('use_l1 on: passing dummy imgs', flush=True)

    train = load_ann('/tmp/pkg/annotations/instances_train2017.json', '/tmp/pkg/images/train')
    print('train images with cached feats', len(train), flush=True)
    if a.limit:
        train = train[:a.limit]
    if a.smoke:
        train = train[:48]
        a.epochs = 1

    opt = torch.optim.SGD(head.parameters(), lr=a.lr, momentum=0.9, nesterov=True, weight_decay=5e-4)
    steps_per = max(1, len(train) // a.bs)
    gstep, hist = 0, []
    if os.path.exists(CKPT) and not a.smoke:
        c = torch.load(CKPT, map_location='cpu')
        head.load_state_dict(c['head'])
        opt.load_state_dict(c['opt'])
        gstep = int(c.get('gstep', c.get('epoch', 0) * 64))
        hist = json.load(open(LOG)) if os.path.exists(LOG) else []
        print('resumed at step', gstep, 'epoch', round(gstep / steps_per, 2), flush=True)

    def order_for(p):
        return np.random.RandomState(1000 + p).permutation(len(train))

    t0 = time.time()
    tgt_steps = a.steps if a.steps else steps_per * a.epochs
    acc, n = 0.0, 0
    done = 0
    while done < tgt_steps:
        if a.deadline and (time.time() - t0) > a.deadline:
            print('deadline hit after', done, 'steps', flush=True)
            break
        p = gstep // steps_per
        off = gstep % steps_per
        idx = order_for(p)
        sel = [train[i] for i in idx[off * a.bs:(off + 1) * a.bs]]
        if len(sel) < a.bs:
            gstep = (p + 1) * steps_per
            continue
        feats = batch_feats([f for f, _ in sel])
        labels = batch_labels([b for _, b in sel])
        out = head(feats, labels, imgs_dummy)
        losses = out[0] if isinstance(out, (tuple, list)) else out
        if isinstance(losses, (tuple, list)):
            loss = losses[0] + losses[1] + losses[2]
            num_fg = float(losses[3])
        else:
            loss = losses
            num_fg = -1.0
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(head.parameters(), 10.0)
        opt.step()
        gstep += 1
        done += 1
        acc += float(loss.detach())
        n += 1
        if a.smoke or done % 20 == 0:
            print(f'step {gstep} loss {acc / n:.3f} fg {num_fg:.0f} sec {time.time() - t0:.0f}', flush=True)
            acc, n = 0.0, 0
            torch.save({'head': head.state_dict(), 'opt': opt.state_dict(), 'gstep': gstep}, CKPT)
            hist.append({'gstep': gstep, 'epoch': round(gstep / steps_per, 2), 'loss': float(loss.detach())})
            json.dump(hist, open(LOG, 'w'))
    torch.save({'head': head.state_dict(), 'opt': opt.state_dict(), 'gstep': gstep}, CKPT)
    print('saved at step', gstep, 'of target', tgt_steps, 'steps_per_epoch', steps_per, flush=True)


if __name__ == '__main__':
    main()
