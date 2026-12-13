from PIL import Image
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter1d

im = Image.open('image-b79995f2.jpg').convert('RGB')
A = np.asarray(im).astype(np.float32)
Hh, Ww = A.shape[:2]

SC = 15.9; XM = 648.0
ARCH_O = (600.0, 430.0)          # arch image origin = incisal edge of the centrals
YINC = 478.0                     # where that edge lands on his photo
K = SC / 15.5

abot = np.load('arch_bot.npy')
ax = np.arange(len(abot), dtype=float)
ok = ~np.isnan(abot)
abot = np.interp(ax, ax[ok], abot[ok])

xs = np.arange(Ww, dtype=float)
# design incisal edge, per photo column
src_ax = (xs - XM) / K + ARCH_O[0]
design_bot = YINC + (np.interp(src_ax, ax, abot) - ARCH_O[1]) * K
design_bot = gaussian_filter1d(design_bot, 2.0)

# his own gum line stays exactly as it is
top = np.load('top.npy'); bot = np.load('bot.npy'); X0 = 380
def Ts(x):
    return np.interp(np.clip(x - X0, 0, len(top) - 1), np.arange(len(top)), top)
def Bs(x):
    return np.interp(np.clip(x - X0, 0, len(bot) - 1), np.arange(len(bot)), bot)

# horizontal remap: tooth boundaries from the design layout
src_b = np.array([0, 412, 513, 648, 792, 874, Ww], float)
dst_b = np.array([0, 412, 508, 648, 788, 884, Ww], float)
src_x = gaussian_filter1d(np.interp(xs, dst_b, src_b), 3)
gx, gy = np.meshgrid(src_x, np.arange(Hh))
Himg = np.stack([map_coordinates(A[:, :, c], [gy, gx], order=1, mode='nearest')
                 for c in range(3)], axis=2)

sh_t = gaussian_filter1d(np.array([Ts(s) for s in src_x]), 4)
sh_b = gaussian_filter1d(np.array([Bs(s) for s in src_x]), 4)

fade = np.clip(1 - (np.abs(xs - XM) - 320) / 110, 0, 1)
tg_t = sh_t
tg_b = sh_b * (1 - fade) + design_bot * fade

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

# only the teeth move
up = np.clip((yy - (T + 1)) / 14.0, 0, 1)
dn = np.clip(((B + 3) - yy) / 10.0, 0, 1)
mask = np.clip(up * dn * fade[None, :], 0, 1)[:, :, None]
Wimg = A * (1 - mask) + Wimg * mask

Image.fromarray(np.clip(Wimg, 0, 255).astype(np.uint8)).save('warped5.png')
print('ok')
