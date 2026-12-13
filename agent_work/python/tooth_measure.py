"""Per-tooth crown measurement from a segmented arch mesh. Units are mm.

WIDTH is the mesio-distal crown width, and the axis it is measured along is the
tooth's OWN mesio-distal axis, taken from the direction of its incisal edge.
That is the whole point of this file. The arch tangent is not that axis: a
canine sits at roughly 45 degrees to it, and a bounding box measured along the
tangent reads that tooth about 18 percent wide - measured in the self-test
below. The incisal edge belongs to the tooth, so it follows the tooth wherever
it is rotated to.

HEIGHT is the extent along the declared up axis. Up is an assumption, not a
measurement, so it is reported: `tilt_deg` is the angle between up and the
segment's own long axis, and `height_reliable` is false when that tilt is large
enough to inflate the height.

Centroids are area-weighted when faces are supplied, because a scan is not
uniformly tessellated and a vertex mean follows the sampling rather than the
tooth. Teeth are ordered along the arch by angle around the arch centroid.

A tooth with no incisal ridge - a molar, or an anterior whose edge the scan
did not resolve - falls back to the arch tangent and says so in
`width_axis_source`. It is not silently measured as if the axis were known.

    python tooth_measure.py                      # self-test
    python tooth_measure.py arch.stl labels.npy  # real scan
"""
import sys
import numpy as np


def _basis(up):
    a = np.array([1.0, 0.0, 0.0])
    if abs(float(a @ up)) > 0.9:
        a = np.array([0.0, 1.0, 0.0])
    e1 = a - (a @ up) * up
    e1 = e1 / np.linalg.norm(e1)
    return e1, np.cross(up, e1)


def _centroid(vertices, mask, faces=None):
    if faces is None:
        return vertices[mask].mean(0)
    fidx = np.flatnonzero(np.all(mask[faces], axis=1))
    if len(fidx) == 0:
        return vertices[mask].mean(0)
    tri = vertices[faces[fidx]]
    area = 0.5 * np.linalg.norm(
        np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    if area.sum() <= 0:
        return vertices[mask].mean(0)
    return (tri.mean(1) * area[:, None]).sum(0) / area.sum()


def _arch_order(centres, ids, up, e1, e2):
    P = np.array([centres[i] for i in ids])
    Q = P - P.mean(0)
    ang = np.arctan2(Q @ e2, Q @ e1)
    return [ids[k] for k in np.argsort(ang)]


def _incisal_axis(pts, up, frac=0.15, min_elongation=1.5, min_points=50):
    """Direction of the incisal edge: the occlusal-most band of the segment,
    projected into the plane perpendicular to up, its principal direction.
    None when the band is too small or too round to define a line."""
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
    return d / n, elongation


def measure(vertices, labels, up=np.array([0.0, 0.0, -1.0]), faces=None,
            tilt_flag_deg=15.0):
    vertices = np.asarray(vertices, float)
    labels = np.asarray(labels)
    up = np.asarray(up, float)
    up = up / np.linalg.norm(up)
    e1, e2 = _basis(up)

    ids = [int(i) for i in np.unique(labels) if i >= 0]
    if not ids:
        return []

    mask = {i: labels == i for i in ids}
    cent = {i: _centroid(vertices, mask[i], faces) for i in ids}
    order = _arch_order(cent, ids, up, e1, e2)
    ext = lambda pts, v: float(np.ptp(pts @ v))

    out = []
    for k, i in enumerate(order):
        pts = vertices[mask[i]]

        edge = _incisal_axis(pts, up)
        if edge is not None:
            md, src, elong = edge[0], "incisal-edge", edge[1]
        else:
            if k < len(order) - 1:
                t = cent[order[k + 1]] - cent[i]
            else:
                t = cent[i] - cent[order[k - 1]]
            t = t - (t @ up) * up
            md = t / np.linalg.norm(t)
            src, elong = "tangent-fallback", float("nan")

        bl = np.cross(up, md)
        height = ext(pts, up)
        width = ext(pts, md)

        q = pts - pts.mean(0)
        _, _, vt = np.linalg.svd(q, full_matrices=False)
        tilt = float(np.degrees(np.arccos(min(1.0, abs(float(vt[0] @ up))))))

        out.append(dict(
            tooth=i, order=k,
            width=width, height=height, depth=ext(pts, bl),
            ratio=width / height if height else float("nan"),
            centre=cent[i],
            width_axis_source=src,
            edge_elongation=elong,
            tilt_deg=tilt,
            height_reliable=bool(tilt <= tilt_flag_deg),
        ))
    return out


# ---------------------------------------------------------------- self-test

_SIZES = [(8.5, 8.0, 8.5), (6.5, 6.5, 7.5), (7.5, 8.5, 8.0), (7.0, 10.5, 7.0),
          (6.5, 9.5, 6.5), (8.0, 10.5, 8.5), (8.5, 8.0, 8.5)]


def _arch(rot_offset=None, gap=0.4, ridge=None, seed=0, n=6000):
    """Teeth as convex crowns on a parabola, each turned by the arch angle plus
    its own offset, with the bucco-lingual section tapering to an incisal ridge
    along the tooth's own mesio-distal axis. Sampling is biased toward one
    proximal face to imitate a scanner; the SURFACE is never distorted, because
    a distorted surface would change the truth and make the test lie."""
    rng = np.random.default_rng(seed)
    sizes = _SIZES[::-1] + _SIZES
    off = rot_offset or [0.0] * len(sizes)
    ridge = ridge if ridge is not None else [True] * len(sizes)
    ws = np.array([z[0] for z in sizes])
    xs = np.cumsum(ws + gap) - ws / 2
    xs -= xs.mean()

    V, L, truth = [], [], []
    for i, (x, (w, h, d)) in enumerate(zip(xs, sizes)):
        ang = np.arctan(0.036 * x) + np.radians(off[i])
        g = rng.normal(size=(n, 3))
        g[:, 0] += 0.9
        g /= np.linalg.norm(g, axis=1)[:, None]
        u = np.sign(g) * np.abs(g) ** 0.5
        p = u * [w / 2, d / 2, h / 2]
        if ridge[i]:
            t = np.clip(p[:, 2] / (h / 2), -1.0, 1.0)
            p[:, 1] *= np.clip(1.0 - 0.88 * np.maximum(-t, 0.0) ** 1.5, 0.0, 1.0)
        R = np.array([[np.cos(ang), -np.sin(ang), 0],
                      [np.sin(ang), np.cos(ang), 0], [0, 0, 1]])
        V.append(p @ R.T + [x, 0.018 * x ** 2, 0])
        L.append(np.full(n, i))
        truth.append((w, h))
    return np.vstack(V), np.concatenate(L), truth


def _naive(V, L, up=np.array([0.0, 0.0, -1.0])):
    """The original method: axis from neighbour centroids, ptp extent."""
    ids = [int(i) for i in np.unique(L) if i >= 0]
    cent = {i: V[L == i].mean(0) for i in ids}
    order = sorted(ids, key=lambda i: cent[i][0])
    out = []
    for k, i in enumerate(order):
        t = cent[order[min(k + 1, len(order) - 1)]] - cent[order[max(k - 1, 0)]]
        t = t - (t @ up) * up
        t = t / np.linalg.norm(t)
        out.append(float(np.ptp(V[L == i] @ t)))
    return out


def _line(tag, errs):
    e = np.abs(np.array(errs))
    print(f"  {tag:22s} mean {e.mean():5.2f}%   max {e.max():6.2f}%")


if __name__ == "__main__":
    if len(sys.argv) == 3:
        import trimesh
        V = np.asarray(trimesh.load(sys.argv[1]).vertices)
        for r in measure(V, np.load(sys.argv[2])):
            print(f"tooth {r['tooth']:2d}  W {r['width']:5.2f}  H {r['height']:5.2f}  "
                  f"W/H {r['ratio']:.2f}  depth {r['depth']:5.2f}  tilt {r['tilt_deg']:4.1f}"
                  f"  ({r['width_axis_source']})")
        sys.exit(0)

    cases = [
        ("every tooth on the arch tangent", dict()),
        ("one canine turned 40 deg off it", dict(rot_offset=[0, 0, 0, 40, 0, 0, 0] * 2)),
        ("one crown with no incisal ridge", dict(ridge=[True] * 13 + [False])),
    ]
    for title, kw in cases:
        V, L, truth = _arch(**kw)
        order = sorted([int(i) for i in np.unique(L)])
        old = _naive(V, L)
        new = measure(V, L)
        print(f"\n{title}")
        _line("old (tangent + ptp)", [100 * (o - truth[i][0]) / truth[i][0]
                                      for i, o in zip(order, old)])
        _line("new (incisal-edge axis)", [100 * (r["width"] - truth[r["tooth"]][0]) / truth[r["tooth"]][0]
                                          for r in new])
        for r in new:
            if r["width_axis_source"] != "incisal-edge":
                print(f"  tooth {r['tooth']:2d} flagged: {r['width_axis_source']}"
                      f"  (edge elongation {r['edge_elongation']:.2f})")
