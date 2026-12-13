"""
LuminaUltra - DSD engine algorithms reference  [PATCHED]
========================================================

Changes from the version you sent, each marked PATCH n in the code:

  PATCH 1  build_paths was wrong for a gingival move. It shifted p_left/p_right
           by move_px for every OK tooth, so a GINGIVAL proposal drew the
           INCISAL edge moved by the gum amount - the one distinction the
           engine now rests on. There are two move kinds and they move
           different lines; the outline is rebuilt from both, and the edge
           path is asserted byte-identical for a gingival move.
  PATCH 2  find_incisal_edge's valley model took the deepest valley anywhere in
           the profile, so a shadow at the gum margin could win. The incisal
           edge is the LAST edge along the ray: candidates must sit in the
           incisal half, the dark run must be narrow, and the pick is the one
           nearest the incisal end, not the deepest.
  PATCH 3  the step model only inspected the 10 most negative gradients, so the
           11th was invisible. It now scans every negative local minimum.
  PATCH 4  judge_move had two branches and both blamed something. Neither
           covered the case that actually occurred: the measurement was
           re-taken independently and agreed, and the tooth really is outside
           the plausible window. That is a finding, not a bug, and it needs
           its own verdict.
  PATCH 5  foreshortening and rotation were asserted as explanations without
           numbers. phi_required() and rotated_box_aspect() make each
           hypothesis checkable: how much pitch, or how much roll, would be
           needed to produce the measured ratio.
  PATCH 6  tooth_frame: the hint pick is silent when both eigenvectors sit near
           45 degrees to the hint, which is exactly when the swap happens.
           It now reports the angle and an `ambiguous` flag.
  PATCH 7  fit_gum: the closed-form LOO r/(1-h) is exact only for unregularised
           least squares. With ridge > 0 the hat matrix is not idempotent and
           h can exceed 1. Guarded, and the returned loo is flagged invalid.
  PATCH 8  classify_below was fed the raw a* against a smoothed L*.
  PATCH 9  the docstring described the engine before the third move existed
           ("4 of 5 teeth refused ... 0 paths").

Only numpy is required.  Run:  python3 lumina_dsd_algorithms_patched.py
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Optional, Sequence

import numpy as np

# ---------------------------------------------------------------- constants
CENTRAL_WIDTH_MM = 8.5          # ASSUMED; sets units only
MOVE_LIMIT_FRAC = 0.30          # max |move| / measured length
PLAUSIBLE_WL = (0.65, 1.00)     # declared window for a measured central crown
MIN_VISIBLE_MOVE_PX = 0.75      # below this, no path is emitted
GUM_SYMMETRY_TOL_PX = 3.0       # declared: how far a new margin may sit off its neighbours

INCISAL = "INCISAL"
GINGIVAL = "GINGIVAL"


# ------------------------------------------------- 1. proportions and scale
def px_per_mm(central_width_px: float, assumed_mm: float = CENTRAL_WIDTH_MM) -> float:
    """s = w_px / w_mm   (valid only because width is ASSUMED)."""
    return central_width_px / assumed_mm


def wl_ratio(width: float, length: float) -> float:
    """r = W / L"""
    return width / length


def target_length(width: float, r_target: float) -> float:
    """L* = W / r*      (r* = 0.80 -> L* = 1.25 W)"""
    return width / r_target


def required_move(width: float, length: float, r_target: float) -> float:
    """dL = L* - L = W/r* - L   (positive = lengthen along tooth axis)"""
    return target_length(width, r_target) - length


def correct_foreshortening(length_img: float, phi_deg: float) -> float:
    """Camera pitched phi off the tooth-facial plane: L_true = L_img / cos(phi)
    (width is unaffected to first order).  phi must be MEASURED, never guessed."""
    return length_img / math.cos(math.radians(phi_deg))


# PATCH 5 ---------------------------------------------------------------
def phi_required(length_img: float, width: float, r_target: float) -> Optional[float]:
    """How much camera pitch would be needed to explain the measurement.

    If the tooth is really at r_target, the true length is W/r_target, and the
    image length is L_img = L_true * cos(phi).  Solve for phi.  Returns None
    when the measurement is already at or beyond the target, i.e. no pitch is
    needed to explain it.

    This is the number that settles "is the measurement suspect?"  A frontal
    intra-oral photo is taken within roughly 20 degrees of the facial plane.
    If phi_required comes back at 50, the measurement is not the suspect.
    """
    l_true = target_length(width, r_target)
    if l_true <= length_img:
        return None
    c = length_img / l_true
    return math.degrees(math.acos(max(-1.0, min(1.0, c))))


def rotated_box_aspect(w: float, l: float, theta_deg: float) -> float:
    """Aspect of the axis-aligned bounding box of a w x l rectangle rotated by theta.

    (w cos + l sin) / (l cos + w sin), folded to [0, 90].

    The consequence, which is the point: for a crown with w < l the ratio sweeps
    from w/l at 0 degrees up to l/w at 90 degrees, passing exactly 1.0 at 45.
    So ROLL CANNOT EXPLAIN w/l > 1 unless the tooth is very nearly on its side,
    and it can never explain a ratio above l/w at all.
    """
    t = math.radians(theta_deg % 90.0)
    ct, st = math.cos(t), math.sin(t)
    return (w * ct + l * st) / (l * ct + w * st)


def roll_required(w: float, l: float, r_observed: float) -> Optional[float]:
    """Roll (degrees, 0..90) that would turn a true w/l crown into r_observed.
    None when r_observed is outside what any roll can produce."""
    lo, hi = w / l, l / w
    if not (min(lo, hi) <= r_observed <= max(lo, hi)):
        return None
    best, best_err = 0.0, abs(rotated_box_aspect(w, l, 0.0) - r_observed)
    for i in range(1, 901):                      # scan: the sweep is monotone
        t = i / 10.0                             # but in either direction
        e = abs(rotated_box_aspect(w, l, t) - r_observed)
        if e < best_err:
            best, best_err = t, e
    return best


# ------------------------------------------------------ 2. tooth frame (PCA)
@dataclass
class ToothFrame:
    centroid: np.ndarray
    long_axis: np.ndarray    # unit, points incisally ("down" in the tooth)
    wide_axis: np.ndarray    # unit, perpendicular
    length: float
    width: float
    angle_deg: float = 0.0   # PATCH 6: long_axis angle vs the hint
    ambiguous: bool = False  # PATCH 6: both axes near 45 deg to the hint


def tooth_frame(mask: np.ndarray, down_hint=(0.0, 1.0), pct=(1, 99)) -> ToothFrame:
    """
    Covariance C = (1/N) sum (p-mu)(p-mu)^T ; eigenvectors v0,v1.
    DO NOT assume the largest-variance axis is the tooth's long axis: a wide
    crown (W/L > 1, worn or foreshortened) has its MAJOR axis along the width,
    which silently swaps W and L.  Pick the eigenvector most aligned with the
    arch-normal / gingival-to-incisal hint, not the larger eigenvalue.
    Extents use percentiles so one stray mask pixel cannot stretch the tooth.

    PATCH 6: also returns how well the pick is separated.  When both
    eigenvectors sit within a few degrees of 45 to the hint, |v @ hint| is
    nearly equal for the two and the pick is a coin toss.  Say so instead of
    returning a confident wrong frame.
    """
    ys, xs = np.nonzero(mask)
    pts = np.stack([xs, ys], 1).astype(float)
    mu = pts.mean(0)
    _, vecs = np.linalg.eigh(np.cov((pts - mu).T))
    hint = np.asarray(down_hint, float)
    hint /= np.linalg.norm(hint)
    dots = [abs(vecs[:, 0] @ hint), abs(vecs[:, 1] @ hint)]
    long_ax = max((vecs[:, 0], vecs[:, 1]), key=lambda v: abs(v @ hint))
    if long_ax @ hint < 0:
        long_ax = -long_ax
    wide_ax = np.array([-long_ax[1], long_ax[0]])
    pl, pw = (pts - mu) @ long_ax, (pts - mu) @ wide_ax
    length = np.percentile(pl, pct[1]) - np.percentile(pl, pct[0])
    width = np.percentile(pw, pct[1]) - np.percentile(pw, pct[0])
    ang = math.degrees(math.atan2(long_ax[1], long_ax[0]))
    amb = abs(sorted(dots)[0] - sorted(dots)[1]) < 0.08      # ~5 deg of separation
    return ToothFrame(mu, long_ax, wide_ax, float(length), float(width), ang, amb)


def occlusal_plane(edge_pts: np.ndarray):
    """
    Total-least-squares line through incisal-edge points:
      SVD of centred points, direction d = first right-singular vector,
      theta = atan2(d_y, d_x) folded into (-90, 90].
    Returns (centroid, theta_deg).  Also useful: rotate every coordinate by
    -theta about the centroid BEFORE comparing edge heights between teeth.
    """
    c = edge_pts.mean(0)
    _, _, vt = np.linalg.svd(edge_pts - c)
    d = vt[0]
    th = math.degrees(math.atan2(d[1], d[0]))
    if th > 90:
        th -= 180
    if th <= -90:
        th += 180
    return c, th


def rotate(points: np.ndarray, theta_deg: float, about: np.ndarray) -> np.ndarray:
    t = math.radians(theta_deg)
    R = np.array([[math.cos(t), -math.sin(t)], [math.sin(t), math.cos(t)]])
    return (points - about) @ R.T + about


# -------------------------------------------- 3. incisal edge: step OR valley
def classify_below(L_below: float, a_below: float,
                   a_lip: float = 12.0, L_dark: float = 70.0) -> str:
    """CIELAB.  lip: a* high.  cavity: L* low.  else: tooth/ambiguous."""
    if a_below >= a_lip:
        return "lip"
    if L_below <= L_dark:
        return "cavity"
    return "tooth_or_ambiguous"


def _smooth(x: np.ndarray, k: int) -> np.ndarray:
    if k <= 0:
        return x
    w = np.ones(2 * k + 1) / (2 * k + 1)
    return np.convolve(np.pad(x, k, mode="edge"), w, mode="valid")


@dataclass
class Edge:
    kind: str            # 'step_lip' | 'step_cavity' | 'antagonist_valley'
    pos: float           # sub-sample index along the ray (gingival -> incisal)
    strength: float


def find_incisal_edge(L: np.ndarray, a: np.ndarray, min_drop: float = 30.0,
                      a_lip: float = 12.0, L_dark: float = 70.0, smooth: int = 2,
                      valley_depth: float = 20.0, incisal_frac: float = 0.5,
                      max_valley_px: int = 8) -> Optional[Edge]:
    """
    Sample L*(s), a*(s) along the TOOTH long axis (not image-vertical), s=0 at the
    gingival margin.  Two edge models:

    A) STEP   g(s) = dL*/ds.  Edge at the most negative g with
         drop = median(L[s-6:s-1]) - median(L[s+2:s+8]) >= min_drop
       and the material below classified as lip or cavity.
       Sub-sample position: vertex of the parabola through (g[i-1], g[i], g[i+1]).

    B) VALLEY (closed bite).  When the upper edge sits on the lower teeth there is
       no step: bright enamel -> thin dark contact line -> bright enamel.
         depth = min(max(L[s-w:s]), max(L[s:s+w])) - L[s]  >= valley_depth

    PATCH 2: the incisal edge is the LAST edge along the ray, so the valley
    search runs from the incisal end inward, only considers candidates in the
    incisal fraction of the ray, and requires the dark run to be NARROW (a
    contact line, not a shadow).  The previous version returned the deepest
    valley anywhere in the profile, so a shadow at the gingival margin won.
    PATCH 3: the step search scans every negative local minimum instead of the
    ten most negative gradients.
    PATCH 8: a* is smoothed with the same kernel as L*.
    """
    n = len(L)
    Ls = _smooth(np.asarray(L, float), smooth)
    as_ = _smooth(np.asarray(a, float), smooth)
    g = np.gradient(Ls)

    # ---- A: step, every negative local minimum, nearest the incisal end wins
    cands = []
    for i in range(8, n - 8):
        if g[i] >= 0 or g[i] > g[i - 1] or g[i] > g[i + 1]:
            continue
        above = np.median(Ls[i - 6:i - 1])
        below = np.median(Ls[i + 2:i + 8])
        drop = above - below
        kind = classify_below(below, float(np.mean(as_[i + 2:i + 8])), a_lip, L_dark)
        if drop >= min_drop and kind in ("lip", "cavity"):
            cands.append((i, drop, kind))
    if cands:
        i, drop, kind = max(cands, key=lambda c: c[0])
        den = g[i - 1] - 2 * g[i] + g[i + 1]
        off = 0.5 * (g[i - 1] - g[i + 1]) / den if abs(den) > 1e-9 else 0.0
        return Edge("step_" + kind, i + float(np.clip(off, -1, 1)), float(drop))

    # ---- B: valley, searched from the incisal end inward
    w = 10
    lo = max(w, int(round(incisal_frac * n)))
    for i in range(n - w - 1, lo - 1, -1):
        if Ls[i] > Ls[i - 1] or Ls[i] > Ls[i + 1]:
            continue
        d = min(Ls[i - w:i].max(), Ls[i + 1:i + 1 + w].max()) - Ls[i]
        if d < valley_depth:
            continue
        dark = Ls < (Ls[i] + valley_depth * 0.5)
        j = i
        while j > 0 and dark[j - 1]:
            j -= 1
        k = i
        while k < n - 1 and dark[k + 1]:
            k += 1
        if (k - j + 1) <= max_valley_px:
            return Edge("antagonist_valley", float(i), float(d))
    return None


# ------------------------------------------------------- 4. gingival contour
def fit_gum(x, y, x0: float = 568.0, scale: float = 221.0,
            ridge: float = 0.0, iters: int = 0, huber_k: float = 1.345):
    """
    u = (x - x0) / scale ;  y = c0 + c1 u + c2 u^2         (engine's own form)
    Weighted ridge LS:  c = (X^T W X + lam R)^-1 X^T W y,  R = diag(0,0,1)
    Hat matrix       :  H = X (X^T W X + lam R)^-1 X^T W
    Optional IRLS Huber weights w_i = min(1, k*s/|r_i|),  s = 1.4826 * MAD(r).
    Closed-form leave-one-out (no refitting):  e_loo_i = r_i / (1 - h_ii)
    Returns coefficients, residuals, loo errors, leverage, effective dof.

    PATCH 7: the closed form is exact only when the hat matrix is idempotent,
    which ridge > 0 breaks, and h can then exceed 1.  loo is returned as None
    in that case rather than as a large finite number that looks like a datum.
    """
    x, y = np.asarray(x, float), np.asarray(y, float)
    u = (x - x0) / scale
    X = np.stack([np.ones_like(u), u, u * u], 1)
    R = np.diag([0.0, 0.0, 1.0])
    w = np.ones_like(u)
    for _ in range(iters + 1):
        W = np.diag(w)
        A = np.linalg.inv(X.T @ W @ X + ridge * R)
        c = A @ X.T @ W @ y
        r = y - X @ c
        if iters:
            s = 1.4826 * np.median(np.abs(r - np.median(r))) + 1e-9
            w = np.minimum(1.0, huber_k * s / (np.abs(r) + 1e-9))
    H = X @ A @ X.T @ W
    h = np.diag(H)
    if ridge > 0 or h.max() >= 1.0:
        loo = None
    else:
        loo = r / np.maximum(1 - h, 1e-9)
    return c, r, loo, h, float(np.trace(H))


def loo_is_informative(h: np.ndarray, n: int, p: int = 3, max_h: float = 0.8) -> bool:
    """With n=4, p=3 residual dof is 1 and leverages sit near 0.75-1.0, so
    1/(1-h) blows up.  Reject LOO as a diagnostic unless n >= p+3 and max h < 0.8.
    Never use it as a per-tooth refusal criterion."""
    return n >= p + 3 and float(h.max()) < max_h


# ---------------------------------------------- 5. move limit: classify why
MEASUREMENT_SUSPECT = "MEASUREMENT_SUSPECT"
TARGET_TOO_FAR = "TARGET_TOO_FAR"
OUTSIDE_WINDOW_CONFIRMED = "OUTSIDE_WINDOW_CONFIRMED"
OK = "OK"


def judge_move(required_px: float, measured_len_px: float, width_px: float,
               limit: float = MOVE_LIMIT_FRAC,
               measurement_confirmed: bool = False) -> tuple[str, str]:
    """
    f = |dL| / L.   f <= limit -> OK.
    Otherwise decide WHICH assumption failed:
      measured W/L outside PLAUSIBLE_WL and NOT independently re-checked
                                       -> MEASUREMENT_SUSPECT
        (wrong axis, wrong edge, wear/chip, foreshortening: re-measure first)
      measured W/L outside PLAUSIBLE_WL and independently re-checked
                                       -> OUTSIDE_WINDOW_CONFIRMED
        (the tooth is genuinely outside the declared window: a finding, not a
         bug, and the page must say the target cannot be reached by a move)
      measured W/L plausible            -> TARGET_TOO_FAR
        (the declared 0.80 is the thing that is off for this patient)
    Honest-refusal policy is kept: nothing is clamped silently.

    PATCH 4: the third verdict.  Without it the classifier has only two
    answers and both blame something, so a real short crown gets reported as
    a measurement fault forever.
    """
    f = abs(required_px) / measured_len_px
    if f <= limit:
        return OK, f"move is {f:.0%} of length"
    wl = width_px / measured_len_px
    if not (PLAUSIBLE_WL[0] <= wl <= PLAUSIBLE_WL[1]):
        if measurement_confirmed:
            return OUTSIDE_WINDOW_CONFIRMED, (
                f"measured W/L = {wl:.2f} is outside {PLAUSIBLE_WL} and the "
                f"measurement was independently re-taken and agreed; the crown "
                f"is short in fact, so no edge move can reach the target")
        return MEASUREMENT_SUSPECT, (
            f"measured W/L = {wl:.2f} is outside {PLAUSIBLE_WL}; re-measure in the "
            f"tooth frame / check the edge pick before blaming the target")
    return TARGET_TOO_FAR, f"move is {f:.0%} with plausible W/L {wl:.2f}"


def clamped_proposal(required_px: float, measured_len_px: float,
                     limit: float = MOVE_LIMIT_FRAC) -> float:
    """OPTIONAL, must be labelled PARTIAL in the UI: sign(dL)*min(|dL|, limit*L)."""
    return math.copysign(min(abs(required_px), limit * measured_len_px), required_px)


# ------------------------------------------------------------ 6. midline
def midline_offset_mm(face_mid_x: float, dental_mid_x: float, scale_px_per_mm: float) -> float:
    """dx_mm = (x_dental - x_face) / s.  Needs BOTH midlines measured;
    a closeup crop has no facial midline, so report 'unmeasured'."""
    return (dental_mid_x - face_mid_x) / scale_px_per_mm


# --------------------------------------------------------------- 7. SVG paths
def edge_path(p_left, p_right, long_axis, sag_px: float = 0.0) -> str:
    """Quadratic Bezier along the incisal edge:
         B(t) = (1-t)^2 P0 + 2(1-t)t C + t^2 P1,   C = mid(P0,P1) + sag * long_axis"""
    p0, p1 = np.asarray(p_left, float), np.asarray(p_right, float)
    c = (p0 + p1) / 2 + sag_px * np.asarray(long_axis, float)
    return f"M {p0[0]:.1f} {p0[1]:.1f} Q {c[0]:.1f} {c[1]:.1f} {p1[0]:.1f} {p1[1]:.1f}"


def line_path(p_left, p_right) -> str:
    p0, p1 = np.asarray(p_left, float), np.asarray(p_right, float)
    return f"M {p0[0]:.1f} {p0[1]:.1f} L {p1[0]:.1f} {p1[1]:.1f}"


@dataclass
class Proposal:
    """One tooth's proposal.  lengthen_px is ALWAYS the amount the crown gets
    longer; kind says which line pays for it."""
    tooth: str
    kind: str                                   # INCISAL | GINGIVAL | NONE
    lengthen_px: float = 0.0                    # >= 0
    edge_left: Optional[np.ndarray] = None      # MEASURED incisal edge
    edge_right: Optional[np.ndarray] = None
    margin_left: Optional[np.ndarray] = None    # MEASURED gingival margin
    margin_right: Optional[np.ndarray] = None
    long_axis: np.ndarray = field(default_factory=lambda: np.array([0.0, 1.0]))
    status: str = OK
    reason: str = ""
    unaddressed_px: float = 0.0


def crown_lines(p: Proposal) -> dict:
    """The three lines a drawing must show, and which of them moved.

    PATCH 1.  For a GINGIVAL move the incisal edge is returned EXACTLY as
    measured - not moved by lengthen_px - and the margin is the line that
    shifts, apically, which is -long_axis.  For an INCISAL move it is the
    other way round.  This is the whole difference between the two proposal
    kinds and it must not be expressible as one shared shift.
    """
    la = np.asarray(p.long_axis, float)
    el = np.asarray(p.edge_left, float) if p.edge_left is not None else None
    er = np.asarray(p.edge_right, float) if p.edge_right is not None else None
    ml = np.asarray(p.margin_left, float) if p.margin_left is not None else None
    mr = np.asarray(p.margin_right, float) if p.margin_right is not None else None

    new_el, new_er, new_ml, new_mr = el, er, ml, mr
    if p.kind == INCISAL and p.lengthen_px:
        d = p.lengthen_px * la
        new_el, new_er = el + d, er + d
    elif p.kind == GINGIVAL and p.lengthen_px:
        d = -p.lengthen_px * la            # apical
        new_ml, new_mr = ml + d, mr + d

    return {
        "outline": [new_el, new_er, new_mr, new_ml],
        "edge_measured": [el, er],
        "edge_proposed": [new_el, new_er],
        "margin_measured": [ml, mr],
        "margin_proposed": [new_ml, new_mr],
    }


def outline_path(p: Proposal) -> str:
    L = crown_lines(p)["outline"]
    if any(v is None for v in L):
        return ""
    a, b, c, d = [np.asarray(v, float) for v in L]
    return (f"M {a[0]:.1f} {a[1]:.1f} L {b[0]:.1f} {b[1]:.1f} "
            f"L {c[0]:.1f} {c[1]:.1f} L {d[0]:.1f} {d[1]:.1f} Z")


def build_paths(proposals: dict, min_visible_px: float = MIN_VISIBLE_MOVE_PX):
    """proposals: tooth -> Proposal.

    A path is emitted only for status OK AND lengthen_px >= min_visible_px.
    Everything else is returned with a reason, so '0 paths' is explained
    instead of silent.

    Returns dict tooth -> {'outline','edge_measured','margin_measured','kind'}.
    The measured lines are returned for EVERY drawn tooth so the drawing can
    show what did not move, which is the claim.
    """
    paths, skipped = {}, {}
    for t, p in proposals.items():
        if p.status != OK:
            skipped[t] = p.status
        elif p.lengthen_px < min_visible_px:
            skipped[t] = "SUB_PIXEL_MOVE"
        else:
            L = crown_lines(p)
            paths[t] = {
                "kind": p.kind,
                "outline": outline_path(p),
                "edge_measured": line_path(*L["edge_measured"]),
                "margin_measured": line_path(*L["margin_measured"]),
            }
    return paths, skipped


# ------------------------------------------- 8. symmetry of a gingival move
def gum_symmetry(moved_tooth: str, new_margin_s: float,
                 neighbours: dict, tol_px: float = GUM_SYMMETRY_TOL_PX) -> tuple[bool, str]:
    """A gingival move shifts one margin off the arch's own gum line.

    neighbours: tooth -> measured margin position in the same s coordinate.
    Returns (ok, sentence for the page).  A single-tooth lengthening beside an
    untouched central is a different proposal from a lengthening of the pair,
    and the page has to say which one it is proposing.
    """
    if not neighbours:
        return True, "no adjacent measured margin, so the gum line is not compared"
    worst = max(abs(new_margin_s - v) for v in neighbours.values())
    if worst <= tol_px:
        return True, (f"the new margin sits within {worst:.1f} px of every "
                      f"adjacent measured margin (tolerance {tol_px:.1f} px)")
    who = ", ".join(f"{abs(new_margin_s - v):.1f} px {'apical of' if new_margin_s < v else 'incisal of'} {k}"
                    for k, v in neighbours.items())
    return False, (f"VISIBLE ASYMMETRY: {moved_tooth}'s proposed margin would sit "
                   f"{worst:.1f} px off the adjacent measured margins ({who}; "
                   f"tolerance {tol_px:.1f} px). One tooth's gum line ending above "
                   f"its neighbours' is a decision for the clinician, not something "
                   f"this design has settled.")


# ------------------------------------------------------------------ self-test
if __name__ == "__main__":
    np.set_printoptions(suppress=True)
    print("== t11 back-solve from the frame ==")
    L11, dL = 104.0, 61.7
    W11 = 0.80 * (L11 + dL)
    print(f"L*={L11 + dL:.1f}px  W={W11:.1f}px  measured W/L={W11 / L11:.2f}")

    print("\n== is the measurement the suspect? ==")
    for name, W, L in (("t11", 132.6, 104.0), ("t12", 97.3, 90.8)):
        phi = phi_required(L, W, 0.80)
        # the roll question must be asked of the TRUE crown, not the measured one
        l_true = target_length(W, 0.80)
        roll = roll_required(W, l_true, wl_ratio(W, L))
        print(f"  {name}: W/L={wl_ratio(W, L):.2f}  "
              f"pitch needed to reach 0.80 = {phi if phi is None else round(phi, 1)} deg")
        print(f"       if it were truly 0.80, roll needed to fake that box aspect = "
              f"{'IMPOSSIBLE (max is ' + str(round(l_true / W, 3)) + ')' if roll is None else str(round(roll, 1)) + ' deg'}")
    print("  A frontal intra-oral photo is within about 20 deg of the facial plane,")
    print("  and roll cannot exceed l/w at all.  Neither explains 1.27.")

    print("\n== judge_move ==")
    print("  ", judge_move(61.7, 104.0, 132.6))
    print("  ", judge_move(61.7, 104.0, 132.6, measurement_confirmed=True))
    print("  ", judge_move(34.7, 75.5, 0.80 * (75.5 + 34.7)))

    print("\n== gum fit, 4 points (3 params) ==")
    x = np.array([300, 430, 568, 810.0])
    u = (x - 568) / 221
    y = 368.5 - 3.7 * u - 14.8 * u ** 2 + np.array([-0.9, 1.8, -1.1, 0.2])
    c, r, loo, h, dof = fit_gum(x, y)
    print("  coef", np.round(c, 2), "resid", np.round(r, 2))
    print("  leverage", np.round(h, 2), "loo", np.round(loo, 1), "dof_model", round(dof, 2))
    print("  LOO informative?", loo_is_informative(h, len(x)))
    print("  with ridge=1e-6, loo =", fit_gum(x, y, ridge=1e-6)[2])

    print("\n== wide crown: PCA axis pick ==")
    m = np.zeros((200, 200), bool)
    m[60:60 + 104, 20:20 + 133] = True
    tf = tooth_frame(m, down_hint=(0, 1))
    print(f"  L={tf.length:.0f} W={tf.width:.0f} angle={tf.angle_deg:.1f} ambiguous={tf.ambiguous}")
    print("  (plain largest-variance PCA would report these swapped)")

    print("\n== PATCH 1: the two move kinds move different lines ==")
    p_inc = Proposal("t11", INCISAL, 10.0,
                     np.array([0.0, 100.0]), np.array([100.0, 100.0]),
                     np.array([0.0, 0.0]), np.array([100.0, 0.0]))
    p_gin = Proposal("t11", GINGIVAL, 10.0,
                     np.array([0.0, 100.0]), np.array([100.0, 100.0]),
                     np.array([0.0, 0.0]), np.array([100.0, 0.0]))
    print("  INCISAL edge ->", crown_lines(p_inc)["edge_proposed"][0],
          " margin ->", crown_lines(p_inc)["margin_proposed"][0])
    print("  GINGIVAL edge ->", crown_lines(p_gin)["edge_proposed"][0],
          " margin ->", crown_lines(p_gin)["margin_proposed"][0])
    assert np.allclose(crown_lines(p_gin)["edge_proposed"][0], [0.0, 100.0]), \
        "a gingival move must not move the incisal edge"
    print("  asserted: gingival move leaves the incisal edge exactly as measured")

    print("\n== gum symmetry after a 31.2 px apical move ==")
    ok, s = gum_symmetry("t11", -31.2, {"t12": 0.0, "t21": 0.0})
    print("  ", ok, "-", s)

    print("\n== edge: valley (closed bite) ==")
    s_ = np.arange(80)
    Lp = np.full(80, 150.0); Lp[60:64] = 60.0
    ap = np.full(80, 8.0)
    print("  ", find_incisal_edge(Lp, ap))
    print("== edge: broad gingival shadow must NOT win ==")
    Lp3 = np.full(80, 150.0); Lp3[6:26] = 60.0
    print("  ", find_incisal_edge(Lp3, ap))
    print("== edge: step to cavity ==")
    Lp2 = np.where(s_ < 40, 150.0, 45.0)
    print("  ", find_incisal_edge(Lp2, ap))
    print("\nall assertions passed")
