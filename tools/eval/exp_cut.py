import sys, itertools, time, pickle, numpy as np
CACHE = pickle.load(open('/tmp/synth_cache.pkl','rb'))
sys.path.insert(0, "../..")
from scipy import ndimage as ndi
import synth
from tooth_cut import segment
from boundary_eval import metrics, paired

def old_mask(im):          # the original train_borders.tooth_mask (threshold + largest component)
    im = im.astype(float); r, g, b = im[..., 0], im[..., 1], im[..., 2]
    lum = .299 * r + .587 * g + .114 * b; red = (r - g) / (lum + 1)
    m = (lum > np.percentile(lum, 55)) & (red < np.percentile(red, 60))
    m = ndi.binary_closing(ndi.binary_opening(m, iterations=2), iterations=3)
    lab, n = ndi.label(m)
    if not n: return m
    return ndi.binary_fill_holes(lab == 1 + int(np.argmax(ndi.sum(m, lab, range(1, n + 1)))))

def run(seeds, hard, **kw):
    rows = []
    for sd in seeds:
        img, gt = CACHE[(hard, sd)]
        try: new, _ = segment(img, **kw)
        except ValueError: new = np.zeros_like(gt)
        rows.append((metrics(old_mask(img), gt), metrics(new, gt)))
    return rows

def summ(rows, key): return np.mean([r[0][key] for r in rows]), np.mean([r[1][key] for r in rows])

# 1) tune on seeds 0..19 (normal + hard), small grid
grid = list(itertools.product([3.0, 8.0], [1.0, 4.0], [0.2, 0.5]))
best = None
for mu, beta, fl in grid:
    rows = run(range(0, 10), False, mu=mu, beta=beta, floor=fl) + run(range(0, 10), True, mu=mu, beta=beta, floor=fl)
    f1 = np.mean([r[1]["f1"] for r in rows])
    if best is None or f1 > best[0]: best = (f1, mu, beta, fl)
print("tuned on seeds 0-9 (normal+hard):  F1 %.3f at mu=%s beta=%s floor=%s" % best)
_, mu, beta, fl = best
# 2) held-out, evaluated once
for name, hard in (("normal", False), ("hard", True)):
    t = time.time(); rows = run(range(100, 140), hard, mu=mu, beta=beta, floor=fl)
    print(f"\nHELD-OUT {name}, 40 photos ({time.time()-t:.0f}s)")
    for key, lb in (("assd", True), ("hd95", True), ("f1", False), ("iou", False)):
        o, n = summ(rows, key); p = paired([r[0][key] for r in rows], [r[1][key] for r in rows], lb)
        print(f"  {key:5s} old {o:7.3f} -> new {n:7.3f}   paired change {p['mean_change']:+.3f}  t={p['t']:+.1f}  better {p['better']} / worse {p['worse']}")
