from PIL import Image
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter1d

im = Image.open('image-b79995f2.jpg').convert('RGB')
A = np.asarray(im).astype(np.float32)
Hh, Ww = A.shape[:2]

SC = 15.9; XM = 648.0; YINC = 476.0
CW, CH = 8.8, 8.3
LW, LH = 6.6, 7.6
DROP = 0.55

# design teeth: (centre x mm, width mm, height mm, incisal drop mm)
DES = [(-(CW + LW/2), LW, LH, DROP),
       (-CW/2,        CW, CH, 0.0),
       ( CW/2,        CW, CH, 0.0),
       ( CW + LW/2,   LW, LH, DROP)]

CERV_DEPTH = 0.30 * SC     # zenith above papilla
INC_ROUND  = 0.30 * SC     # corner rounding at the incisal
ZEN_OFF    = 0.15          # zenith sits distal of centre (in u units)

def s_of(u, zu):
    """0 at the zenith, 1 at either approximal edge."""
    s = np.where(u >= zu, (u - zu) / max(1.0 - zu, 1e-6),
                            (zu - u) / max(1.0 + zu, 1e-6))
    return np.clip(s, 0.0, 1.0)

xs = np.arange(Ww, dtype=float)
cerv = np.full(Ww, np.nan)
inci = np.full(Ww, np.nan)

for cx_mm, w_mm, h_mm, drop_mm in DES:
    cx = XM + cx_mm * SC
    half = w_mm * SC / 2.0
    y_inc = YINC - drop_mm * SC
    y_pap = y_inc - h_mm * SC
    zu = ZEN_OFF if cx_mm > 0 else -ZEN_OFF
    u = (xs - cx) / half
    m = np.abs(u) <= 1.0
    if not m.any():
        continue
    s_ = s_of(u[m], zu)
    c = y_pap - CERV_DEPTH * (1.0 - s_**2)
    old = cerv[m]
    cerv[m] = c if np.isnan(old).all() else np.fmax(old, c)

# incisal plane comes from the design tool's own layout: real widths,
# real smile arc, laterals and canines stepping up from the centrals
abot = np.load('arch_bot.npy')
ax_ = np.arange(len(abot), dtype=float)
ok_ = ~np.isnan(abot)
abot = np.interp(ax_, ax_[ok_], abot[ok_])
src_ax = (xs - XM) / (SC / 15.5) + 600.0
inci = YINC + (np.interp(src_ax, ax_, abot) - 430.0) * (SC / 15.5)

# fill gaps (between/outside teeth) by interpolation, then smooth
def fill(v, xs):
    ok = ~np.isnan(v)
    return np.interp(xs, xs[ok], v[ok])
cerv = gaussian_filter1d(fill(cerv, xs), 9.0)
inci = gaussian_filter1d(fill(inci, xs), 9.0)

# ---- horizontal remap, unchanged
src_b = np.array([0, 412, 513, 648, 792, 874, Ww], float)
dst_b = np.array([0, 403, 508, 648, 788, 893, Ww], float)
src_x = gaussian_filter1d(np.interp(xs, dst_b, src_b), 3)
gx, gy = np.meshgrid(src_x, np.arange(Hh))
Himg = np.stack([map_coordinates(A[:, :, c], [gy, gx], order=1, mode='nearest')
                 for c in range(3)], axis=2)

# ---- vertical remap
top = np.load('top.npy'); bot = np.load('bot.npy'); X0 = 380
def Ts(x):
    return np.interp(np.clip(x - X0, 0, len(top) - 1), np.arange(len(top)), top)
def Bs(x):
    return np.interp(np.clip(x - X0, 0, len(bot) - 1), np.arange(len(bot)), bot)
sh_t = np.array([Ts(s) for s in src_x])
sh_b = np.array([Bs(s) for s in src_x])
sh_t = gaussian_filter1d(sh_t, 5); sh_b = gaussian_filter1d(sh_b, 5)

fade = np.clip(1 - (np.abs(xs - XM) - 300) / 120, 0, 1)
# the design is applied as a smooth low-frequency correction, so his own
# embrasures, incisal contour and papilla shape survive the warp
corr_t = gaussian_filter1d(fade * (cerv - sh_t), 22)
corr_b = gaussian_filter1d(fade * (inci - sh_b), 22)
tg_t = sh_t + corr_t
tg_b = sh_b + corr_b

yy = np.arange(Hh)[:, None]
col_t = sh_t[None, :]; col_b = sh_b[None, :]
T = tg_t[None, :]; B = tg_b[None, :]
frac = np.clip((yy - T) / np.maximum(B - T, 1), 0, 1)
mid = col_t + frac * (col_b - col_t)
below = gaussian_filter1d(sh_b - tg_b, 40)
src_y = np.where(yy < T, yy, np.where(yy > B, yy + below[None, :], mid))

gx2 = np.broadcast_to(xs[None, :], (Hh, Ww)).astype(float)
Wimg = np.stack([map_coordinates(Himg[:, :, c], [src_y, gx2], order=1, mode='nearest')
                 for c in range(3)], axis=2)

# composite: only the teeth move. Everything above the cervical line and
# below the incisal edge stays his original pixels, so the gum does not streak.
up   = np.clip((yy - (T + 1)) / 14.0, 0, 1)
dn   = np.clip(((B + 3) - yy) / 10.0, 0, 1)
mask = up * dn * fade[None, :]
mask = np.clip(mask, 0, 1)[:, :, None]
Wimg = A * (1 - mask) + Wimg * mask
Image.fromarray(np.clip(Wimg, 0, 255).astype(np.uint8)).save('warped3.png')
print('saved warped3.png', Wimg.shape)
