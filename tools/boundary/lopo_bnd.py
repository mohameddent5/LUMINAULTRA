"""Leave-one-plate-out domain adaptation of the boundary classifier on the nine dev plates.

For each held-out plate: fine-tune on the other eight plates' candidate edges
(positive = within 12 px of a hand mark, negative = beyond 20 px, ambiguous dropped),
then score the held-out plate at a fixed threshold with no tuning on it.
"""
import json, glob, os, copy, numpy as np, torch, torch.nn as nn
from PIL import Image

PW, PH = 32, 64
class Net(nn.Module):
    def __init__(s):
        super().__init__()
        s.f = nn.Sequential(
            nn.Conv2d(1, 12, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(12, 24, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(24, 32, 3, padding=1), nn.ReLU(), nn.AdaptiveAvgPool2d(1),
        )
        s.h = nn.Linear(32, 1)
    def forward(s, x):
        return s.h(s.f(x).flatten(1))

man = {i["name"]: i["photo"] for i in json.load(open("/downloads/border-manifest.private.json"))}
plates = sorted(os.path.basename(f)[:-5] for f in glob.glob("/tmp/reg_hyb2/*.json"))

def med(a):
    a = sorted(a); return a[len(a) // 2] if a else 0

data = {}
for n in plates:
    H = json.load(open(f"/tmp/reg_hyb2/{n}.json"))["borders"]
    D = json.load(open(f"/tmp/reg_detM/{n}.json"))["boxes"]
    bx = sorted(D, key=lambda b: b["x0"])
    mw0 = med([b["x1"] - b["x0"] for b in bx])
    bx = [b for b in bx if b["x1"] - b["x0"] >= 0.5 * mw0]
    span = bx[-1]["x1"] - bx[0]["x0"]; mw = med([b["x1"] - b["x0"] for b in bx])
    exp = max(1, round(span / max(mw, 1)))
    if len(bx) > exp:
        bx = sorted(sorted(bx, key=lambda b: -b.get("conf", 1.0))[:exp], key=lambda b: b["x0"])
    mw = med([b["x1"] - b["x0"] for b in bx])
    y0 = min(b["y0"] for b in bx); y1 = max(b["y1"] for b in bx)
    im = Image.open(man[n]).convert("L"); Wn, Hn = im.size; sc = Wn / 1280.0
    tr = json.load(open(f"/tmp/box/{n}.json"))["truth"]
    P, L, X = [], [], []
    for x in H:
        cx = x * sc; half = mw * sc / 2
        l = max(0, int(round(cx - half))); r = min(Wn, int(round(cx + half)))
        t = max(0, int(round(y0 * sc))); b = min(Hn, int(round(y1 * sc)))
        if r - l < 6 or b - t < 6:
            continue
        a = np.asarray(im.crop((l, t, r, b)).resize((PW, PH), Image.BILINEAR), dtype=np.float32) / 255.0
        m, s = a.mean(), a.std() + 1e-3
        P.append((a - m) / s); X.append(x)
        d = min(abs(x - t2) for t2 in tr)
        L.append(1.0 if d <= 12 else (0.0 if d > 20 else -1.0))
    data[n] = {"x": X, "p": np.stack(P), "y": np.array(L), "truth": tr}

def score_plate(net, n):
    with torch.no_grad():
        s = torch.sigmoid(net(torch.from_numpy(data[n]["p"]).unsqueeze(1))).squeeze(1).numpy()
    return s

def eval_keep(n, s, thr):
    keep = [x for x, v in zip(data[n]["x"], s) if v >= thr]
    tr = data[n]["truth"]
    return (sum(1 for m in tr if any(abs(m - x) <= 12 for x in keep)),
            sum(1 for m in tr if any(abs(m - x) <= 20 for x in keep)),
            sum(1 for x in keep if not any(abs(m - x) <= 20 for m in tr)))

def run(mode, steps=200, lr=3e-4):
    tot = {0.3: [0, 0, 0], 0.5: [0, 0, 0]}
    per = {}
    for held in plates:
        net = Net(); net.load_state_dict(torch.load("/tmp/rf/bnd.pt"))
        if mode == "linear":
            for p in net.f.parameters():
                p.requires_grad_(False)
        opt = torch.optim.Adam([p for p in net.parameters() if p.requires_grad], lr=lr)
        Xs, Ys = [], []
        for m in plates:
            if m == held: continue
            keep = data[m]["y"] >= 0
            Xs.append(data[m]["p"][keep]); Ys.append(data[m]["y"][keep])
        X = torch.from_numpy(np.concatenate(Xs)).unsqueeze(1)
        Y = torch.from_numpy(np.concatenate(Ys)).unsqueeze(1)
        pw = torch.tensor([max(1.0, float((Y == 0).sum()) / max(1.0, float((Y == 1).sum())))])
        lossf = nn.BCEWithLogitsLoss(pos_weight=pw)
        net.train()
        for i in range(steps):
            idx = torch.randperm(X.shape[0])[:64]
            opt.zero_grad(); l = lossf(net(X[idx]), Y[idx]); l.backward(); opt.step()
        net.eval()
        s = score_plate(net, held)
        per[held] = {t: eval_keep(held, s, t) for t in (0.3, 0.5)}
        for t in (0.3, 0.5):
            tot[t] = [a + b for a, b in zip(tot[t], per[held][t])]
    print(mode, "LOPO", {t: tot[t] for t in tot})
    print(" per plate@0.5", {n: per[n][0.5][0] for n in plates})

run("linear")
run("full")
