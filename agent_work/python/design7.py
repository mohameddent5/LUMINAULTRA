from PIL import Image
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter1d

im = Image.open('image-b79995f2.jpg').convert('RGB')
A = np.asarray(im).astype(np.float32)
Hh, Ww = A.shape[:2]

# ---- the design silhouette, from dentist_rules.js
D = np.asarray(Image.open('design_fill.png').convert('L')).astype(np.float32)
Dh, Dw = D.shape
solid = D > 110
cerv = np.full(Dw, np.nan); inci = np.full(Dw, np.nan)
for x in range(Dw):
    col = np.where(solid[:, x])[0]
    if len(col) > 6:
        cerv[x] = col.min(); inci[x] = col.max()
xs = np.arange(Ww, dtype=float)
ok = ~np.isnan(cerv)
cerv = np.interp(xs, np.arange(Dw)[ok], cerv[ok])
inci = np.interp(xs, np.arange(Dw)[ok], inci[ok])
cerv = gaussian_filter1d(cerv, 3.0); inci = gaussian_filter1d(inci, 3.0)

# ---- horizontal remap: his boundaries onto the design boundaries
src_b = np.array([0, 412, 513, 648, 792, 874, Ww], float)
dst_b = np.array([0, 410, 508, 648, 788, 886, Ww], float)
src_x = gaussian_filter1d(np.interp(xs, dst_b, src_b), 3)
gx, gy = np.meshgrid(src_x, np.arange(Hh))
Himg = np.stack([map_coordinates(A[:, :, c], [gy, gx], order=1, mode='nearest')
                 for c in range(3)], axis=2)

top = np.load('top.npy'); bot = np.load('bot.npy'); X0 = 380
def Ts(x):
    return np.interp(np.clip(x - X0, 0, len(top) - 1), np.arange(len(top)), top)
def Bs(x):
    return np.interp(np.clip(x - X0, 0, len(bot) - 1), np.arange(len(bot)), bot)
sh_t = gaussian_filter1d(np.array([Ts(s) for s in src_x]), 4)
sh_b = gaussian_filter1d(np.array([Bs(s) for s in src_x]), 4)

XM = 648.0
fade = np.clip(1 - (np.abs(xs - XM) - 330) / 110, 0, 1)
tg_t = sh_t * (1 - fade) + (0.45 * sh_t + 0.55 * cerv) * fade
tg_b = sh_b * (1 - fade) + inci * fade

yy = np.arange(Hh)[:, None]
T = tg_t[None, :]; B = tg_b[None, :]
col_t = sh_t[None, :]; col_b = sh_b[None, :]
frac = np.clip((yy - T) / np.maximum(B - T, 1), 0, 1)
mid = col_t + frac * (col_b - col_t)
below = gaussian_filter1d(sh_b - tg_b, 40)
src_y = np.where(yy < T, yy, np.where(yy > B, yy + below[None, :], mid))

gx2 = np.broadcast_to(xs[None, :], (Hh, Ww)).astype(float)
Wimg = np.stack([map_coordinates(Himg[:, :, c], [src_y, gx2], order=1, mode='nearest')
                 for c in range(3)], axis=2)

up = np.clip((yy - (T + 1)) / 12.0, 0, 1)
dn = np.clip(((B + 3) - yy) / 10.0, 0, 1)
mask = np.clip(up * dn * fade[None, :], 0, 1)[:, :, None]
Wimg = A * (1 - mask) + Wimg * mask

Image.fromarray(np.clip(Wimg, 0, 255).astype(np.uint8)).save('warped7.png')
print('ok')
