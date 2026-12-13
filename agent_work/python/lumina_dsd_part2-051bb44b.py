"""
LuminaUltra part 2: the items from the list that code can fix.
Imports lumina_dsd_algorithms.py (same folder).  Run: python3 lumina_dsd_part2.py

Item 7  pitch can now reach ATTESTED / CHECKED          -> PitchState, attest_pitch, pitch_from_reference
Item 6  moves that make no length claim                  -> axis_correction, midline_shift, level_shift_note
Item 3  scale without the 8.5 mm assumption              -> scale_from_reference (card) / scale_from_known_tooth
Item 2  target from your own patients                    -> derive_target
Item 4  lateral/canine offsets as inputs, never defaults -> ArchNorms, plane_targets
Item 5  second-rater agreement                           -> agreement (Bland-Altman), icc_2_1
Items 1, 8, 9 are not code: see the bottom of the reply.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional, Sequence

import numpy as np

# ------------------------------------------------ 7. pitch can be verified
class PitchState(str, Enum):
    UNVERIFIED = "UNVERIFIED"   # nothing known: length claims refused
    ATTESTED = "ATTESTED"       # clinician states setup was square; recorded, not measured
    CHECKED = "CHECKED"         # a reference object in frame confirms |pitch| <= limit


SETUP_CHECKLIST = ("phone_on_support", "lens_at_mouth_height", "timer_used",
                   "square_to_face", "no_zoom_crop_after_capture")


def attest_pitch(frame_id: str, clinician: str, checklist: dict, when_iso: str) -> dict:
    """
    Accepts the clinician's word, but only as a RECORD.  Every checklist item must be
    explicitly True, otherwise the state stays UNVERIFIED.  The state never reads
    VERIFIED: downstream text must say "pitch attested by <name>, not measured",
    and the stamp travels with every proposal made from this frame.
    """
    missing = [k for k in SETUP_CHECKLIST if checklist.get(k) is not True]
    if missing or not clinician.strip():
        return {"frame": frame_id, "state": PitchState.UNVERIFIED, "missing": missing}
    return {"frame": frame_id, "state": PitchState.ATTESTED, "by": clinician,
            "at": when_iso, "checklist": {k: True for k in SETUP_CHECKLIST},
            "stamp": f"pitch attested by {clinician} on {when_iso}; not measured"}


def pitch_from_reference(w_px: float, h_px: float, known_w_mm: float, known_h_mm: float):
    """
    A flat rectangle of known size (bank card 85.60 x 53.98 mm) held in the
    facial plane of the teeth.  Pitch about the horizontal axis compresses the
    vertical side by cos(phi):
        cos(phi) = (h_px / w_px) / (known_h / known_w)
    Returns (phi_deg, px_per_mm_horizontal).  Horizontal scale is unaffected to first order:
        s = w_px / known_w_mm
    Limits: the card must sit at the same depth as the incisal edges (tape it to
    the lower lip / hold against the teeth) or perspective adds error; yaw
    shows as the card's left/right heights differing.
    """
    c = (h_px / w_px) / (known_h_mm / known_w_mm)
    c = float(np.clip(c, -1.0, 1.0))
    return math.degrees(math.acos(c)), w_px / known_w_mm


def check_pitch(w_px: float, h_px: float, known_w_mm: float, known_h_mm: float,
                limit_deg: float = 5.0, yaw_px: Optional[tuple] = None, yaw_limit_frac=0.03) -> dict:
    """CHECKED only if pitch <= limit AND (optional) left/right card heights agree.
    yaw_px = (h_left_px, h_right_px)."""
    phi, s = pitch_from_reference(w_px, h_px, known_w_mm, known_h_mm)
    ok = phi <= limit_deg
    if yaw_px:
        hl, hr = yaw_px
        ok = ok and abs(hl - hr) / max(hl, hr) <= yaw_limit_frac
    return {"state": PitchState.CHECKED if ok else PitchState.UNVERIFIED,
            "pitch_deg": round(phi, 2), "px_per_mm": s}


def length_claims_allowed(state: PitchState) -> bool:
    """UNVERIFIED -> only length-free moves (below).  ATTESTED/CHECKED -> length
    claims allowed, still subject to the 30% limit and the W/L plausibility test."""
    return state in (PitchState.ATTESTED, PitchState.CHECKED)


# --------------------------------------------- 6. moves with no length claim
def axis_correction(axis_now: Sequence[float], axis_target: Sequence[float]) -> float:
    """Signed rotation (deg) taking the tooth long axis onto the target axis.
    Rotating about the crown centroid preserves W and L, so it asserts nothing about length."""
    a, b = np.asarray(axis_now, float), np.asarray(axis_target, float)
    return math.degrees(math.atan2(a[0] * b[1] - a[1] * b[0], a @ b))


def rotate_polygon(poly: np.ndarray, centroid: np.ndarray, deg: float) -> np.ndarray:
    t = math.radians(deg)
    R = np.array([[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]])
    return (poly - centroid) @ R.T + centroid


def midline_shift(poly: np.ndarray, dx_mm: float, px_per_mm: float) -> np.ndarray:
    """Pure horizontal translation: dx_px = dx_mm * s.  No length, no pitch dependence
    (horizontal scale is the one pitch leaves alone)."""
    out = poly.copy()
    out[:, 0] += dx_mm * px_per_mm
    return out


def level_shift_note(edge_heights_px: Sequence[float]) -> dict:
    """Levelling edges to the plane changes length, so it IS a length claim.
    Returned only so the UI can label it and gate it on length_claims_allowed()."""
    e = np.asarray(edge_heights_px, float)
    return {"requires_pitch": True, "spread_px": float(e.max() - e.min())}


# -------------------------------------------------------- 3. scale anchor
def scale_from_reference(ref_px: float, ref_mm: float) -> float:
    """s = ref_px / ref_mm along the HORIZONTAL axis (card width = 85.60 mm)."""
    return ref_px / ref_mm


def scale_from_known_tooth(width_px: float, width_mm: float) -> float:
    """Use the clinician's measured width of one central (calipers on a cast/in mouth).
    Replaces the 8.5 mm assumption for this patient."""
    return width_px / width_mm


# ---------------------------------------------- 2. own-patient target (n>=30)
_T975 = {5: 2.776, 10: 2.262, 15: 2.145, 20: 2.093, 25: 2.064, 29: 2.045, 30: 2.042, 40: 2.021, 60: 2.0, 120: 1.98}


def _t975(df: int) -> float:
    k = min(_T975, key=lambda d: abs(d - df))
    return _T975[k]


def derive_target(wl: Sequence[float], declared: float = 0.80) -> dict:
    """
    wl: one W/L per patient (central, measured in the tooth frame, pitch checked).
      mean m, sd s (n-1), SEM = s/sqrt(n), 95% CI = m +- t(n-1) * SEM
      one-sample t against the declared value: t = (m - 0.80) / SEM
      reference band (where a patient's own centrals fall): m +- 1.96 s
    Report the band, not just the mean: the target becomes "this population's
    band", and the engine should flag only teeth outside it.
    """
    x = np.asarray(wl, float)
    n = len(x)
    m, s = x.mean(), x.std(ddof=1)
    sem = s / math.sqrt(n)
    tc = _t975(n - 1)
    return {"n": n, "mean": m, "sd": s, "ci95": (m - tc * sem, m + tc * sem),
            "band95": (m - 1.96 * s, m + 1.96 * s),
            "t_vs_declared": (m - declared) / sem if sem > 0 else float("nan"),
            "enough": n >= 30}


# -------------------------------------------------- 4. lateral/canine offsets
@dataclass
class ArchNorms:
    """No defaults on purpose.  The engine must not invent these."""
    lateral_above_central_mm: Optional[float] = None
    canine_above_central_mm: Optional[float] = None
    source: str = ""     # "patient-measured", "own cohort n=..", "literature: ..."


def plane_targets(central_edge_y_px: float, norms: ArchNorms, px_per_mm: float) -> dict:
    """Image y grows downward; 'above the central' = smaller y:
         y_lateral = y_central - offset_mm * s
    Returns None for any offset not supplied, so nothing is drawn from a guess."""
    out = {}
    for name, off in (("lateral", norms.lateral_above_central_mm),
                      ("canine", norms.canine_above_central_mm)):
        out[name] = None if off is None else central_edge_y_px - off * px_per_mm
    out["source"] = norms.source or "UNSTATED"
    return out


# ---------------------------------------------------- 5. second-rater check
def agreement(a: Sequence[float], b: Sequence[float], tol: float) -> dict:
    """Bland-Altman: d = a - b ; bias = mean(d) ; LoA = bias +- 1.96 sd(d).
    With 5 frames the LoA are very wide: report n beside every number."""
    d = np.asarray(a, float) - np.asarray(b, float)
    n = len(d)
    bias, sd = d.mean(), d.std(ddof=1) if n > 1 else float("nan")
    return {"n": n, "bias": bias, "sd": sd, "loa": (bias - 1.96 * sd, bias + 1.96 * sd),
            "within_tol": float(np.mean(np.abs(d) <= tol)), "tol": tol}


def icc_2_1(X: np.ndarray) -> float:
    """ICC(2,1), two-way random, absolute agreement.  X: n subjects x k raters.
      ICC = (MSR - MSE) / (MSR + (k-1) MSE + k (MSC - MSE) / n)"""
    n, k = X.shape
    g = X.mean()
    msr = k * ((X.mean(1) - g) ** 2).sum() / (n - 1)
    msc = n * ((X.mean(0) - g) ** 2).sum() / (k - 1)
    sse = ((X - X.mean(1, keepdims=True) - X.mean(0, keepdims=True) + g) ** 2).sum()
    mse = sse / ((n - 1) * (k - 1))
    return (msr - mse) / (msr + (k - 1) * mse + k * (msc - mse) / n)


# --------------------------------------------------------------- self-test
if __name__ == "__main__":
    full = {k: True for k in SETUP_CHECKLIST}
    print("attest ok   :", attest_pitch("b79995f2", "Dr Mohamed", full, "2026-12-11T22:30")["state"].value)
    print("attest short:", attest_pitch("b79995f2", "Dr Mohamed", {**full, "timer_used": False}, "t")["state"].value)

    phi = 20.0
    s_true = 10.0
    w, h = 85.6 * s_true, 53.98 * s_true * math.cos(math.radians(phi))
    print("pitch recovered:", check_pitch(w, h, 85.6, 53.98), "(true 20 deg)")
    print("square card    :", check_pitch(856.0, 539.8, 85.6, 53.98))
    print("length allowed :", length_claims_allowed(PitchState.UNVERIFIED), length_claims_allowed(PitchState.ATTESTED))

    rng = np.random.default_rng(0)
    wl = rng.normal(1.05, 0.12, 30)
    r = derive_target(wl)
    print(f"target n={r['n']} mean={r['mean']:.2f} CI={tuple(round(v, 2) for v in r['ci95'])} t_vs_0.80={r['t_vs_declared']:.1f}")

    print("plane:", plane_targets(400.0, ArchNorms(), 10.0))
    print("plane:", plane_targets(400.0, ArchNorms(0.5, 0.0, "patient-measured"), 10.0))

    a = np.array([101.0, 98.0, 110.0, 95.0, 102.0])
    b = a + np.array([1.0, -2.0, 0.5, 1.5, -1.0])
    print("agreement:", {k: (np.round(v, 2) if not isinstance(v, tuple) else tuple(np.round(v, 2))) for k, v in agreement(a, b, 2.0).items()})
    X = np.stack([a, b], 1)
    print("ICC(2,1):", round(icc_2_1(X), 3))

    poly = np.array([[0, 0], [10, 0], [10, 20], [0, 20.0]])
    c = poly.mean(0)
    rot = rotate_polygon(poly, c, axis_correction((0, 1), (math.sin(math.radians(8)), math.cos(math.radians(8)))))
    side = np.linalg.norm(rot[1] - rot[0]), np.linalg.norm(rot[2] - rot[1])
    print("rotation keeps W,L:", np.round(side, 3))
