import numpy as np
from scipy.signal import find_peaks
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree

def arch_curve(P, tip_z=5.0, deg=6, step=0.2):
    """Centre curve of the crown band: poly fit y=f(x) through low-z points, resampled by arc length."""
    T = P[P[:, 2] < tip_z]
    c = np.polyfit(T[:, 0], T[:, 1], deg)
    xs = np.linspace(T[:, 0].min(), T[:, 0].max(), 4000)
    ys = np.polyval(c, xs)
    d = np.r_[0, np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))]
    s = np.arange(0, d[-1], step)
    return np.c_[np.interp(s, d, xs), np.interp(s, d, ys)], s

def unroll(P, curve, s):
    """Arc-length coordinate and signed lateral offset for every vertex."""
    tree = cKDTree(curve); dist, idx = tree.query(P[:, :2])
    return s[idx], dist

def split_teeth(P, tip_z=9.0, bin_mm=0.25, smooth_mm=0.7, prominence=0.35, side=12.0):
    curve, s = arch_curve(P)
    S, off = unroll(P, curve, s)
    band = (off < side) & (P[:, 2] < tip_z)
    bins = np.arange(S[band].min(), S[band].max() + bin_mm, bin_mm)
    bi = np.digitize(S[band], bins) - 1
    prof = np.full(len(bins), np.nan)
    for b in range(len(bins)):
        zz = P[band][bi == b, 2]
        if len(zz): prof[b] = np.percentile(zz, 5)
    ok = ~np.isnan(prof); prof = np.interp(np.arange(len(bins)), np.where(ok)[0], prof[ok])
    sm = gaussian_filter1d(prof, smooth_mm / bin_mm)
    peaks, _ = find_peaks(sm, prominence=prominence)          # peaks of depth = interdental ridges
    edges = np.r_[bins[0] - 1e-6, bins[peaks], bins[-1] + 1e-6]
    lab = np.full(len(P), -1)
    tooth_of = np.clip(np.digitize(S, edges) - 1, 0, len(edges) - 2)
    lab[band] = tooth_of[band]
    return lab, dict(curve=curve, s=s, S=S, off=off, bins=bins, prof=prof, sm=sm, peaks=peaks, edges=edges)

def refine_anterior(info, max_w=9.0, bin_mm=0.25, min_w=5.0):
    """Split over-wide segments (flat incisal run) using finer, lower-prominence dips."""
    bins, prof = info['bins'], info['prof']; edges = list(info['edges'])
    fine = gaussian_filter1d(prof, 0.3 / bin_mm)
    out = [edges[0]]
    for a, b in zip(edges[:-1], edges[1:]):
        w = b - a
        n = int(round(w / 7.0))
        if w > max_w and n >= 2:
            sel = (bins > a + min_w * 0.6) & (bins < b - min_w * 0.6)
            idx = np.where(sel)[0]
            pk, pr = find_peaks(fine[idx], prominence=0.03)
            chosen = []
            for j in np.argsort(-pr['prominences']):
                x = bins[idx][pk[j]]
                if all(abs(x - c) >= min_w for c in chosen + [a, b]): chosen.append(x)
                if len(chosen) == n - 1: break
            out += sorted(chosen)
        out.append(b)
    return np.array(out)

def labels_from_edges(P, info, edges, tip_z=9.0, side=12.0):
    S, off = info['S'], info['off']
    band = (off < side) & (P[:, 2] < tip_z)
    lab = np.full(len(P), -1)
    t = np.clip(np.digitize(S, edges) - 1, 0, len(edges) - 2)
    lab[band] = t[band]
    return lab

def outward_extent(P, info, tip_z=6.0, bin_mm=0.25):
    """Labial silhouette r(s): farthest outward offset of crown points per arc-length bin."""
    curve = info['curve']; S = info['S']; cen = curve.mean(0)
    xy = P[:, :2]
    from scipy.spatial import cKDTree
    _, idx = cKDTree(curve).query(xy)
    cp = curve[idx]
    out = (np.linalg.norm(xy - cen, axis=1) > np.linalg.norm(cp - cen, axis=1))
    signed = np.where(out, 1, -1) * info['off']
    bins = info['bins']; r = np.full(len(bins), np.nan)
    sel = (P[:, 2] < tip_z) & (info['off'] < 12)
    bi = np.digitize(S[sel], bins) - 1
    for b in range(len(bins)):
        v = signed[sel][bi == b]
        if len(v): r[b] = v.max()
    ok = ~np.isnan(r); return np.interp(np.arange(len(bins)), np.where(ok)[0], r[ok])

def refine_with_silhouette(info, r, edges, max_w=9.0, min_w=5.0, bin_mm=0.25, prom=0.12):
    bins = info['bins']; rs = gaussian_filter1d(r, 0.4 / bin_mm)
    out = [edges[0]]
    for a, b in zip(edges[:-1], edges[1:]):
        w = b - a
        if w > max_w:
            n = max(2, int(round(w / 7.0)))
            idx = np.where((bins > a + 2.5) & (bins < b - 2.5))[0]
            pk, pr = find_peaks(-rs[idx], prominence=prom)
            chosen = []
            for j in np.argsort(-pr['prominences']):
                x = bins[idx][pk[j]]
                if all(abs(x - c) >= min_w for c in chosen + [a, b]): chosen.append(x)
                if len(chosen) == n - 1: break
            out += sorted(chosen)
        out.append(b)
    return np.array(out)

def refit_curve(P, curve, s, iters=4, tip_z=4.0, step=0.2):
    from scipy.spatial import cKDTree
    for _ in range(iters):
        tree = cKDTree(curve); d, idx = tree.query(P[:, :2])
        sel = (P[:, 2] < tip_z) & (d < 8)
        sb = (s[idx[sel]] / 1.0).astype(int); xy = P[sel, :2]
        ids = np.unique(sb)
        cx = np.array([xy[sb == i].mean(0) for i in ids]); ss = np.array([i + .5 for i in ids])
        cxs = np.c_[gaussian_filter1d(cx[:, 0], 2), gaussian_filter1d(cx[:, 1], 2)]
        dd = np.r_[0, np.cumsum(np.hypot(*np.diff(cxs, axis=0).T))]
        s_new = np.arange(0, dd[-1], step)
        curve = np.c_[np.interp(s_new, dd, cxs[:, 0]), np.interp(s_new, dd, cxs[:, 1])]; s = s_new
    return curve, s
