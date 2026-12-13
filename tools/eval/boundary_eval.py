"""Boundary metrics + paired comparison (protocol borrowed from dental-mesh-workbench's README table):
ASSD, HD95, boundary F1 at a tolerance, IoU; per-photo paired difference with t, better/worse counts.
Lower is better for assd/hd95; higher for f1/iou. Report held-out numbers only, once per final method."""
import numpy as np
from scipy import ndimage as ndi


def boundary(m):
    m = m.astype(bool)
    return m & ~ndi.binary_erosion(m, border_value=0)


def _dists(a, b):
    ba, bb = boundary(a), boundary(b)
    if not ba.any() or not bb.any():
        return None, None
    da = ndi.distance_transform_edt(~bb)[ba]   # pred boundary -> gt boundary
    db = ndi.distance_transform_edt(~ba)[bb]   # gt boundary -> pred boundary
    return da, db


def metrics(pred, gt, tol=2.0, px_per_mm=1.0):
    da, db = _dists(pred, gt)
    iou = (pred & gt).sum() / max(1, (pred | gt).sum())
    if da is None:
        return dict(assd=np.inf, hd95=np.inf, f1=0.0, iou=float(iou))
    both = np.concatenate([da, db]) / px_per_mm
    prec, rec = (da <= tol).mean(), (db <= tol).mean()
    return dict(assd=float(both.mean()), hd95=float(np.percentile(both, 95)),
                f1=float(0 if prec + rec == 0 else 2 * prec * rec / (prec + rec)), iou=float(iou))


def paired(a, b, lower_better=True):
    """a=baseline values, b=new values per photo. Returns mean change, t, n_better, n_worse."""
    d = np.asarray(b, float) - np.asarray(a, float)
    d = d[np.isfinite(d)]
    n = len(d)
    t = d.mean() / (d.std(ddof=1) / np.sqrt(n) + 1e-12) if n > 1 else float("nan")
    better = int((d < 0).sum() if lower_better else (d > 0).sum())
    worse = int((d > 0).sum() if lower_better else (d < 0).sum())
    return dict(mean_change=float(d.mean()), t=float(t), better=better, worse=worse, n=n)
