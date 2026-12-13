import trimesh, numpy as np, scipy.sparse as sp
from scipy.sparse.csgraph import connected_components

def load(path):
    m = trimesh.load(path, force="mesh"); m.merge_vertices(); return m

def orient_occlusal_down(m):
    """Return mesh whose z axis is occlusal; crowns at LOW z (upper arch seen from below).
    Occlusal axis = smallest-variance PCA axis; crowns side = side where the mesh is thinner/spikier."""
    V = m.vertices - m.vertices.mean(0)
    w, v = np.linalg.eigh(np.cov(V.T)); z = v[:, 0]
    R = np.vstack([v[:, 2], v[:, 1], z])        # rows: x(width), y(depth), z(occlusal)
    if np.linalg.det(R) < 0: R[1] *= -1
    P = V @ R.T
    # sign: the occlusal surface is the one with many vertices facing it
    n = m.vertex_normals @ R.T
    if (n[:, 2] > 0.5).sum() > (n[:, 2] < -0.5).sum():
        P[:, 2] *= -1; P[:, 1] *= -1
    P[:, 2] -= P[:, 2].min()
    return P, R

def curvature_proxy(m, P):
    N = m.vertex_normals; e = m.edges_unique; a, b = e[:, 0], e[:, 1]
    d = P[b] - P[a]; L2 = (d**2).sum(1) + 1e-12
    c = ((N[b] - N[a]) * d).sum(1) / L2         # >0 convex, <0 concave
    n = len(P); s = np.bincount(a, c, n) + np.bincount(b, c, n)
    k = np.bincount(a, minlength=n) + np.bincount(b, minlength=n)
    return s / np.maximum(k, 1)

def segment_teeth(m, P, crown_depth=None, conc_thr=-0.12, min_verts=1500):
    n = len(P); k = curvature_proxy(m, P)
    zt = np.percentile(P[:, 2], 100) if crown_depth is None else crown_depth
    crown = P[:, 2] < zt
    keep = crown & (k > conc_thr)
    e = m.edges_unique; ok = keep[e[:, 0]] & keep[e[:, 1]]
    A = sp.coo_matrix((np.ones(ok.sum()), (e[ok, 0], e[ok, 1])), shape=(n, n))
    nc, lab = connected_components(A, directed=False)
    lab = np.where(keep, lab, -1)
    sizes = np.bincount(lab[lab >= 0], minlength=nc)
    good = np.where(sizes >= min_verts)[0]
    out = np.full(n, -1); 
    for new, g in enumerate(good): out[lab == g] = new
    return out, k
