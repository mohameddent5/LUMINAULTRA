from PIL import Image
import numpy as np
from scipy.ndimage import gaussian_filter1d, binary_dilation

arch = np.asarray(Image.open('sd_arch.png').convert('RGB')).astype(np.float32)
photo = Image.open('image-b79995f2.jpg').convert('RGB')
P = np.asarray(photo).astype(np.float32)
Hp, Wp = P.shape[:2]

# ---- key the magenta background
r, g, b = arch[:, :, 0], arch[:, :, 1], arch[:, :, 2]
key = np.array([255.0, 0.0, 255.0])
dist = np.sqrt(((arch - key) ** 2).sum(axis=2))
alpha = np.clip((dist - 45) / 30.0, 0, 1)

# ---- crop to the arch
ys, xs = np.where(alpha > 0.4)
y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
print('arch bbox', x0, x1, y0, y1)

SC = 15.9 / 15.5          # arch px per mm -> photo px per mm
XM, YINC = 648.0, 478.0
# layer origin in the arch image was (600, 430)
ox, oy = 600, 430
sprite = Image.fromarray((np.dstack([arch, alpha * 255])).astype(np.uint8), 'RGBA')

W2 = int(sprite.width * SC); H2 = int(sprite.height * SC)
sprite = sprite.resize((W2, H2), Image.LANCZOS)
ax = int(round(XM - ox * SC)); ay = int(round(YINC - oy * SC))

# match his enamel colour: the renderer's B1 is bluer and paler than his teeth
src_patch = P[380:440, 560:700].reshape(-1, 3)
a_patch = np.asarray(sprite.convert('RGB')).astype(np.float32)
al = np.asarray(sprite)[:, :, 3] > 200
if al.any():
    tgt = src_patch.mean(axis=0)
    cur = a_patch[al].mean(axis=0)
    gain = np.clip(tgt / np.maximum(cur, 1), 0.55, 1.35)
    print('gain', gain)
    rgb = np.asarray(sprite.convert('RGB')).astype(np.float32) * gain
    sprite = Image.fromarray(np.dstack([np.clip(rgb,0,255),
        np.asarray(sprite)[:,:,3]]).astype(np.uint8), 'RGBA')

canvas = photo.convert('RGBA')
canvas.alpha_composite(sprite, (ax, ay))
C = np.asarray(canvas.convert('RGB')).astype(np.float32)

# ---- his own gum and lip go back on top: only the teeth change
top = np.load('top.npy'); X0 = 380
def Ts(x):
    return np.interp(np.clip(x - X0, 0, len(top) - 1), np.arange(len(top)), top)
gum = np.array([Ts(x) for x in np.arange(Wp, dtype=float)])
gum = gaussian_filter1d(gum, 7)

yy = np.arange(Hp)[:, None]
m_gum = np.clip(((gum[None, :] + 2) - yy) / 8.0, 0, 1)        # above the gum line
m_lip = np.clip((yy - 486) / 8.0, 0, 1)                        # below the incisal edge
keep = np.clip(m_gum + m_lip, 0, 1)[:, :, None]
C = P * keep + C * (1 - keep)

Image.fromarray(np.clip(C, 0, 255).astype(np.uint8)).save('comp1.png')
print('saved comp1.png')
