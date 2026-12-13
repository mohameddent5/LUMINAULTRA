"""Mouth-corner locator that works on close-ups. Drop-in for train_mouth.py.

Why this differs from the original:
  - labels come from a landmark CSV (68-pt, corners = 48/54) instead of MediaPipe,
    because MediaPipe refuses exactly the close-up photos you need it for.
  - loss is a spatial-softmax + L1 on the expected coordinate. BCE(pos_weight=20)
    and gaussian-MSE both collapse (background / silence) on this target.
  - the output stays a 2x80x80 heatmap, so MouthLocator.ts needs no change.

  python train_mouth_fixed.py --photos photos/ --labels labels.csv --out mouth.onnx
  labels.csv rows: filename,x0,y0,...,x67,y67   (pixels in that image)
"""
import argparse, csv, glob, math, os, random, numpy as np, torch, torch.nn as nn, cv2
S, H = 320, 80
MEAN = np.array([.485,.456,.406], np.float32); STD = np.array([.229,.224,.225], np.float32)

def load(p):
    raw = cv2.imread(p)
    return None if raw is None else cv2.cvtColor(raw, cv2.COLOR_BGR2RGB)
def tensor(x): return torch.from_numpy(((x.astype(np.float32)/255-MEAN)/STD).transpose(2,0,1).copy())

def warp(im, kp, train=True):
    c = kp.mean(0); v = kp[1]-kp[0]; w = max(np.linalg.norm(v),1.0)
    ang = math.atan2(v[1], v[0])
    neg = train and random.random() < .25
    frac = math.exp(random.uniform(math.log(.12), math.log(.95))) if train else .5
    rot = random.uniform(-math.pi, math.pi) if train else 0.0
    k = frac*S/w
    a = rot-ang if train else 0.0
    R = k*np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]])
    dst = np.array([S/2,S/2])
    if train:
        m = min(.45, frac/2+.05)
        dst = np.array([random.uniform(m,1-m), random.uniform(m,1-m)])*S
    src = c
    if neg:
        u = v/w; up = np.array([u[1],-u[0]])
        src = c + up*w*random.uniform(.5,2.5) + u*w*random.uniform(-1.5,1.5)
        R = R*random.uniform(.8,2.0)
    t = dst - R@src
    M = np.hstack([R, t[:,None]]).astype(np.float32)
    out = cv2.warpAffine(im, M, (S,S), borderValue=(random.randint(0,255),)*3 if train else (114,)*3)
    pts = kp@R.T + t
    return out, pts, bool(((pts>=0)&(pts<S)).all())

def degrade(x):
    x = x.astype(np.float32)/255
    if random.random() < .8:
        x = np.clip(x,0,1)**math.exp(random.uniform(-.9,.9))
        x = x*np.random.uniform(.7,1.3,3)*random.uniform(.5,1.5)
    if random.random() < .3:
        g = np.linspace(random.uniform(.3,1), random.uniform(1,1.7), S)
        x = x*(g[None,:,None] if random.random()<.5 else g[:,None,None])
    x = (np.clip(x,0,1)*255).astype(np.uint8)
    if random.random() < .15: x = cv2.cvtColor(cv2.cvtColor(x, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
    if random.random() < .3: x = cv2.GaussianBlur(x,(0,0), random.uniform(.5,3))
    if random.random() < .3:
        s = random.randint(80,240); x = cv2.resize(cv2.resize(x,(s,s)),(S,S))
    if random.random() < .3: x = np.clip(x+np.random.normal(0,random.uniform(3,20),x.shape),0,255).astype(np.uint8)
    if random.random() < .4:
        _,b = cv2.imencode(".jpg", x, [cv2.IMWRITE_JPEG_QUALITY, random.randint(20,90)])
        x = cv2.imdecode(b, cv2.IMREAD_COLOR)
    return x

class Net(nn.Module):
    def __init__(s, pretrained=True):
        super().__init__()
        import torchvision
        f = torchvision.models.mobilenet_v3_small(weights="DEFAULT" if pretrained else None).features
        s.a, s.b, s.c = f[:2], f[2:4], f[4:]
        s.la, s.lb, s.lc = nn.Conv2d(16,64,1), nn.Conv2d(24,64,1), nn.Conv2d(576,64,1)
        s.head = nn.Sequential(nn.Conv2d(64,64,3,padding=1), nn.ReLU(), nn.Conv2d(64,2,1))
        nn.init.zeros_(s.head[-1].weight); nn.init.zeros_(s.head[-1].bias)  # NOT -4.6: that pins the softmax flat
    def logits(s, x):
        a = s.a(x); b = s.b(a); c = s.c(b)
        up = lambda t,r: nn.functional.interpolate(t, size=r.shape[2:], mode="bilinear", align_corners=False)
        return s.head(s.la(a) + up(s.lb(b)+up(s.lc(c),b), a))
    def forward(s, x):
        """Emit a heatmap, but peaked: softmax over the map, so argmax == expected point."""
        z = s.logits(x)
        B,C,Hh,Ww = z.shape
        p = z.flatten(2).softmax(-1).view(B,C,Hh,Ww)
        return p * 20.0   # keep the 0..1 heatmap contract, argmax unchanged
    def expect(s, x):
        z = s.logits(x); B,C,Hh,Ww = z.shape
        p = z.flatten(2).softmax(-1).view(B,C,Hh,Ww)
        ys = torch.arange(Hh, dtype=torch.float32).view(1,1,Hh,1)
        xs = torch.arange(Ww, dtype=torch.float32).view(1,1,1,Ww)
        return torch.stack([(p*xs).sum((2,3)), (p*ys).sum((2,3))], -1)

class DS(torch.utils.data.Dataset):
    def __init__(s, items, n): s.items, s.n = items, n
    def __len__(s): return s.n
    def __getitem__(s, i):
        p, kp = s.items[i % len(s.items)]
        im = load(p)
        if im is None: im, kp = load(s.items[(i+1) % len(s.items)][0]), s.items[(i+1) % len(s.items)][1]
        if random.random() < .5:
            im = im[:, ::-1].copy(); kp = kp[::-1].copy(); kp[:,0] = im.shape[1]-kp[:,0]
        x, pts, vis = warp(im, kp)
        return tensor(degrade(x)), torch.tensor(pts*H/S, dtype=torch.float32), torch.tensor(vis)

def read_labels(photo_dir, labels_csv):
    out = []
    for r in csv.reader(open(labels_csv)):
        if len(r) < 137: continue
        fp = os.path.join(photo_dir, r[0])
        if not os.path.exists(fp) or os.path.getsize(fp) < 500: continue
        if cv2.imread(fp, cv2.IMREAD_REDUCED_COLOR_8) is None: continue  # skip unreadable files once, cheaply
        try: v = np.array([float(x) for x in r[1:137]], np.float32)
        except ValueError: continue
        p = v.reshape(68,2)
        out.append((fp, np.array([p[48], p[54]], np.float32)))
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--photos", required=True); ap.add_argument("--labels", required=True)
    ap.add_argument("--epochs", type=int, default=8); ap.add_argument("--steps-per-epoch", type=int, default=250)
    ap.add_argument("--batch", type=int, default=8)
    ap.add_argument("--lr-body", type=float, default=1e-4, help="pretrained features; higher destroys them")
    ap.add_argument("--lr-head", type=float, default=3e-3)
    ap.add_argument("--out", default="mouth.onnx")
    a = ap.parse_args()
    items = read_labels(a.photos, a.labels)
    ids = sorted({os.path.basename(p).split("_")[0] for p,_ in items}); random.Random(0).shuffle(ids)
    held = set(ids[:max(1,len(ids)//6)])
    tr = [t for t in items if os.path.basename(t[0]).split("_")[0] not in held]
    va = [t for t in items if os.path.basename(t[0]).split("_")[0] in held]
    print(f"labelled {len(items)}  train {len(tr)}  held-out {len(va)}", flush=True)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    net = Net().to(dev)
    body = list(net.a.parameters()) + list(net.b.parameters()) + list(net.c.parameters())
    head = list(net.la.parameters()) + list(net.lb.parameters()) + list(net.lc.parameters()) + list(net.head.parameters())
    opt = torch.optim.AdamW([{"params": body, "lr": a.lr_body},
                             {"params": head, "lr": a.lr_head}], weight_decay=.01)
    total = max(1, a.epochs * a.steps_per_epoch)
    lossf = nn.L1Loss()
    for e in range(a.epochs):
        net.train()
        dl = torch.utils.data.DataLoader(DS(tr, a.steps_per_epoch*a.batch), a.batch, shuffle=True)
        tot = 0
        for i,(x, pts, vis) in enumerate(dl):
            step = e * a.steps_per_epoch + i + 1
            for g, base in zip(opt.param_groups, (a.lr_body, a.lr_head)):
                g["lr"] = base * (1 + math.cos(math.pi * step / total)) / 2   # anneal: a flat lr orbits
            e_ = net.expect(x.to(dev)); m = vis.float().to(dev).unsqueeze(1)
            loss = ((torch.abs(e_-pts.to(dev)).mean(-1)*m).sum()/m.sum().clamp(min=1))
            opt.zero_grad(); loss.backward(); opt.step(); tot += loss.item()
            if i+1 >= a.steps_per_epoch: break
        print(f"epoch {e} loss {tot/max(i+1,1):.2f}px(@{H}) lr_head {opt.param_groups[1]['lr']:.2e}", flush=True)
    net.eval().cpu()
    random.seed(1); A=[]
    for p,kp in va[:200]:
        im = load(p)
        for _ in range(3):
            x, pts, vis = warp(im, kp, train=False)
            if not vis: continue
            with torch.no_grad(): m = net(tensor(degrade(x))[None])[0].numpy()
            pred = np.array([np.unravel_index(c.argmax(), c.shape)[::-1] for c in m])*S/H
            A.append(np.linalg.norm(pred-pts, axis=1).mean())
    if A:
        A = np.array(A)
        print(f"held-out {A.mean():.1f}px of {S} ({A.mean()/S*100:.1f}% frame), within 16px {(A<16).mean():.0%}, n={len(A)}", flush=True)
    torch.onnx.export(net, torch.zeros(1,3,S,S), a.out, input_names=["image"], output_names=["heat"], opset_version=17, dynamo=False)
    print("exported", a.out, os.path.getsize(a.out), "bytes", flush=True)

if __name__ == "__main__": main()
