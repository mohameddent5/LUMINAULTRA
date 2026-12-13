"""DSD_MOUTH: the way in. Find the mouth FIRST, then run dsd_contours inside it.

Why it was needed: on full frames the tooth-evidence map (bright, unsaturated) also fires on forehead, cheek and
specular skin, and the largest bright blob is face. Cropping by hand hid that. This module makes the mouth the
gate: nothing is analysed or drawn outside the inner-lip aperture.

Cues (all colour, no landmark model needed; an app-supplied mouth polygon overrides them):
  * lips and gum have high a* (pink/red); skin, beard, teeth, cavity do not;
  * the lips form a closed ring around the mouth opening (the "aperture"); the aperture is the HOLE of the
    closed lip mask, found by morphological closing at increasing radius until a hole appears;
  * the right hole is the one that contains tooth-like pixels (bright AND unsaturated), not just the biggest;
  * dentition roll (head tilt) = principal axis of the tooth evidence inside the aperture; the crop is rotated
    so the tooth row is horizontal, analysed, and the outlines are mapped back to photo coordinates.

Safety rules (the failure modes you saw):
  * no aperture / no tooth-like content / outline outside the aperture  ->  INSUFFICIENT_VISUAL_EVIDENCE,
    never an outline "somewhere";
  * oblique views (strong left/right width asymmetry) are flagged: arch unfolding and DSD proportions assume a
    frontal view.

STATUS: EXPERIMENTAL (EXP). Own construction; validated only on the frames in the self-test and the demo
(please run it on all 16). ASM = assumed threshold to calibrate. Decision support only.
"""
from __future__ import annotations
import math
import numpy as np
from scipy import ndimage as ndi
from scipy.ndimage import gaussian_filter

try:
    from .dsd_contours import rgb_to_lab, otsu, analyze_frontal, industry_gate
except ImportError:
    from dsd_contours import rgb_to_lab, otsu, analyze_frontal, industry_gate


def _disk(r: int) -> np.ndarray:
    r = max(1, int(r)); return np.hypot(*np.mgrid[-r:r + 1, -r:r + 1]) <= r


# ------------------------------------------------------------------------------------------------ lips / aperture

def redness(lab: np.ndarray) -> np.ndarray:
    """q = a* - 0.6 b*: lips/gum high, skin ~ 0-3, teeth negative. Unlike a* alone it survives shaded lips,
    because shade lowers chroma but keeps the lips redder than skin (ASM weight 0.6)."""
    return gaussian_filter(lab[..., 1], 1.5) - 0.6 * gaussian_filter(lab[..., 2], 1.5)


def lip_mask(lab: np.ndarray) -> tuple:
    L, a = lab[..., 0], lab[..., 1]; q = redness(lab)
    lit = L > 22
    T = float(np.clip(otsu(q[lit & (a > 2)]), 8.0, 16.0))              # skin | lips, clamped (ASM)
    m = (q > T) & lit                                                  # dark cavity (< 22) stays out
    lab_, n = ndi.label(m)
    if n:
        sizes = ndi.sum(m, lab_, range(1, n + 1)); m = np.isin(lab_, 1 + np.where(sizes > 0.0005 * m.size)[0])
    return m, T


def _solidity(h: np.ndarray) -> float:
    from scipy.spatial import ConvexHull
    ys, xs = np.where(h)
    if len(xs) < 20:
        return 0.0
    P = np.c_[xs[::3], ys[::3]].astype(float)
    return float(h.sum() / ConvexHull(P).volume) if len(P) > 3 else 0.0


def _hull_aperture(lm: np.ndarray, size: int):
    """Open lip ring: aperture = convex hull of the lip pixels minus the lips, thin slivers removed."""
    from scipy.spatial import ConvexHull
    from skimage.draw import polygon
    lab_, n = ndi.label(lm)
    if n == 0:
        return None
    big = lab_ == (1 + int(np.argmax(ndi.sum(lm, lab_, range(1, n + 1)))))
    ys, xs = np.where(big)
    if len(xs) < 500:
        return None
    P = np.c_[xs[::5], ys[::5]].astype(float); hv = P[ConvexHull(P).vertices]
    hull = np.zeros(lm.shape, bool); rr, cc = polygon(hv[:, 1], hv[:, 0], lm.shape); hull[rr, cc] = True
    ap = hull & ~ndi.binary_closing(lm, _disk(0.004 * size))
    ap = ndi.binary_opening(ap, _disk(0.012 * size))
    lab2, n2 = ndi.label(ap)
    if n2 == 0:
        return None
    return lab2 == (1 + int(np.argmax(ndi.sum(ap, lab2, range(1, n2 + 1)))))


def _runs(col: np.ndarray, min_len: int):
    d = np.diff(np.r_[0, col.astype(np.int8), 0]); st, en = np.where(d == 1)[0], np.where(d == -1)[0]
    return [(a, b) for a, b in zip(st, en) if b - a >= min_len]


def _gap_aperture(lm: np.ndarray, toothlike: np.ndarray):
    """Column-wise lip gap: in each column the mouth opening is the gap between an upper and a lower lip run. Works when
    the lip ring never closes (dark corners, pale lips). The gap chosen per column is the one holding tooth-like pixels."""
    H, W = lm.shape; ys, xs = np.where(toothlike[int(.15 * H):int(.85 * H)]); 
    if len(ys) < 200:
        return None
    yc = float(np.median(ys) + int(.15 * H)); top = np.full(W, -1); bot = np.full(W, -1); mn = max(3, int(0.01 * H))
    for x in range(W):
        r = _runs(lm[:, x], mn); up = [b for a, b in r if b <= yc + 0.05 * H]; lo = [a for a, b in r if a >= yc - 0.05 * H]
        if up and lo:
            u, l = max(up), min(lo)
            if l - u >= 6 and u < yc < l:
                top[x], bot[x] = u, l
    ok = top >= 0
    if ok.sum() < 0.1 * W:
        return None
    xi = np.where(ok)[0]; ap = np.zeros((H, W), bool)
    t = ndi.median_filter(top[xi].astype(float), 15); b = ndi.median_filter(bot[xi].astype(float), 15)
    for x, y0, y1 in zip(xi, t, b):
        ap[int(y0) + 1:int(y1), x] = True
    ap = ndi.binary_opening(ap, _disk(0.006 * max(H, W)))
    lab2, n2 = ndi.label(ap)
    return None if n2 == 0 else lab2 == (1 + int(np.argmax(ndi.sum(ap, lab2, range(1, n2 + 1)))))


def grow_aperture(ap: np.ndarray, lab: np.ndarray, lm: np.ndarray, reach_frac: float = 0.14) -> np.ndarray:
    """The column-gap aperture stops where the lips stop. Grow it sideways, but only into tooth-like or cavity-dark
    pixels that are not lip, so outer teeth in the dark corridors join the aperture and skin does not."""
    H, W = ap.shape; L = lab[..., 0]; q = redness(lab)
    toothlike = (L > 40) & (q < 4.0); band = ndi.binary_dilation(ap, np.ones((int(0.05 * H) * 2 + 1, 1)))
    cav = L < np.percentile(L[ap], 12) + 6
    allowed = (toothlike | cav) & ~lm
    limit = ndi.binary_dilation(band, np.ones((1, int(reach_frac * W) * 2 + 1)))
    grown = ndi.binary_propagation(ap, mask=(allowed & limit) | ap)
    return ndi.binary_closing(grown, _disk(0.006 * max(H, W))) | ap


def find_aperture(lab: np.ndarray, min_area_frac: float = 0.004) -> dict:
    """Candidates = holes of the closed lip mask at several closing radii. Valid = contains tooth-like pixels,
    wide (aspect >= 1.2) and compact enough (solidity >= 0.6; a smile aperture is a curved crescent, so not higher).
    The LARGEST valid hole wins: a small tooth-rich hole (two central teeth ringed by a stray line) must not
    beat the real aperture."""
    H, W = lab.shape[:2]; lm, T = lip_mask(lab)
    toothlike = (lab[..., 0] > 40) & (redness(lab) < T - 8)             # bright and not red
    cands, tried = [], []
    for rf in (0.004, 0.008, 0.014, 0.022, 0.032):
        closed = ndi.binary_closing(lm, _disk(rf * max(H, W)))
        holes = ndi.binary_fill_holes(closed) & ~closed
        lab_, n = ndi.label(holes)
        for i in range(1, n + 1):
            h = lab_ == i; area = int(h.sum())
            if area < min_area_frac * H * W:
                continue
            content = float((toothlike & h).sum() / area)
            ys, xs = np.where(h); aspect = (xs.max() - xs.min() + 1) / (ys.max() - ys.min() + 1)
            sol = _solidity(h); tried.append((rf, area, round(content, 3), round(aspect, 2), round(sol, 2)))
            if content >= 0.03 and aspect >= 1.2 and sol >= 0.6:
                cands.append((area, h, rf, content, aspect, sol))
    if True:                                         # column-wise lip gap: always a candidate (ring may be open or pale)
        h = _gap_aperture(lm, toothlike)
        if h is not None:
            lab_full = lab; h = grow_aperture(h, lab_full, lm)
            area = int(h.sum()); content = float((toothlike & h).sum() / max(area, 1))
            ys, xs = np.where(h); aspect = (xs.max() - xs.min() + 1) / (ys.max() - ys.min() + 1); sol = _solidity(h)
            tried.append(("gap", area, round(content, 3), round(aspect, 2), round(sol, 2)))
            if area >= min_area_frac * H * W and content >= 0.03 and aspect >= 1.2 and sol >= 0.5:
                cands.append((area, h, -1.0, content, aspect, sol))
    if not cands:                                    # last resort: convex hull
        h = _hull_aperture(lm, max(H, W))
        if h is not None:
            area = int(h.sum()); content = float((toothlike & h).sum() / max(area, 1))
            ys, xs = np.where(h); aspect = (xs.max() - xs.min() + 1) / (ys.max() - ys.min() + 1)
            sol = _solidity(h); tried.append(("hull", area, round(content, 3), round(aspect, 2), round(sol, 2)))
            if area >= min_area_frac * H * W and content >= 0.03 and aspect >= 1.2 and sol >= 0.5:
                cands.append((area, h, 0.0, content, aspect, sol))
    if not cands:
        return {"status": "INSUFFICIENT_VISUAL_EVIDENCE", "reason": "no lip-bounded aperture with tooth-like pixels",
                "lip_threshold": T, "tried": tried}
    area, h, rf, content, aspect, sol = max(cands, key=lambda c: c[0])
    h = ndi.binary_erosion(h, _disk(0.004 * max(H, W)))                 # drop the lip border itself
    ys, xs = np.where(h)
    return {"status": "ok", "mask": h, "bbox": (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1),
            "tooth_content": content, "closing_frac": rf, "lip_threshold": T, "aspect": float(aspect),
            "solidity": sol}


def aperture_asymmetry(aperture: np.ndarray, theta_deg: float) -> float:
    """log(thickness at 20% / thickness at 80%) along the tooth row. ~0 for a frontal smile; a lens that tapers
    to one side means the camera is off to that side (oblique view)."""
    r = rotate_crop(aperture.astype(float), theta_deg, order=0)[0] > 0.5
    cols = np.where(r.sum(0) > 0)[0]; x0, x1 = cols.min(), cols.max(); t = []
    for f in (0.2, 0.8):
        x = int(x0 + f * (x1 - x0)); t.append(max(r[:, max(0, x - 3):x + 4].sum(0).mean(), 1.0))
    return float(math.log(t[0] / t[1]))


def polygon_mask(poly, shape) -> np.ndarray:
    from skimage.draw import polygon
    m = np.zeros(shape, bool); p = np.asarray(poly, float); rr, cc = polygon(p[:, 1], p[:, 0], shape); m[rr, cc] = True
    return m


# ------------------------------------------------------------------------------------------------ roll

def dentition_roll_deg(lab: np.ndarray, aperture: np.ndarray) -> float:
    """Angle (deg, image coords, y down) of the tooth row inside the aperture: PCA of the tooth-evidence pixels."""
    sc = lab[..., 0] - 1.3 * lab[..., 1]; vals = sc[aperture]
    m = aperture & (sc > otsu(vals)); m = ndi.binary_opening(m, np.ones((3, 3)))
    ys, xs = np.where(m)
    if len(xs) < 200:
        ys, xs = np.where(aperture)
    P = np.c_[xs, ys].astype(float); P -= P.mean(0)
    w, V = np.linalg.eigh(np.cov(P.T)); d = V[:, -1]
    if d[0] < 0:
        d = -d
    return math.degrees(math.atan2(d[1], d[0]))


def _rot(theta_deg: float) -> np.ndarray:
    t = math.radians(theta_deg); return np.array([[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]])


def rotate_crop(img: np.ndarray, theta_deg: float, order: int = 1):
    """Rotate so a row with direction angle theta becomes horizontal. Returns (rotated, to_original) where
    to_original maps (x, y) in the rotated crop back to the crop's original (x, y)."""
    H, W = img.shape[:2]; c = np.array([W / 2.0, H / 2.0]); A = _rot(theta_deg)       # q = A^-1 (p - c) + c
    P = np.array([[0, 1], [1, 0]]); Ayx = P @ A @ P; cyx = c[::-1]
    off = cyx - Ayx @ cyx
    out = np.stack([ndi.affine_transform(img[..., k].astype(float), Ayx, offset=off, order=order, mode="nearest")
                    for k in range(img.shape[2])], -1) if img.ndim == 3 else \
        ndi.affine_transform(img.astype(float), Ayx, offset=off, order=order, mode="nearest")
    return out, (lambda q: (np.asarray(q, float) - c) @ A.T + c)


# ------------------------------------------------------------------------------------------------ top-level

def analyze_photo(rgb: np.ndarray, mouth_polygon=None, mid_frac_sd: float = 0.10, oblique_log_ratio: float = 0.45,
                  aperture_asym_max: float = 0.30, pad_frac: float = 0.12) -> dict:
    """Full frame in, outlines in FULL-FRAME coordinates out (or INSUFFICIENT_VISUAL_EVIDENCE)."""
    H, W = rgb.shape[:2]; lab = rgb_to_lab(rgb)
    if mouth_polygon is not None:
        ap = polygon_mask(mouth_polygon, (H, W)); ys, xs = np.where(ap)
        info = {"status": "ok", "mask": ap, "bbox": (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1), "source": "app polygon"}
    else:
        info = find_aperture(lab); info["source"] = "colour aperture"
    if info["status"] != "ok":
        return {"status": info["status"], "reason": info["reason"], "diag": info}
    x0, y0, x1, y1 = info["bbox"]; px, py = int(pad_frac * (x1 - x0)), int(pad_frac * (y1 - y0))
    cx0, cy0, cx1, cy1 = max(0, x0 - px), max(0, y0 - py), min(W, x1 + px), min(H, y1 + py)
    crop = rgb[cy0:cy1, cx0:cx1]; apc = info["mask"][cy0:cy1, cx0:cx1]
    theta = dentition_roll_deg(rgb_to_lab(crop), apc)
    if abs(theta) < 2.0:
        theta = 0.0
    rot, to_crop = rotate_crop(crop, theta); apr = rotate_crop(apc.astype(float), theta, order=0)[0] > 0.5
    ext = np.where(apr.sum(0) > 0)[0]
    res = analyze_frontal(rot, apr, mid=((ext.min() + ext.max()) / 2, mid_frac_sd * (ext.max() - ext.min())))
    teeth = []
    for t in res["teeth"]:
        o = t["outline"]
        if o is None:
            teeth.append({**t, "outline_photo": None}); continue
        back = to_crop(o) + np.array([cx0, cy0])
        c = back.mean(0)
        inside = info["mask"][int(np.clip(c[1], 0, H - 1)), int(np.clip(c[0], 0, W - 1))]
        teeth.append({**t, "outline_photo": back if inside else None,
                      "status": t["status"] if inside else "rejected_outside_mouth"})
    # oblique-view flag: DSD proportions and arch unfolding assume a frontal view
    w = np.array([t["x_right"] - t["x_left"] for t in res["teeth"]]); h = len(w) // 2
    lr = float(abs(math.log(w[:h].mean() / w[h:].mean())))
    asym = aperture_asymmetry(apc, theta)
    oblique = lr > oblique_log_ratio or abs(asym) > aperture_asym_max
    gate = industry_gate(res)
    if oblique:
        gate = {"pass": False, "reasons": gate["reasons"] + ["oblique view: tooth numbers, arch unfolding and DSD "
                "proportions are not valid (need a frontal photo)"]}
    return {"status": "ok", "aperture": info, "roll_deg": theta, "contours": res, "teeth": teeth,
            "oblique_log_ratio": lr, "aperture_asymmetry": asym, "oblique": oblique,
            "crop_box": (cx0, cy0, cx1, cy1), "gate": gate}


def _hue_deg(rgb: np.ndarray) -> np.ndarray:
    mx, mn = rgb.max(-1), rgb.min(-1); d = np.maximum(mx - mn, 1e-6); r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h


def ink_mask(rgb: np.ndarray, grow: int = 3) -> np.ndarray:
    """Hand-drawn strokes / overlays: hues that mouths do not have (green..magenta), very vivid strokes, pure white
    lines. Mouth hues are red-orange-yellow (<75 or >335 deg). Grown by `grow` px to eat the anti-aliased halo that
    otherwise looks like a ring to the lip detector."""
    mx, mn = rgb.max(-1), rgb.min(-1); s = (mx - mn) / np.maximum(mx, 1); v = mx / 255.0; h = _hue_deg(rgb)
    m = ((s > 0.22) & (v > 0.30) & (h > 75) & (h < 335)) | ((s > 0.62) & (v > 0.68)) | ((v > 0.96) & (s < 0.10))
    m = ndi.binary_opening(m, np.ones((1, 1))) if False else m
    return ndi.binary_dilation(m, _disk(grow))


def strip_marks(rgb: np.ndarray, grow: int = 3) -> np.ndarray:
    """Remove ink and fill by diffusion (cv2.inpaint when available, else nearest clean pixel)."""
    m = ink_mask(rgb, grow)
    try:
        import cv2
        return cv2.inpaint(np.clip(rgb, 0, 255).astype(np.uint8), m.astype(np.uint8) * 255, 5, cv2.INPAINT_TELEA).astype(float)
    except Exception:
        idx = ndi.distance_transform_edt(m, return_distances=False, return_indices=True)
        return rgb[idx[0], idx[1]]


# ------------------------------------------------------------------------------------------------ self-test

def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(4)
    try:
        from .dsd_contours import _synthetic_smile
    except ImportError:
        from dsd_contours import _synthetic_smile
    mouth, truth = _synthetic_smile(rng, jitter=0.04)                         # 240 x 720 teeth patch
    H, W = 900, 1200; img = np.zeros((H, W, 3)); img[:] = (190, 140, 120)     # skin
    img[:260] = (225, 215, 205)                                               # bright forehead: the old failure
    oy, ox = 380, 240
    ring = np.zeros((H, W), bool)
    yy, xx = np.mgrid[0:H, 0:W]; cx, cy = ox + 360, oy + 120
    outer = ((xx - cx) / 420) ** 2 + ((yy - cy) / 150) ** 2 < 1; inner = ((xx - cx) / 385) ** 2 + ((yy - cy) / 118) ** 2 < 1
    img[outer] = (200, 90, 100)                                               # lips (high a*)
    img[oy:oy + 240, ox:ox + 720][inner[oy:oy + 240, ox:ox + 720]] = mouth[inner[oy:oy + 240, ox:ox + 720]]
    img = gaussian_filter(img, (1, 1, 0))
    ap = find_aperture(rgb_to_lab(img)); assert ap["status"] == "ok", ap
    ys, xs = np.where(ap["mask"]); assert ys.min() > 300 and ys.max() < 700, (ys.min(), ys.max())   # nothing on the forehead
    out = analyze_photo(img); assert out["status"] == "ok"
    obs = [t for t in out["teeth"] if t["outline_photo"] is not None]
    assert len(obs) >= 5, len(obs)
    assert all(ap["mask"][int(t["outline_photo"][:, 1].mean()), int(t["outline_photo"][:, 0].mean())] for t in obs)
    # tilt: rotate the whole frame 12 deg; roll must be recovered and outlines must still sit on teeth
    rotd, _ = rotate_crop(img, 12.0); out2 = analyze_photo(rotd)
    assert out2["status"] == "ok" and abs(out2["roll_deg"] + 12.0) < 4.0, out2.get("roll_deg")
    # no mouth -> refuse, do not draw
    blank = np.full((600, 800, 3), (200, 160, 140.0)); r = analyze_photo(blank)
    assert r["status"] == "INSUFFICIENT_VISUAL_EVIDENCE", r["status"]
    # rotation helper round trip
    q = np.array([[100.0, 80.0], [300.0, 200.0]]); _, back = rotate_crop(np.zeros((300, 500, 3)), 9.0)
    A = _rot(9.0); c = np.array([250.0, 150.0]); fwd = (q - c) @ np.linalg.inv(A).T + c
    assert np.allclose(back(fwd), q, atol=1e-6)
    if verbose:
        print(f"mouth self-test passed: aperture rows {ys.min()}-{ys.max()} (forehead rows <260 untouched); "
              f"outlines on teeth {len(obs)}/6; recovered roll {out2["roll_deg"]:.1f} deg (frame rotated by -12)")


if __name__ == "__main__":
    selftest()
