import numpy as np, torch, torch.nn as nn, time, sys, os

X = np.load("/tmp/rf/patches/train_x.npy"); Y = np.load("/tmp/rf/patches/train_y.npy")
VX = np.load("/tmp/rf/patches/valid_x.npy"); VY = np.load("/tmp/rf/patches/valid_y.npy")
X = torch.from_numpy(X).unsqueeze(1); VX = torch.from_numpy(VX).unsqueeze(1)
Y = torch.from_numpy(Y).unsqueeze(1); VY = torch.from_numpy(VY).unsqueeze(1)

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

net = Net()
if os.path.exists("/tmp/rf/bnd.pt"):
    net.load_state_dict(torch.load("/tmp/rf/bnd.pt"))
opt = torch.optim.Adam(net.parameters(), 1e-3)
lossf = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([3472 / 4889]))
budget = float(sys.argv[1]) if len(sys.argv) > 1 else 100.0
t0 = time.time(); ep = 0
n = X.shape[0]
while time.time() - t0 < budget:
    perm = torch.randperm(n)
    tot = 0.0
    for i in range(0, n, 128):
        idx = perm[i:i + 128]
        opt.zero_grad(); out = lossf(net(X[idx]), Y[idx]); out.backward(); opt.step()
        tot += float(out) * len(idx)
    ep += 1
    with torch.no_grad():
        sc = net(VX).squeeze(1)
        acc = float(((sc > 0).float() == VY.squeeze(1)).float().mean())
        p = torch.sigmoid(sc)
        pos = p[VY.squeeze(1) > 0.5]; neg = p[VY.squeeze(1) <= 0.5]
        auc = float((pos.unsqueeze(1) > neg.unsqueeze(0)).float().mean()) if len(pos) and len(neg) else float("nan")
    print(f"epoch {ep} loss {tot / n:.4f} valid acc {acc:.3f} auc {auc:.3f} t {time.time() - t0:.0f}s", flush=True)
    torch.save(net.state_dict(), "/tmp/rf/bnd.pt")
