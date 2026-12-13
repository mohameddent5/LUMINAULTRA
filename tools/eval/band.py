"""Robust tooth-band estimate for train_borders.py.

Why the old estimate came out short (all in train_borders.profiles / tooth_mask):
  1. Reference width was rows.max(). One wide spurious row (lip or gum merged into the mask) raises the
     0.35*max threshold above the real tooth rows, so the band shrinks.
  2. Only the largest connected component was kept. If a dark gap or cavity splits the mask, half the teeth
     are dropped and the band narrows.
  3. No guard: a tiny band was passed on silently, so every later term just got a tiny slice.
This module uses a robust reference width, hysteresis, gap bridging, and returns notes + ok so a bad band is
reported instead of silently contributing nothing. No code copied from other repos.
"""
from dataclasses import dataclass, field
import numpy as np
from scipy import ndimage as ndi


@dataclass
class Band:
    y0: int
    y1: int            # trimmed band (top `keep` share), used for profiles
    full_y0: int
    full_y1: int       # full tooth rows
    ok: bool
    notes: list = field(default_factory=list)


def keep_tooth_components(m, min_frac=0.15, row_tol_frac=0.05):
    """Keep every component with >= min_frac of the largest one's area whose rows touch or sit within
    row_tol_frac*H of the largest (a dark incisal line can split one band into stacked pieces)."""
    lab, n = ndi.label(m)
    if n == 0:
        return m
    sizes = np.asarray(ndi.sum(m, lab, range(1, n + 1)))
    main = 1 + int(np.argmax(sizes))
    ys = np.where((lab == main).any(1))[0]
    tol = int(row_tol_frac * m.shape[0])
    out = np.zeros(m.shape, bool)
    for k in range(1, n + 1):
        if sizes[k - 1] < min_frac * sizes.max():
            continue
        yk = np.where((lab == k).any(1))[0]
        if yk.max() >= ys.min() - tol and yk.min() <= ys.max() + tol:
            out |= lab == k
    return ndi.binary_fill_holes(out)


def estimate_band(m, keep=0.7, hi=0.5, lo=0.25, gap_frac=0.02, min_h_frac=0.04):
    H = m.shape[0]
    rows = m.sum(1).astype(float)
    nz = rows[rows > 0]
    if nz.size < 5:
        return Band(0, 0, 0, 0, False, ["mask empty: no band"])
    notes = []
    ref = float(np.percentile(nz, 90))
    if rows.max() > 1.5 * ref:
        notes.append(f"widest row {rows.max():.0f}px is {rows.max() / ref:.1f}x the robust width {ref:.0f}px; ignored as spurious")
    gap = max(3, int(gap_frac * H))
    loose = ndi.binary_closing(rows > lo * ref, structure=np.ones(gap), iterations=1)
    lab, n = ndi.label(loose)
    best, best_mass = None, -1.0
    for k in range(1, n + 1):
        idx = np.where(lab == k)[0]
        if not (rows[idx] > hi * ref).any():
            continue                       # run has no strong seed row
        mass = rows[idx].sum()
        if mass > best_mass:
            best, best_mass = idx, mass
    if best is None:
        return Band(0, 0, 0, 0, False, notes + ["no run of rows reached the seed width: no band"])
    fy0, fy1 = int(best.min()), int(best.max())
    y0, y1 = fy0, int(fy0 + keep * (fy1 - fy0))
    min_h = max(8, int(min_h_frac * H))
    ok = True
    if y1 - y0 < min_h:
        notes.append(f"trimmed band {y1 - y0}px < {min_h}px; using the full {fy1 - fy0}px")
        y0, y1 = fy0, fy1
        if y1 - y0 < min_h:
            ok = False
            notes.append("full band still too short: do not trust profiles from this photo")
    return Band(y0, y1, fy0, fy1, ok, notes)
