"""dsd_pipeline.py - self-tuning end-to-end analysis for one arch scan (upper arch, mm).
analyze(path) -> dict(report rows, flags, params, D) ; save_overlay(res, png)
Fixes: (1) gum-line heights via dsd_fix, (2) contact-based widths, (3) per-scan autotune + QA flags."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, itertools, time
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks
from scipy.spatial import cKDTree
import seg, arch_seg as A, dsd_fix as F

def orient(m, zsign):
    V = m.vertices - m.vertices.mean(0)
    w, v = np.linalg.eigh(np.cov(V.T))
    R = np.vstack([v[:, 2], v[:, 1], v[:, 0]])
    if np.linalg.det(R) < 0: R[1] *= -1
    P = V @ R.T
    if zsign < 0: P[:, 2] *= -1; P[:, 1] *= -1
    P[:, 2] -= P[:, 2].min()
    return P

def build_centerline(P):
    curve, s = A.arch_curve(P)
    return A.refit_curve(P, curve, s)

def split(P, curve, s, prom, smooth, tip_z, sil_prom=0.08):
    """Same as arch_seg.split_teeth but with an explicit curve and tunable parameters."""
    S, off = A.unroll(P, curve, s)
    band = (off < 12.0) & (P[:, 2] < tip_z)
    if band.sum() < 2000: return None
    bins = np.arange(S[band].min(), S[band].max() + 0.25, 0.25)
    bi = np.digitize(S[band], bins) - 1; Pb = P[band]
    prof = np.full(len(bins), np.nan)
    for b in range(len(bins)):
        zz = Pb[bi == b, 2]
        if len(zz): prof[b] = np.percentile(zz, 5)
    ok = ~np.isnan(prof)
    if ok.sum() < 20: return None
    prof = np.interp(np.arange(len(bins)), np.where(ok)[0], prof[ok])
    sm = gaussian_filter1d(prof, smooth / 0.25)
    pk, _ = find_peaks(sm, prominence=prom)
    edges = np.r_[bins[0] - 1e-6, bins[pk], bins[-1] + 1e-6]
    info = dict(curve=curve, s=s, S=S, off=off, bins=bins, prof=prof, sm=sm, peaks=pk, edges=edges)
    r = A.outward_extent(P, info)
    e2 = A.refine_with_silhouette(info, r, edges, prom=sil_prom)
    cen = curve.mean(0); _, idx = cKDTree(curve).query(P[:, :2]); cp = curve[idx]
    sg = np.where(np.linalg.norm(P[:, :2] - cen, axis=1) > np.linalg.norm(cp - cen, axis=1), 1, -1) * off
    return dict(P=P, curve=curve, s=s, info=info, edges=e2, signed=sg, S=S)

def score(D):
    """Higher is better: tooth count near 14 (+/-2 ok), widths in a tooth-like range, L/R symmetry."""
    if D is None: return -9
    w = np.diff(D['edges']); n = len(w)
    if n < 8: return -5
    core = w[1:-1]                                  # ignore the two tuberosity ends
    plaus = np.mean((core > 4.5) & (core < 12.5))
    sym = np.mean(np.abs(core - core[::-1])) / core.mean()
    count = -abs(n - 14) * 0.15
    return plaus * 2 - sym * 3 + count

def autotune(path, verbose=True):
    m = seg.load(path); best = (-99, None, None)
    for zsign in (+1, -1):
        P = orient(m, zsign)
        try: curve, s = build_centerline(P)
        except Exception: continue
        for prom, sm_mm, tz in itertools.product((0.2, 0.35, 0.5, 0.7), (0.5, 0.7, 1.0), (9.0, 12.0)):
            D = split(P, curve, s, prom, sm_mm, tz); sc = score(D)
            if sc > best[0]: best = (sc, D, dict(zsign=zsign, prominence=prom, smooth_mm=sm_mm, tip_z=tz))
    if verbose: print("autotune ->", best[2], "score", round(best[0], 2))
    return best[1], best[2], best[0], m

REF_H = {"CI": (9.0, 12.0), "LI": (7.5, 10.5), "C": (8.0, 11.0), "PM1": (6.5, 9.5), "PM2": (6.0, 9.0), "M1": (5.0, 9.0)}
REF_W = {"CI": (7.5, 10.0), "LI": (5.5, 8.0), "C": (6.5, 9.0), "PM1": (6.0, 8.5), "PM2": (5.5, 8.0), "M1": (9.0, 12.0)}

def analyze(path):
    D, params, sc, m = autotune(path)
    if D is None: return dict(error="no usable segmentation")
    n = len(D['edges']) - 1
    names = (["tub"] + ["M1", "PM2", "PM1", "C", "LI", "CI"] + ["CI", "LI", "C", "PM1", "PM2", "M1"] + ["tub"]) if n == 14 else [f"t{i}" for i in range(n)]
    W = F.contact_widths(D)
    H, I = [np.nan], [None]
    for t in range(1, n - 1):
        h, inf = F.gingival_height(D, t); H.append(h); I.append(inf)
    H.append(np.nan); I.append(None)
    H2, fl = F.symmetric_pass(H, I, names) if n == 14 else (H, {})
    rows = []
    for t in range(n):
        nm = names[t]; flag = []
        if nm in REF_H and not np.isnan(H2[t]):
            lo, hi = REF_H[nm]; flag += ["H outside typical range"] if not lo <= H2[t] <= hi else []
            lo, hi = REF_W[nm]; flag += ["W outside typical range"] if not lo <= W[t] <= hi else []
        if t in fl: flag.append(fl[t])
        if nm != "tub" and I[t] is not None and I[t]['conf'] < 1.0: flag.append("weak margin signal")
        rows.append(dict(tooth=nm, width=W[t], height=H2[t], ratio=W[t] / H2[t] if H2[t] == H2[t] else np.nan, flags="; ".join(flag)))
    warn = []
    ci = [r['width'] for r in rows if r['tooth'] == "CI" and r['width'] == r['width']]
    if ci and np.mean(ci) < 6.6: warn.append("central incisors very narrow (<6.6 mm): this may be a LOWER arch - module assumes upper")
    if sc < 1.0: warn.append("low segmentation score: check the overlay before trusting any number")
    return dict(rows=rows, params=params, score=sc, D=D, n=n, warnings=warn)

def save_overlay(res, png):
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    D = res['D']; P = D['P']; lab = A.labels_from_edges(P, D['info'], D['edges'])
    fig, ax = plt.subplots(figsize=(8, 7)); sel = lab >= 0
    ax.scatter(P[::8, 0], P[::8, 1], s=.2, c='lightgrey'); ax.scatter(P[sel, 0], P[sel, 1], c=lab[sel] % 10, s=1, cmap="tab10")
    for t, r in enumerate(res['rows']):
        c = P[lab == t][:, :2].mean(0) if (lab == t).any() else None
        if c is not None: ax.text(c[0], c[1], f"{r['tooth']}\n{r['width']:.1f}/{r['height']:.1f}" if r['height'] == r['height'] else r['tooth'], fontsize=7, weight='bold', ha='center')
    ax.set_aspect('equal'); ax.set_title("width/height mm per tooth"); plt.tight_layout(); plt.savefig(png, dpi=80); plt.close()

if __name__ == "__main__":
    for p in sys.argv[1:]:
        t0 = time.time(); res = analyze(p)
        print("\n==", p.split('/')[-1], f"({time.time()-t0:.0f}s)  teeth segments:", res.get('n'))
        for w in res.get("warnings", []): print("  WARNING:", w)
        for r in res['rows']:
            print(f"  {r['tooth']:4s} W {r['width']:5.2f}  H {r['height']:5.2f}  W/H {r['ratio']:.2f}  {r['flags']}")
        save_overlay(res, p.split('/')[-1].rsplit('.', 1)[0] + "_qa.png")
