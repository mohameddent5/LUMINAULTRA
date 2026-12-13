from PIL import Image
import numpy as np
from scipy.ndimage import gaussian_filter1d

A = np.asarray(Image.open('image-b79995f2.jpg').convert('RGB')).astype(np.float32)
H, W = A.shape[:2]
XM = 648
xs = np.arange(W)

# vertical extent of the smile we are allowed to touch
top = np.load('top.npy'); bot = np.load('bot.npy'); X0 = 380
def Ts(x): return np.interp(np.clip(x-X0,0,len(top)-1), np.arange(len(top)), top)
def Bs(x): return np.interp(np.clip(x-X0,0,len(bot)-1), np.arange(len(bot)), bot)
gum = gaussian_filter1d(np.array([Ts(x) for x in xs]), 5)
inc = gaussian_filter1d(np.array([Bs(x) for x in xs]), 5)

# mirror the left half about the midline
flip = A[:, ::-1, :]
shift = W - 2*XM            # flip maps x -> W-1-x ; we want x -> 2*XM-x
out = A.copy()
yy = np.arange(H)[:, None]
band = np.clip((yy - (gum[None,:] - 6)) / 10.0, 0, 1) * np.clip(((inc[None,:] + 6) - yy) / 10.0, 0, 1)
# horizontal blend: 0 at the midline, 1 well past the lateral
h = np.clip((xs - (XM - 38)) / 76.0, 0, 1) * np.clip((XM + 250 - xs) / 60.0, 0, 1)
m = (band * h[None, :])[:, :, None]

src = np.zeros_like(A)
for x in range(W):
    sx = 2*XM - x
    if 0 <= sx < W:
        src[:, x, :] = flip[:, W-1-sx, :] if False else A[:, sx, :][:, ::-1] if False else flip[:, W-1-sx, :]
# simpler: flipped array index
src = np.stack([np.where((2*XM - xs >= 0) & (2*XM - xs < W),
                         A[:, np.clip(2*XM - xs, 0, W-1), c], A[:, :, c]) for c in range(3)], axis=2)
# match the mirrored side's exposure to the receiving side so it does not
# read as a pasted-in block: gain from the overlap band across the midline
ov = np.abs(xs - XM) < 45
gains = []
for c in range(3):
    a_mean = A[:, ov, c].mean()
    s_mean = src[:, ov, c].mean()
    gains.append(float(np.clip(a_mean / max(s_mean, 1e-3), 0.85, 1.15)))
src = src * np.array(gains, dtype=np.float32)[None, None, :]
print('gains', [round(g, 3) for g in gains])
out = A * (1 - m) + src * m
Image.fromarray(np.clip(out,0,255).astype(np.uint8)).save('mirrored.png')
print('ok')
