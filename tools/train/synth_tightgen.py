"""Procedural synthetic upper-front-row images with per-tooth instance polygons, for training a
segmentation model to separate teeth that touch.

Why this generator: the app's finder merges neighbouring teeth into one outline on real photos, and no
column-brightness or column-gradient rule splits them. A model that has only ever seen teeth with a gap
between them has no reason to place a border at a contact line, so these images put the teeth in contact
(zero gap), keep the contact line visible as a thin tonal step, and vary the photo style so the model does
not learn one rendering.

Licence: generated here, no third-party data, no patient photos. Output is training-only and never ships.

  python3 tools/train/synth_tightgen.py --out /tmp/synth_tight --n 900 --seed 7
Writes images/{train,val} and labels/{train,val} (YOLO-seg: class + normalised x,y polygon points).
"""
import argparse, math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W = H = 512


def row_geometry(rng):
    """An upper front row: a level gum line, a shallow incisal arc, teeth in contact at the gum line."""
    n = rng.choice([6, 7, 8, 9])
    base = rng.uniform(0.095, 0.135)
    taper = rng.uniform(0.55, 0.92)
    widths = []
    for i in range(n):
        c = abs(i - (n - 1) / 2.0) / max(1.0, (n - 1) / 2.0)
        widths.append(base * (1.0 - (1.0 - taper) * c) * rng.uniform(0.88, 1.12))
    s = sum(widths)
    widths = [w / s for w in widths]
    span = rng.uniform(0.72, 0.94)
    x0 = (1.0 - span) / 2.0
    xs = [x0]
    for w in widths:
        xs.append(xs[-1] + w * span)
    # gum line nearly level, incisal edges on a shallow arc: centrals longest, laterals shorter
    gum = rng.uniform(0.30, 0.40)
    arc = rng.uniform(0.02, 0.07)
    tops, bots = [], []
    for i in range(n):
        c = abs(i - (n - 1) / 2.0) / max(1.0, (n - 1) / 2.0)
        hh = rng.uniform(0.24, 0.34) * (1.0 - 0.10 * c)
        top = gum + rng.uniform(-0.008, 0.008)
        tops.append(top)
        bots.append(top + hh + arc * c * c)
    return n, xs, tops, bots


def tooth_polygon(rng, xl, xr, top, bot):
    """A tooth in contact with its neighbours at the gum line, narrowing toward the incisal edge, corners rounded."""
    w = xr - xl
    tw = rng.uniform(0.86, 0.99)          # incisal width as a share of the gum width
    rot = rng.uniform(-0.01, 0.01) * w    # slight lean
    xl2 = xl + (w - w * tw) / 2.0 + rot
    xr2 = xl2 + w * tw
    r = rng.uniform(0.10, 0.22) * w       # corner radius at the incisal edge
    pts = [(xl, top), (xr, top)]          # gum line, shared with both neighbours
    pts.append((xr2, bot - r))
    for k in range(1, 5):                 # rounded lower-right corner
        a = (k / 4.0) * (math.pi / 2)
        pts.append((xr2 - r + r * math.cos(a), bot - r + r * math.sin(a)))
    mid = (xl2 + xr2) / 2.0
    pts.append((mid, bot - rng.uniform(0.0, 0.01)))
    for k in range(1, 5):                 # rounded lower-left corner
        a = (math.pi / 2) * (1 - k / 4.0)
        pts.append((xl2 + r - r * math.cos(a), bot - r + r * math.sin(a)))
    pts.append((xl2, bot - r))
    return pts


def render(rng, n, xs, tops, bots):
    img = Image.new('RGB', (W, H), (0, 0, 0))
    d = ImageDraw.Draw(img)
    # mouth background: gum above, darker lip/shadow around
    gum = (int(rng.uniform(185, 225)), int(rng.uniform(120, 160)), int(rng.uniform(125, 165)))
    lip = (int(rng.uniform(150, 205)), int(rng.uniform(95, 140)), int(rng.uniform(100, 145)))
    d.rectangle([0, 0, W, H], fill=lip)
    d.rectangle([0, int(min(tops) - 0.10 * H), W, int(max(bots) + 0.14 * H)], fill=gum)
    polys, meta = [], []
    for i in range(n):
        p = tooth_polygon(rng, xs[i], xs[i + 1], tops[i], bots[i])
        lum = rng.uniform(196, 238)
        warm = rng.uniform(-8, 14)
        col = (int(min(255, lum + warm)), int(min(255, lum - 2)), int(min(255, lum - 10 - warm * 0.4)))
        d.polygon([(x * W, y * H) for x, y in p], fill=col)
        # contact shading: darken the two vertical contact edges slightly so the junction is a real edge
        for xe, sgn in ((xs[i], 1), (xs[i + 1], -1)):
            for k in range(2):
                a = (xe * W) + sgn * k
                d.line([(a, (tops[i] + 0.25 * (bots[i] - tops[i])) * H), (a, bots[i] * H)],
                       fill=tuple(max(0, c - 14 - 6 * k) for c in col))
        polys.append(p)
        meta.append((xs[i], xs[i + 1], tops[i], bots[i]))
    img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0.3, 1.5)))
    a = np.asarray(img, dtype=np.float32)
    # lighting gradient, vignette, colour cast, noise
    gx, gy = rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25)
    yy, xx = np.mgrid[0:H, 0:W]
    grad = 1.0 + gx * (xx / W - 0.5) * 2 + gy * (yy / H - 0.5) * 2
    r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
    a *= (grad * (1.0 - rng.uniform(0.0, 0.28) * r))[..., None]
    a[..., 0] *= rng.uniform(0.94, 1.10)
    a[..., 2] *= rng.uniform(0.90, 1.06)
    a += np.random.normal(0, rng.uniform(1.5, 7.0), a.shape)
    if rng.random() < 0.5:                            # specular highlight on one tooth
        i = rng.randrange(n)
        cx = rng.uniform(xs[i] + 0.2 * (xs[i + 1] - xs[i]), xs[i] + 0.8 * (xs[i + 1] - xs[i])) * W
        cy = rng.uniform(tops[i] + 0.25 * (bots[i] - tops[i]), tops[i] + 0.7 * (bots[i] - tops[i])) * H
        rad = rng.uniform(3, 11)
        m = ((xx - cx) ** 2 + (yy - cy) ** 2) < rad ** 2
        a[m] = np.clip(a[m] + rng.uniform(25, 70), 0, 255)
    a = np.clip(a, 0, 255).astype(np.uint8)
    return Image.fromarray(a), polys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--n', type=int, default=900)
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--val-frac', type=float, default=0.08)
    a = ap.parse_args()
    for sp in ('train', 'val'):
        os.makedirs(os.path.join(a.out, 'images', sp), exist_ok=True)
        os.makedirs(os.path.join(a.out, 'labels', sp), exist_ok=True)
    rng = random.Random(a.seed)
    np.random.seed(a.seed)
    nval = max(4, int(a.n * a.val_frac))
    for i in range(a.n):
        sp = 'val' if i < nval else 'train'
        geom = row_geometry(rng)
        img, polys = render(rng, *geom)
        name = 'synth_%05d' % i
        img.save(os.path.join(a.out, 'images', sp, name + '.jpg'), quality=92)
        with open(os.path.join(a.out, 'labels', sp, name + '.txt'), 'w') as f:
            for p in polys:
                f.write('0 ' + ' '.join('%.5f %.5f' % (x, y) for x, y in p) + '\n')
    print('wrote %d images (%d val) to %s' % (a.n, nval, a.out))


if __name__ == '__main__':
    main()
