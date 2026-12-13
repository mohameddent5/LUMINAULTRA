"""Train the tooth / gum model used by smile_ai.html.

data/images/NAME.jpg   frontal photo
data/masks/NAME.png    same size, single channel: 0 background, 1 tooth, 2 gum
Use only consented, de-identified cases.

pip install torch pillow numpy onnx
python train_segmentation.py --data data --epochs 80      -> teeth.onnx
"""
import argparse, random
from pathlib import Path
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F
from PIL import Image, ImageEnhance

SIZE = 256

def load(img_path, mask_path, train):
    img = Image.open(img_path).convert('RGB')
    mask = Image.open(mask_path)
    ys, xs = np.nonzero(np.array(mask))
    if len(xs) == 0:
        raise ValueError(f'empty mask: {mask_path}')
    pad = (xs.max() - xs.min()) * (random.uniform(.05, .2) if train else .1)   # same mouth crop as the app
    box = (max(0, int(xs.min() - pad)), max(0, int(ys.min() - pad)),
           min(img.width, int(xs.max() + pad) + 1), min(img.height, int(ys.max() + pad) + 1))
    img = img.crop(box).resize((SIZE, SIZE), Image.BILINEAR)
    mask = mask.crop(box).resize((SIZE, SIZE), Image.NEAREST)
    if train:
        if random.random() < .5:
            img, mask = img.transpose(Image.FLIP_LEFT_RIGHT), mask.transpose(Image.FLIP_LEFT_RIGHT)
        for enhance in (ImageEnhance.Brightness, ImageEnhance.Contrast, ImageEnhance.Color):
            img = enhance(img).enhance(random.uniform(.75, 1.25))
    x = torch.from_numpy(np.array(img, np.float32) / 255).permute(2, 0, 1)
    return x, torch.from_numpy(np.array(mask, np.int64))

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

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='data')
    ap.add_argument('--epochs', type=int, default=80)
    ap.add_argument('--batch', type=int, default=8)
    ap.add_argument('--out', default='teeth.onnx')
    a = ap.parse_args()
    root = Path(a.data)
    pairs = [(p, root / 'masks' / (p.stem + '.png')) for p in sorted((root / 'images').iterdir())]
    pairs = [p for p in pairs if p[1].exists()]
    if len(pairs) < 2:
        raise SystemExit('Need at least 2 image/mask pairs (a few hundred for real use).')
    random.Random(0).shuffle(pairs)
    n_val = max(1, len(pairs) // 8)
    val, train = pairs[:n_val], pairs[n_val:]
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    net = UNet().to(dev)
    opt = torch.optim.AdamW(net.parameters(), 1e-3)
    best = -1
    for epoch in range(a.epochs):
        net.train()
        random.shuffle(train)
        for i in range(0, len(train), a.batch):
            xs, ys = zip(*[load(*p, True) for p in train[i:i + a.batch]])
            loss = F.cross_entropy(net(torch.stack(xs).to(dev)), torch.stack(ys).to(dev))
            opt.zero_grad(); loss.backward(); opt.step()
        net.eval()
        inter, total = np.zeros(3), np.zeros(3)
        with torch.no_grad():
            for p in val:
                x, y = load(*p, False)
                pred = net(x[None].to(dev)).argmax(1)[0].cpu()
                for k in (1, 2):
                    inter[k] += 2 * ((pred == k) & (y == k)).sum().item()
                    total[k] += (pred == k).sum().item() + (y == k).sum().item()
        dice = inter[1:] / np.maximum(total[1:], 1)
        print(f'epoch {epoch + 1}: loss {loss.item():.3f}  val Dice tooth {dice[0]:.3f} gum {dice[1]:.3f}', flush=True)
        if dice.mean() > best:
            best = dice.mean()
            torch.save(net.state_dict(), 'teeth.pt')
    net.load_state_dict(torch.load('teeth.pt', map_location=dev))
    net.eval().cpu()
    torch.onnx.export(net, torch.zeros(1, 3, SIZE, SIZE), a.out, input_names=['image'],
                      output_names=['logits'], opset_version=17, dynamo=False)
    print('saved', a.out)

if __name__ == '__main__':
    main()
