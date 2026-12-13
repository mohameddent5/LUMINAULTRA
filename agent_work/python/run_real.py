"""Drive the segmentation and measure every tooth.

WHAT CHANGED FROM YOUR VERSION

  * WIDTH is measured along the tooth's own mesio-distal axis, taken from its
    incisal edge, instead of along the arch tangent. The tangent is wrong for
    any tooth rotated in the arch: a canine turned 40 degrees off it reads about
    18 percent wide, and the same tooth measured along its own edge reads about
    0.1 percent. The edge belongs to the tooth, so it follows the tooth.
  * WIDTH is taken over the whole crown band, not only the z < 6 slab, so a
    tooth that flares below that slab is not measured at its narrowest.
  * NAMES come from distance to the midline, not from the segment index. One
    missed tooth used to shift every name below it; now the two segments either
    side of the arch apex are the centrals and everything is named outward from
    there, with anything beyond M2 left as "?" rather than mislabelled.
  * Both assumptions are now printed: which axis each width was measured along,
    and a flag on any width outside 4-13 mm, because that is the range where the
    answer is more likely to be a segmentation fault than a small tooth.

Everything else - the arch curve, the unroll, the ridge finding, the silhouette
refinement, the cervical margin from the concave ring - is yours and untouched.

    python run_real.py arch.stl
"""
import sys
sys.path.insert(0, '/home/claude')
import numpy as np
from seg import load, orient_occlusal_down, curvature_proxy
import arch_seg as A
from scipy.spatial import cKDTree

UP = np.array([0.0, 0.0, -1.0])          # P has z = 0 at the occlusal surface
PLAUSIBLE = (4.0, 13.0)


def incisal_axis(pts, up=UP, frac=0.15, min_elongation=1.5, min_points=50):
    """Direction of the incisal edge: the occlusal-most band of the segment,
    projected into the plane perpendicular to up, its principal direction.
    None when that band is too small or too round to define a line."""
    h = pts @ up
    band = pts[h >= np.quantile(h, 1.0 - frac)]
    if len(band) < min_points:
        return None
    q = band - band.mean(0)
    q = q - np.outer(q @ up, up)
    w, v = np.linalg.eigh(q.T @ q)
    if w[-1] <= 0:
        return None
    elongation = float(np.sqrt(w[-1] / max(w[-2], 1e-12)))
    if elongation < min_elongation:
        return None
    d = v[:, -1]
    d = d - (d @ up) * up
    n = np.linalg.norm(d)
    if n < 1e-9:
        return None
    return d / n


def names_from_midline(n_seg, edges, s_apex):
    """Type names by distance from the arch apex, never by index."""
    k = int(np.clip(np.searchsorted(edges, s_apex) - 1, 0, n_seg - 1))
    ladder = ['CI', 'LI', 'C', 'PM1', 'PM2', 'M1', 'M2', 'M3']
    names = ['?'] * n_seg
    for d, kind in enumerate(ladder):
        for t, side in ((k - d, 'L'), (k + 1 + d, 'R')):
            if 0 <= t < n_seg and names[t] == '?':
                names[t] = kind + side
    return names, k


def process(path):
    m = load(path)
    P, R = orient_occlusal_down(m)
    curve, s = A.arch_curve(P)
    curve, s = A.refit_curve(P, curve, s)
    A.arch_curve = lambda P_, **k: (curve, s)

    lab0, info = A.split_teeth(P)
    r = A.outward_extent(P, info)
    e = A.refine_with_silhouette(info, r, info['edges'], prom=0.08)
    lab = A.labels_from_edges(P, info, e)

    k_prox = curvature_proxy(m, P)
    S, off = info['S'], info['off']
    cen = curve.mean(0)
    _, idx = cKDTree(curve).query(P[:, :2])
    cp = curve[idx]
    outward = np.linalg.norm(P[:, :2] - cen, axis=1) > np.linalg.norm(cp - cen, axis=1)

    # The midline is the arch apex: the point of the curve furthest from the
    # chord joining its two ends. NOT the point furthest from the centroid -
    # on a horseshoe the centroid sits inside the U and the furthest points are
    # the two distal tips, which would put the "midline" in a molar.
    chord = curve[-1] - curve[0]
    nrm = np.array([-chord[1], chord[0]])
    nrm = nrm / (np.linalg.norm(nrm) + 1e-12)
    s_apex = float(s[int(np.argmax(np.abs((curve - curve[0]) @ nrm)))])
    n_seg = len(e) - 1
    names, k_ci = names_from_midline(n_seg, e, s_apex)

    rows = []
    for t in range(n_seg):
        sel = lab == t
        a, b = e[t], e[t + 1]
        mid = (a + b) / 2
        hw = (b - a) * 0.2
        pts = P[sel]

        md = incisal_axis(pts)
        if md is not None:
            axis_src = 'incisal-edge'
        else:
            j = int(np.argmin(abs(s - mid)))
            tg = curve[min(j + 5, len(curve) - 1)] - curve[max(j - 5, 0)]
            tg = tg - (tg @ UP) * UP
            md, axis_src = tg / np.linalg.norm(tg), 'tangent-fallback'
        width = float(np.ptp(pts @ md))

        strip = (sel & outward & (abs(S - mid) < hw)
                 & (P[:, 2] > 1.5) & (P[:, 2] < 16) & (off < 9))
        if strip.sum() < 30:
            rows.append((t, names[t], width, float('nan'), axis_src))
            continue
        kk = k_prox[strip]
        zz = P[strip, 2]
        zmar = np.median(zz[kk <= np.percentile(kk, 3)])
        ztip = np.percentile(P[sel & (abs(S - mid) < hw), 2], 1)
        rows.append((t, names[t], width, float(zmar - ztip), axis_src))
    return rows, names, k_ci


if __name__ == "__main__":
    rows, names, k_ci = process(sys.argv[1])
    print(f"{len(rows)} segments, centrals at index {k_ci} and {k_ci + 1}")
    print("tooth  name   width(mm)  crown_h(mm)   W/H    axis              flag")
    for t, nm, w, h, src in rows:
        wh = f"{w / h:5.2f}" if h == h and h else "  nan"
        hh = f"{h:6.2f}" if h == h else "   nan"
        flag = ""
        if not (PLAUSIBLE[0] <= w <= PLAUSIBLE[1]):
            flag = "WIDTH OUT OF RANGE"
        elif src != 'incisal-edge':
            flag = "no incisal edge"
        print(f"{t:5d}  {nm:4s}   {w:7.2f}   {hh}   {wh}   {src:16s}  {flag}")
