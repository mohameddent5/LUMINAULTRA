"""Score the wired hybrid candidate edges on the dev plates with the boundary classifier."""
import json, glob, os, sys, numpy as np, torch, torch.nn as nn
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

net = Net(); net.load_state_dict(torch.load("/tmp/rf/bnd.pt")); net.eval()
man = {i["name"]: i["photo"] for i in json.load(open("/downloads/border-manifest.private.json"))}
plates = sorted(os.path.basename(f)[:-5] for f in glob.glob("/tmp/reg_hyb2/*.json"))

def med(a):
    a = sorted(a); return a[len(a) // 2] if a else 0

rows = {}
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
    im = Image.open(man[n]).convert("L")
    Wn, Hn = im.size; sc = Wn / 1280.0
    patches = []
    for x in H:
        cx = x * sc; half = mw * sc / 2
        l = max(0, int(round(cx - half))); r = min(Wn, int(round(cx + half)))
        t = max(0, int(round(y0 * sc))); b = min(Hn, int(round(y1 * sc)))
        if r - l < 6 or b - t < 6:
            patches.append(None); continue
        a = np.asarray(im.crop((l, t, r, b)).resize((PW, PH), Image.BILINEAR), dtype=np.float32) / 255.0
        m, s = a.mean(), a.std() + 1e-3
        patches.append((a - m) / s)
    ok = [i for i, p in enumerate(patches) if p is not None]
    with torch.no_grad():
        sc2 = torch.sigmoid(net(torch.from_numpy(np.stack([patches[i] for i in ok])).unsqueeze(1))).squeeze(1).tolist()
    scores = [None] * len(H)
    for i, v in zip(ok, sc2):
        scores[i] = float(v)
    rows[n] = {"borders": H, "scores": scores}

json.dump(rows, open("/tmp/rf/edge_scores.json", "w"))
for n in plates:
    s = [v for v in rows[n]["scores"] if v is not None]
    print(n, "edges", len(rows[n]["borders"]), "scored", len(s), "median", round(float(np.median(s)), 3) if s else None,
          "q25", round(float(np.percentile(s, 25)), 3) if s else None)
