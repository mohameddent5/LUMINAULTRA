"""Synthetic smile renderer with exact ground truth, for testing eyes.py.

THIS IS A SYNTHETIC TEST BED, NOT CLINICAL DATA. Colours and shapes are arbitrary choices made to
create the confusions that matter (lip vs gum colour, gum hidden under lip, upper vs lower teeth).
Passing on it proves the maths works on this world; it does not prove it works on photographs.
"""
from __future__ import annotations
from dataclasses import dataclass, field
import numpy as np

W_IMG, H_IMG = 360, 220
# label ids
SKIN, LIP_U, GUM_U, TOOTH_U, DARK, TOOTH_L, GUM_L, LIP_L = range(8)


@dataclass
class Spec:
    seed: int = 0
    cx: float = 180.0
    yc: float = 105.0          # mouth centre line
    hw: float = 150.0          # mouth half opening
    HU: float = 38.0           # upper opening half-height at the midline
    HL: float = 42.0           # lower opening half-height at the midline
    gum_show: float = 8.0      # px of gum between upper lip edge and FGM at the central zenith (negative = hidden)
    crown_h: float = 36.0      # px, FGM zenith to incisal edge (central)
    widths: tuple = (31, 24, 27, 24, 23)   # px, central..5th tooth each side (before perspective)
    gap: float = 4.0           # px dark gap between upper and lower incisal edges (<=0: overbite, no gap)
    lower_visible: bool = True
    lower_h: float = 18.0      # visible lower crown height px
    lower_shift: float = 0.0   # lower midline offset px
    lip_gum_contrast: float = 1.0   # 0 -> lip colour == gum colour, 1 -> clearly darker lip
    noise: float = 2.5
    scallop: float = 4.0


@dataclass
class Truth:
    labels: np.ndarray
    fgm_y: np.ndarray          # true FGM line y per column (nan outside teeth)
    fgm_visible: np.ndarray    # bool per column: gum actually visible above it
    inc_y: np.ndarray          # true upper incisal edge per column
    up_bounds: list            # x of interproximal boundaries (upper), sorted, incl. outer ends
    low_bounds: list
    lipU: np.ndarray
    lipL: np.ndarray
    cx: float


def _bounds(cx, widths, shrink=0.94):
    xs_r, xs_l = [cx], [cx]
    for i, w in enumerate(widths):
        w = w * shrink ** i
        xs_r.append(xs_r[-1] + w); xs_l.append(xs_l[-1] - w)
    return sorted(xs_l[1:][::-1] + [cx] + xs_r[1:])


def render(s: Spec):
    rng = np.random.default_rng(s.seed)
    X = np.arange(W_IMG, dtype=float); Y = np.arange(H_IMG, dtype=float)[:, None]
    u = (X - s.cx) / s.hw
    inside = np.clip(1 - u ** 2, 0, None)
    lipU = s.yc - s.HU * inside ** 0.6
    lipL = s.yc + s.HL * inside ** 0.6
    ub = _bounds(s.cx, s.widths)
    lb = [b + s.lower_shift for b in _bounds(s.cx, [w * 0.78 for w in s.widths])]
    t_lo, t_hi = ub[0], ub[-1]
    in_teeth = (X >= t_lo) & (X <= t_hi)
    # tooth index per column -> zenith pattern
    idx = np.clip(np.searchsorted(ub, X) - 1, 0, len(ub) - 2)
    ctr = (np.array(ub)[idx] + np.array(ub)[idx + 1]) / 2
    wid = np.array(ub)[idx + 1] - np.array(ub)[idx]
    rel = np.clip((X - ctr) / (wid / 2), -1, 1)
    # the FGM line is lowest at each tooth's zenith, higher (smaller y) at papillae
    base_fgm = lipU[len(lipU) // 2] if False else (s.yc - s.HU) + s.gum_show
    # follow the lip curvature loosely so the gum band does not vanish at the sides
    fgm = base_fgm + 0.35 * (lipU - (s.yc - s.HU)) - s.scallop * rel ** 2 + 0.0
    inc = fgm + s.crown_h + 0.6 * (lipU - (s.yc - s.HU)) * 0.0 + 0.0
    incL = inc + s.gap
    fgmL = incL + s.lower_h
    fgm_vis = fgm > lipU + 0.5

    lab = np.full((H_IMG, W_IMG), SKIN, np.int8)
    yy = np.broadcast_to(Y, lab.shape)
    L_thick = 16
    lab[(yy >= lipU - L_thick) & (yy < lipU)] = LIP_U
    lab[(yy >= lipL) & (yy < lipL + L_thick)] = LIP_L
    open_ = (yy >= lipU) & (yy < lipL)
    lab[open_] = DARK
    gum_u = open_ & in_teeth & (yy < fgm)
    tooth_u = open_ & in_teeth & (yy >= fgm) & (yy < inc)
    lab[gum_u] = GUM_U; lab[tooth_u] = TOOTH_U
    if s.lower_visible:
        start = np.maximum(incL, inc)
        in_low = (X >= lb[0]) & (X <= lb[-1])
        tl = open_ & in_low & (yy >= start) & (yy < np.minimum(fgmL, lipL))
        lab[tl] = TOOTH_L
        gl = open_ & in_low & (yy >= fgmL) & (yy < lipL)
        lab[gl] = GUM_L
    else:
        # lower lip rises to meet / cover: no lower teeth, dark below the upper edge
        pass

    # ---------- colour ----------
    tooth = np.array([238, 230, 216.]); gum = np.array([216, 118, 128.])
    lipc = gum * (1 - s.lip_gum_contrast) + np.array([172, 78, 88.]) * s.lip_gum_contrast
    dark = np.array([48, 24, 30.]); skin = np.array([226, 172, 150.])
    pal = {SKIN: skin, LIP_U: lipc, LIP_L: lipc * 0.97, GUM_U: gum, GUM_L: gum * 0.98, TOOTH_U: tooth, TOOTH_L: tooth * 0.96, DARK: dark}
    img = np.zeros((H_IMG, W_IMG, 3))
    for k, c in pal.items():
        img[lab == k] = c
    # tooth shading: darker toward the distal ends and toward the cervical third; dark interproximal lines
    shade = 1 - 0.10 * np.abs(u)[None, :] - 0.06 * np.clip(1 - (yy - fgm) / s.crown_h, 0, 1)
    for k in (TOOTH_U, TOOTH_L):
        m = lab == k
        img[m] *= shade[m][:, None]
    for bounds, labs in ((ub, (TOOTH_U,)), (lb, (TOOTH_L,))):
        for b in bounds[1:-1]:
            line = np.exp(-0.5 * ((X - b) / 0.9) ** 2)
            m = np.isin(lab, labs)
            img[m] *= (1 - 0.30 * line[None, :].repeat(H_IMG, 0)[m])[:, None]
    # contact line between upper and lower teeth when there is no gap
    if s.lower_visible and s.gap <= 1.0:
        m = np.abs(yy - np.maximum(incL, inc)) < 0.9
        m &= (lab == TOOTH_U) | (lab == TOOTH_L)
        img[m] *= 0.72
    # illumination gradient + blur + noise
    img *= (1 + 0.06 * (u[None, :] * 0 + (yy - s.yc) / 120.0))[..., None]
    from scipy.ndimage import gaussian_filter
    img = np.stack([gaussian_filter(img[..., c], 0.9) for c in range(3)], -1)
    img += rng.normal(0, s.noise, img.shape)
    img = np.clip(img, 0, 255).astype(np.uint8)

    truth = Truth(lab, np.where(in_teeth, fgm, np.nan), fgm_vis & in_teeth, np.where(in_teeth, inc, np.nan),
                  ub, lb, lipU, lipL, s.cx)
    return img, truth


def landmark_polygon(truth: Truth, n_per_side: int = 10, sigma: float = 0.0, bias: float = 0.0, seed: int = 1):
    """Coarse inner-lip polygon like a landmarker would give: few vertices, noisy, optionally biased (dy>0 = down)."""
    rng = np.random.default_rng(seed)
    open_cols = np.where(truth.lipL - truth.lipU > 2)[0]
    x0, x1 = open_cols[0], open_cols[-1]
    xs = np.linspace(x0, x1, n_per_side)
    top = np.stack([xs, np.interp(xs, np.arange(len(truth.lipU)), truth.lipU)], 1)
    bot = np.stack([xs, np.interp(xs, np.arange(len(truth.lipL)), truth.lipL)], 1)[::-1]
    top[1:-1, 1] += rng.normal(0, sigma, n_per_side - 2) + bias
    bot[1:-1, 1] += rng.normal(0, sigma, n_per_side - 2) + bias
    return np.vstack([top, bot])
