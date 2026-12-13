"""Train the tooth / gum model used by smile_ai.html.

data/images/NAME.jpg   frontal photo
data/masks/NAME.png    same size, single channel: 0 background, 1 tooth, 2 gum
Use only consented, de-identified cases.

pip install torch pillow numpy onnx
python train_segmentation.py --data data --epochs 80      -> teeth.onnx

The crop here must match the crop the app makes at inference, or the model gets
judged on one framing and used on another. The app crops the inner-lip polygon
box and pads it to a square; the mask box sits inside that, so this expands the
mask box by PAD and squares it. PAD approximates the lip ring. If you have the
real lip box per image, pass --lip-boxes and it is exact.
"""
import argparse, json, random
from pathlib import Path
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from PIL import Image, ImageEnhance

PAD = 0.35          # mask box -> approximate inner-lip box, each side
JIT = 0.05          # crop jitter, augmentation only

def box_for(mask_arr, train, lip=None):
    if lip is not None:
        x0, y0, x1, y1 = lip
    else:
        ys, xs = np.nonzero(mask_arr)
        if len(xs) == 0:
            raise ValueError('empty mask')
        pad = (xs.max() - xs.min()) * (PAD + (random.uniform(-JIT, JIT) if train else 0.0))
        x0, y0, x1, y1 = xs.min() - pad, ys.min() - pad, xs.max() + pad, ys.max() + pad
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    side = max(x1 - x0, y1 - y0)
    return int(round(cx - side / 2)), int(round(cy - side / 2)), int(round(side))

def load(img_path, mask_path, size, train, lip=None):
    img = Image.open(img_path).convert('RGB')
    mask = Image.open(mask_path).convert('L')          # annotation tools export RGB; force L
    x, y, s = box_for(np.array(mask), train, lip)
    box = (x, y, x + s, y + s)                          # square; PIL fills outside with 0
    img = img.crop(box).resize((size, size), Image.BILINEAR)
    mask = mask.crop(box).resize((size, size), Image.NEAREST)
    if train:
        if random.random() < .5:
            img, mask = img.transpose(Image.FLIP_LEFT_RIGHT), mask.transpose(Image.FLIP_LEFT_RIGHT)
        for enhance in (ImageEnhance.Brightness, ImageEnhance.Contrast, ImageEnhance.Color):
            img = enhance(img).enhance(random.uniform(.75, 1.25))
    return (torch.from_numpy(np.array(img, np.float32) / 255).permute(2, 0, 1),
            torch.from_numpy(np.array(mask, np.int64)))

def block(i, o):
    return nn.Sequential(nn.Conv2d(i, o, 3, 1, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(),
                         nn.Conv2d(o, o, 3, 1, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU())

class UNet(nn.Module):
    def __init__(self, c=24):
        super().__init__()
        ch = [c, c * 2, c * 4, c * 8]
        self.down = nn.ModuleList([block(i, o) for i, o in zip([3] + ch[:-1], ch)])
        self.up = nn.ModuleList([block(ch[i] + ch[i - 1], ch[i - 1]) for i in (3, 2, 1)])
        self.out = nn.Conv2d(c, 3, 1)

    def forward(self, x):
        skips = []
        for i, layer in enumerate(self.down):
            x = layer(x if i == 0 else F.max_pool2d(x, 2))
            skips.append(x)
        for layer, skip in zip(self.up, skips[-2::-1]):
            x = layer(torch.cat([F.interpolate(x, scale_factor=2.0, mode='nearest'), skip], 1))
        return self.out(x)

def criterion(logits, target, weight):
    """Weighted CE plus soft Dice. Plain CE alone starves the gum class, and the
    gum line is what sets every zenith in the design."""
    ce = F.cross_entropy(logits, target, weight=weight)
    probs = logits.softmax(1)
    dice = 0.0
    for k in (1, 2):
        p, t = probs[:, k], (target == k).float()
        dice = dice + (2 * (p * t).sum() + 1.0) / (p.sum() + t.sum() + 1.0)
    return ce + (1.0 - dice / 2.0)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='data')
    ap.add_argument('--epochs', type=int, default=80)
    ap.add_argument('--batch', type=int, default=8)
    ap.add_argument('--out', default='teeth.onnx')
    ap.add_argument('--size', type=int, default=384, help='input edge, divides by 8. The app reads it from the onnx.')
    ap.add_argument('--class-weights', default='0.5,1,2', help='background,tooth,gum')
    ap.add_argument('--lip-boxes', default=None, help='json {"NAME": [x0,y0,x1,y1]} inner-lip box per image')
    a = ap.parse_args()
    if a.size % 8:
        raise SystemExit('--size must divide by 8 (the U-Net pools three times).')
    lips = json.loads(Path(a.lip_boxes).read_text()) if a.lip_boxes else {}

    root = Path(a.data)
    pairs = [(p, root / 'masks' / (p.stem + '.png')) for p in sorted((root / 'images').iterdir())]
    pairs = [p for p in pairs if p[1].exists()]
    if len(pairs) < 2:
        raise SystemExit('Need at least 2 image/mask pairs (a few hundred for real use).')
    random.Random(0).shuffle(pairs)
    n_val = max(1, len(pairs) // 8)
    val, train = pairs[:n_val], pairs[n_val:]
    if not train:
        raise SystemExit('Everything landed in validation. Add more pairs.')
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    weight = torch.tensor([float(w) for w in a.class_weights.split(',')], device=dev)
    net = UNet().to(dev)
    opt = torch.optim.AdamW(net.parameters(), 1e-3)
    best = -1
    for epoch in range(a.epochs):
        net.train()
        random.shuffle(train)
        run = 0.0
        for i in range(0, len(train), a.batch):
            batch = [load(*p, a.size, True, lips.get(p[0].stem)) for p in train[i:i + a.batch]]
            xs, ys = zip(*batch)
            loss = criterion(net(torch.stack(xs).to(dev)), torch.stack(ys).to(dev), weight)
            opt.zero_grad(); loss.backward(); opt.step()
            run += loss.item()
        net.eval()
        inter, total = np.zeros(3), np.zeros(3)
        with torch.no_grad():
            for p in val:
                x, y = load(*p, a.size, False, lips.get(p[0].stem))
                pred = net(x[None].to(dev)).argmax(1)[0].cpu()
                for k in (1, 2):
                    inter[k] += 2 * ((pred == k) & (y == k)).sum().item()
                    total[k] += (pred == k).sum().item() + (y == k).sum().item()
        dice = inter[1:] / np.maximum(total[1:], 1)
        print(f'epoch {epoch + 1}: loss {run / max(1, len(train) / a.batch):.3f}  '
              f'val Dice tooth {dice[0]:.3f} gum {dice[1]:.3f}', flush=True)
        if dice.mean() > best:
            best = dice.mean()
            torch.save(net.state_dict(), 'teeth.pt')
    net.load_state_dict(torch.load('teeth.pt', map_location=dev, weights_only=True))
    net.eval().cpu()
    torch.onnx.export(net, torch.zeros(1, 3, a.size, a.size), a.out, input_names=['image'],
                      output_names=['logits'], opset_version=17, dynamo=False)
    print(f'saved {a.out} at {a.size}x{a.size}; the app reads that size from the model')

if __name__ == '__main__':
    main()
