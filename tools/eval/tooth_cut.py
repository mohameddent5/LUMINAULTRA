"""2D geodesic graph cut for the tooth mask (replaces the percentile-threshold mask in train_borders).

Formulation (after the published geodesic graph cut of Price, Morse & Cohen 2010, as used in
dental-mesh-workbench D78, MIT; re-implemented for pixels, no code copied):
    E(L) = sum_p D_p(L_p) + mu * sum_{(p,q) cut} len_pq * w_pq,    w_pq = floor + (1-floor)/(1 + beta*s_pq)
  seeds are hard constraints; D from two geodesic arrival distances over an edge-cost field:
    p = dG / (dT + dG),  D_tooth = -log p,  D_bg = -log(1-p)
  s = edge strength (Lab gradient + thin dark-valley). `floor` stops the cut carving thin dark lines out of
  a tooth (the 2D failure the mesh version does not have).
Never silent: raises on empty seeds and returns diagnostics so a term that contributes nothing is visible.
Needs: numpy, scipy, scikit-image, PyMaxflow.
"""
import numpy as np
import maxflow
from scipy import ndimage as ndi
from skimage.color import rgb2lab
from skimage.graph import MCP_Geometric
from skimage.transform import resize

INF = 1e9


def _norm(x, q=95):
    return x / (np.percentile(x, q) + 1e-9)


def edge_strength(lab):
    L = ndi.gaussian_filter(lab[..., 0], 1.0)
    g = np.zeros_like(L)
    for c in range(3):
        ch = ndi.gaussian_filter(lab[..., c], 1.0)
        g += ndi.sobel(ch, 0) ** 2 + ndi.sobel(ch, 1) ** 2
    grad = _norm(np.sqrt(g))
    valley = _norm(np.maximum(0, ndi.gaussian_filter(lab[..., 0], 4) - L))
    return np.clip(grad + valley, 0, 4)


def auto_seeds(lab, hi_q=88, lo_q=35):
    L, a = lab[..., 0], lab[..., 1]
    mad = lambda x: np.median(np.abs(x - np.median(x))) + 1e-6
    score = (L - np.median(L)) / mad(L) - (a - np.median(a)) / mad(a)
    tooth = ndi.binary_erosion(score > np.percentile(score, hi_q), iterations=2)
    bg = score < np.percentile(score, lo_q)
    bg[0, :] = bg[-1, :] = bg[:, 0] = bg[:, -1] = True     # image border is never tooth
    return tooth, bg & ~tooth, score


def _geo(cost, seeds):
    pts = list(zip(*np.where(seeds)))
    return MCP_Geometric(cost).find_costs(pts)[0]


def segment(rgb, mu=6.0, beta=3.0, floor=0.35, tooth_seeds=None, bg_seeds=None, max_side=640):
    rgb = np.asarray(rgb)
    H0, W0 = rgb.shape[:2]
    s = min(1.0, max_side / max(H0, W0))
    im = resize(rgb, (int(H0 * s), int(W0 * s)), anti_aliasing=True, preserve_range=True).astype(np.uint8) if s < 1 else rgb
    lab = rgb2lab(im)
    st = edge_strength(lab)
    ts, bs, _ = auto_seeds(lab)
    if tooth_seeds is not None:
        ts = resize(tooth_seeds.astype(float), st.shape, order=0) > 0.5
    if bg_seeds is not None:
        bs = resize(bg_seeds.astype(float), st.shape, order=0) > 0.5
    if ts.sum() < 20 or bs.sum() < 20:
        raise ValueError(f"seeds too small (tooth {int(ts.sum())}, bg {int(bs.sum())}): refusing to guess")
    cost = 0.02 + st
    dT, dG = _geo(cost, ts), _geo(cost, bs)
    p = np.clip(dG / (dT + dG + 1e-9), 1e-3, 1 - 1e-3)
    Dt, Db = -np.log(p), -np.log(1 - p)           # cost of labelling tooth / background
    Dt[ts], Db[ts] = 0, INF
    Dt[bs], Db[bs] = INF, 0
    g = maxflow.GraphFloat()
    ids = g.add_grid_nodes(st.shape)
    for dy, dx, ln in ((0, 1, 1.0), (1, 0, 1.0), (1, 1, 2 ** .5), (1, -1, 2 ** .5)):
        sh = np.roll(np.roll(st, -dy, 0), -dx, 1)
        w = mu * (floor + (1 - floor) / (1 + beta * 0.5 * (st + sh))) / ln
        struct = np.zeros((3, 3)); struct[1 + dy, 1 + dx] = 1
        valid = np.ones(st.shape, bool)
        if dy: valid[-1, :] = False
        if dx > 0: valid[:, -1] = False
        if dx < 0: valid[:, 0] = False
        g.add_grid_edges(ids, weights=np.where(valid, w, 0), structure=struct, symmetric=True)
    g.add_grid_tedges(ids, Db, Dt)                  # source side = tooth
    g.maxflow()
    mask = ~g.get_grid_segments(ids)                # True = source segment = tooth
    if s < 1:
        mask = resize(mask.astype(float), (H0, W0), order=0) > 0.5
    return mask, dict(tooth_seed_px=int(ts.sum()), bg_seed_px=int(bs.sum()), area_frac=float(mask.mean()),
                      grew_vs_seed=float(mask.sum() / max(1, ts.sum() / (s * s))))
