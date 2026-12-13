"""DSD_CLINICIAN: the layer that turns landmarks into a dentist-style case assessment and design plan.
numpy + scipy only. Builds on extras.py and dsd_extras.py.

STATUS: EXPERIMENTAL (EXP). Own constructions. NOT validated on clinical data. Every number marked ASM is an
assumed prior / threshold to be replaced by calibration data. The self-test checks logic on simulation only.
This is decision SUPPORT for a clinician: it proposes, quantifies uncertainty, and refuses when evidence is
insufficient. It does not diagnose and cannot see bone level, biological width, occlusion or periodontal health.

  K. Gingival architecture : zenith finding, zenith offset, high-low-high, bilateral level, with P(in ideal)
  L. Kendall shape model   : Procrustes shape prior of the anterior teeth; fits with MISSING teeth; used to
                             reject detections that fit x/width but break the arch shape, and to predict
                             where a missing tooth should be
  M. Case assessor         : follows a DSD clinician's order: reference -> midline -> incisal edge/smile arc ->
                             gingival display -> proportions -> symmetry -> gingival architecture
  N. Design planner        : "edge first" targets, reconciled with W/L and gingival constraints; per-tooth
                             deltas with uncertainty; evidence-gated (INSUFFICIENT_VISUAL_EVIDENCE is valid)

Conventions: mm, y UP, origin on the facial midline; patient-right teeth (1x) at negative x; the apical
(root) direction for the maxilla is +y. Image input is in px with y DOWN and is converted internally.

Run:  python -m dentalkb.dsd_clinician
"""
from __future__ import annotations
import math
import numpy as np
from scipy.stats import norm, chi2

try:
    from .extras import fuse_scales, required_px_per_mm
    from .dsd_extras import (LABELS, TRUE_W, template_projected, label_teeth, unfold_widths, Arch,
                             fit_mirror_line, asymmetry_mm, smile_arc)
except ImportError:
    from extras import fuse_scales, required_px_per_mm
    from dsd_extras import (LABELS, TRUE_W, template_projected, label_teeth, unfold_widths, Arch,
                            fit_mirror_line, asymmetry_mm, smile_arc)

BIG = 1e3

# =====================================================================================
# SHARED: a finding = value +/- sd, an ideal window, P(value in window), status, evidence basis.
# Status:  within (P>=.8) | outside (P<=.2) | borderline.  precision_limited = sd > half the window:
# the measurement is too noisy to settle the question, so the planner will not act on it alone.
# =====================================================================================

def finding(name, value, sd, ideal, unit, basis="MEASURED", note="", p_ok=None):
    lo, hi = ideal
    p = float(norm.cdf((hi - value) / sd) - norm.cdf((lo - value) / sd)) if p_ok is None else float(p_ok)
    st = "within" if p >= 0.8 else ("outside" if p <= 0.2 else "borderline")
    pl = bool(sd > (hi - lo) / 2) if (hi - lo) < BIG else False
    return {"name": name, "value": float(value), "sd": float(sd), "ideal": ideal, "unit": unit,
            "p_ok": p, "status": st, "precision_limited": pl, "basis": basis, "note": note}


# =====================================================================================
# K. GINGIVAL ARCHITECTURE
# Zenith = the most apical point of the gingival margin of a tooth (refined by a local parabola).
# Clinical rules (ASM windows, mm):
#   zenith offset  = distal displacement of the zenith from the tooth long axis:
#                    central & canine  +0.3 .. +1.2 distal ;  lateral  -0.5 .. +0.5 (on axis)
#   high-low-high  = lateral zenith lies CORONAL of the line joining central and canine zeniths: 0.3 .. 1.2
#   canine vs central zenith level:  -0.5 .. +0.5 ;   left-right level difference per tooth: -0.5 .. +0.5
# Every measure carries propagated sd (landmark sd per coordinate = sd_mm).
# =====================================================================================

ZENITH_OFFSET_IDEAL = {"c": (0.3, 1.2), "l": (-0.5, 0.5), "k": (0.3, 1.2)}
HLH_IDEAL, CK_LEVEL_IDEAL, LR_LEVEL_IDEAL = (0.3, 1.2), (-0.5, 0.5), (-0.5, 0.5)


def tooth_class(fdi: str) -> str:
    return {"1": "c", "2": "l", "3": "k"}[fdi[1]]


def tooth_side(fdi: str) -> int:
    return -1 if fdi[0] == "1" else +1


def find_zenith(margin_pts, apical: int = +1) -> tuple:
    """Most apical point of a gingival-margin polyline, with parabolic sub-sample refinement."""
    P = np.asarray(margin_pts, float)
    i = int(np.argmax(apical * P[:, 1]))
    w = P[max(0, i - 4): i + 5]
    if len(w) >= 5:
        a, b, c = np.polyfit(w[:, 0], w[:, 1], 2)
        if a * apical < 0:
            xv = float(np.clip(-b / (2 * a), w[:, 0].min(), w[:, 0].max()))
            return xv, float(np.polyval([a, b, c], xv))
    return float(P[i, 0]), float(P[i, 1])


def gingival_architecture(T: dict, sd_mm: float) -> list:
    """T: fdi -> {'zenith': (x, y), 'axis_x': x}. Returns findings for every measure that the teeth allow."""
    F = []
    for f, t in T.items():
        off = tooth_side(f) * (t["zenith"][0] - t["axis_x"])
        F.append(finding(f"zenith_offset_{f}", off, math.sqrt(2) * sd_mm, ZENITH_OFFSET_IDEAL[tooth_class(f)], "mm",
                         note="distal +"))
    for s in "12":
        if all(s + k in T for k in "123"):
            (xc, yc), (xl, yl), (xk, yk) = (T[s + "1"]["zenith"], T[s + "2"]["zenith"], T[s + "3"]["zenith"])
            t = (xl - xc) / (xk - xc)
            coronal = (yc + t * (yk - yc)) - yl
            F.append(finding(f"hlh_lateral_{s}2", coronal, sd_mm * math.sqrt((1 - t) ** 2 + t ** 2 + 1), HLH_IDEAL,
                             "mm", note="lateral zenith coronal to central-canine line"))
            F.append(finding(f"canine_vs_central_level_{s}", yk - yc, math.sqrt(2) * sd_mm, CK_LEVEL_IDEAL, "mm"))
    for k in "123":
        if "1" + k in T and "2" + k in T:
            F.append(finding(f"zenith_lr_level_{k}", T["2" + k]["zenith"][1] - T["1" + k]["zenith"][1],
                             math.sqrt(2) * sd_mm, LR_LEVEL_IDEAL, "mm", note="left minus right"))
    return F


# =====================================================================================
# L. KENDALL SHAPE MODEL OF THE ANTERIOR TEETH
# Shape = the 2-D configuration of K tooth reference points (here: incisal-edge midpoints), quotiented by
# translation, scale and rotation (Kendall). Build: generalised Procrustes -> mean preshape -> PCA in the tangent
# space -> point-distribution model (PDM).  Partial fit (some teeth missing/unlabelled): alternate
#   (1) similarity transform of current model onto the observed subset (orthogonal Procrustes)
#   (2) ridge solve for shape coefficients b with prior b_j ~ N(0, eig_j)   (observation sd in model units)
# Outputs: per-tooth residual mm, Mahalanobis(b), p-value, and the full reconstructed arrangement, which
# PREDICTS the position of every missing tooth.
# =====================================================================================

def _preshape(X):
    Xc = np.asarray(X, float); Xc = Xc - Xc.mean(0)
    return Xc / np.linalg.norm(Xc)


def _rot_to(A, B):
    U, _, Vt = np.linalg.svd(B.T @ A)
    R = U @ np.diag([1, np.sign(np.linalg.det(U @ Vt))]) @ Vt
    return B @ R


def fit_shape_model(shapes, var_keep: float = 0.95) -> dict:
    raw = [np.asarray(s, float) for s in shapes]
    size = float(np.mean([np.linalg.norm(s - s.mean(0)) for s in raw]))
    Z = [_preshape(s) for s in raw]; mean = Z[0]
    for _ in range(15):
        Z = [_rot_to(mean, z) for z in Z]
        mean = _preshape(np.mean(Z, axis=0))
    A = np.array([z.ravel() for z in Z]); m = mean.ravel()
    T = A - (A @ m)[:, None] * m
    _, S, Vt = np.linalg.svd(T, full_matrices=False)
    eig = S ** 2 / (len(Z) - 1)
    k = int(np.searchsorted(np.cumsum(eig) / eig.sum(), var_keep)) + 1
    return {"mean": mean, "modes": Vt[:k], "eig": np.maximum(eig[:k], 1e-10), "size": size, "K": mean.shape[0]}


def fit_partial(model: dict, pts, idx, sd_mm: float = 0.5, iters: int = 25) -> dict:
    P = np.asarray(pts, float); idx = np.asarray(idx, int)
    if len(idx) < 4:
        raise ValueError("need >= 4 observed teeth for a shape fit")
    K, mean, modes, eig = model["K"], model["mean"], model["modes"], model["eig"]
    b = np.zeros(len(eig))
    A = modes.reshape(len(eig), K, 2)[:, idx, :].reshape(len(eig), -1)
    for _ in range(iters):
        M = mean + (b @ modes).reshape(K, 2); Mi = M[idx]
        Mc, Pc = Mi - Mi.mean(0), P - P.mean(0)
        U, S, Vt = np.linalg.svd(Mc.T @ Pc)
        d = np.sign(np.linalg.det(U @ Vt)); R = U @ np.diag([1, d]) @ Vt
        s = (S[0] + d * S[1]) / np.sum(Mc ** 2)
        t = P.mean(0) - s * (Mi.mean(0) @ R)
        r = (((P - t) @ R.T) / s - mean[idx]).ravel()
        sm = sd_mm / s
        b = np.linalg.solve(A @ A.T / sm ** 2 + np.diag(1 / eig), A @ r / sm ** 2)
    full = s * ((mean + (b @ modes).reshape(K, 2)) @ R) + t
    maha = float(np.sum(b ** 2 / eig))
    return {"full": full, "resid_mm": np.linalg.norm(P - full[idx], axis=1), "maha": maha,
            "p": float(chi2.sf(maha, len(eig))), "scale_mm": float(s)}


def synthetic_training_shapes(n: int = 400, seed: int = 0):
    """ASM population: arch variation x width variation x smile arc, lateral edges ~0.7 mm higher.
    REPLACE with dentist-annotated frontal configurations when available."""
    rng = np.random.default_rng(seed); out = []
    for _ in range(n):
        wd = {k: v + rng.normal(0, 0.5) for k, v in TRUE_W.items()}
        cen, _ = template_projected((rng.uniform(22, 27), rng.uniform(.6, .8)), true_w=wd)
        a = rng.uniform(0.004, 0.014)
        off = np.array([{"5": 0.4, "4": 0.3, "3": 0.2, "2": 0.7, "1": 0.0}[l[1]] for l in LABELS])
        out.append(np.c_[cen, a * cen ** 2 + off + rng.normal(0, 0.25, len(cen))])
    return out


def label_with_shape(dets, model: dict, sd_mm: float = 0.5, tol_mm: float = 1.5, max_drop: int = 3, **dp) -> dict:
    """dets: (N,3) rows (x_center, y_edge, width) in mm from the dental midline. Anatomy DP labelling, then the
    Kendall fit audits it: a detection whose residual > tol_mm is declared spurious and the DP is re-run."""
    D = np.asarray(dets, float); excluded = set(); out = None
    for _ in range(max_drop + 1):
        keep = [i for i in range(len(D)) if i not in excluded]
        out = label_teeth(D[keep, 0], D[keep, 2], **dp)
        pairs = [(keep[i], lab) for i, (lab, _) in out["assignment"].items() if lab]
        if len(pairs) < 4:
            break
        gi = [p[0] for p in pairs]; li = [LABELS.index(p[1]) for p in pairs]
        fit = fit_partial(model, D[gi, :2], li, sd_mm)
        worst = int(np.argmax(fit["resid_mm"]))
        if fit["resid_mm"][worst] > tol_mm:
            excluded.add(gi[worst]); continue
        break
    labels = {i: None for i in range(len(D))}
    for i, (lab, _) in out["assignment"].items():
        labels[keep[i]] = lab
    present = {l for l in labels.values() if l}
    pred = {LABELS[j]: tuple(fit["full"][j]) for j in range(len(LABELS)) if LABELS[j] not in present} \
        if len(pairs) >= 4 else {}
    return {"labels": labels, "excluded": sorted(excluded), "missing_predicted_xy": pred,
            "shape_p": fit["p"] if len(pairs) >= 4 else None}


# =====================================================================================
# M. CASE ASSESSOR  (the DSD clinician's order of work)
# Input `case` (image px, y DOWN):
#   scale_sources : list for extras.fuse_scales (mm/px)      sd_px : landmark sd in px
#   pupils        : [(x,y),(x,y)]    facial_midline : [(x,y) top, (x,y) bottom]
#   dental_midline: [(x,y) upper, (x,y) lower]
#   contacts_x    : 7 interproximal x (px): distal 13, 12|13, 11|12, 11|21, 21|22, 22|23, distal 23
#   teeth         : {'13'..'23': {'edge':(x,y), 'zenith':(x,y), 'axis':(x,y)}}
#   lip_lower     : polyline of the lower-lip upper border at smile       upper_lip_y : px at the midline
# Perceptual weights follow the LuminaUltra scoring hierarchy (smile arc .30, zenith .18, incisal display .15,
# gingival display .14, W/L .10, midline .06, cant .05); missing evidence drops a term and renormalises.
# =====================================================================================

SIX = ["13", "12", "11", "21", "22", "23"]
WEIGHTS = {"smile_arc": .30, "gingival_zenith": .18, "incisal_display": .15, "gingival_display": .14,
           "central_wl": .10, "midline": .06, "cant": .05}
WL_IDEAL, LAT_CEN_IDEAL, CAN_CEN_IDEAL = (0.75, 0.85), (0.60, 0.78), (0.80, 0.95)   # ASM


def _line_angle(p, q, sd_pt, vertical=False):
    d = np.asarray(q, float) - np.asarray(p, float)
    ang = math.atan2(d[0], d[1]) if vertical else math.atan2(d[1], d[0])
    if vertical and abs(ang) > math.pi / 2:
        ang -= math.copysign(math.pi, ang)
    if not vertical and abs(ang) > math.pi / 2:
        ang -= math.copysign(math.pi, ang)
    return math.degrees(ang), math.degrees(math.sqrt(2) * sd_pt / np.hypot(*d))


def _sample_finding(name, r, w, ideal, unit, basis, note=""):
    m = float(np.average(r, weights=w)); sd = float(np.sqrt(np.average((r - m) ** 2, weights=w)))
    p = float(w[(r >= ideal[0]) & (r <= ideal[1])].sum() / w.sum())
    med = float(np.interp(.5, np.cumsum(w[np.argsort(r)]) / w.sum(), np.sort(r)))
    return finding(name, med, max(sd, 1e-6), ideal, unit, basis, note, p_ok=p)


def assess_case(case: dict, seed: int = 0) -> dict:
    sc = fuse_scales(case["scale_sources"])
    if sc["status"] not in ("measured", "estimated"):
        return {"status": "INSUFFICIENT_VISUAL_EVIDENCE", "reason": f"scale: {sc.get('status')}"}
    s, rel = sc["value"], sc["sd"] / sc["value"]
    sd_px = case.get("sd_px", 1.0); sd = sd_px * s
    pl = sorted(case["pupils"], key=lambda p: p[0])                  # image-left = patient right
    ox, oy = np.mean([p[0] for p in pl]), np.mean([p[1] for p in pl])
    th = math.atan2(-(pl[1][1] - pl[0][1]), pl[1][0] - pl[0][0])    # IPD angle (y up)
    c, sn = math.cos(th), math.sin(th)

    def T(p):
        v0, v1 = (p[0] - ox) * s, -(p[1] - oy) * s
        return np.array([c * v0 + sn * v1, -sn * v0 + c * v1])

    fm = [T(p) for p in case["facial_midline"]]
    tm = {f: {k: T(v) for k, v in d.items()} for f, d in case["teeth"].items()}
    yref = np.mean([tm[f]["edge"][1] for f in SIX])
    xf = fm[0][0] + (yref - fm[0][1]) * (fm[1][0] - fm[0][0]) / (fm[1][1] - fm[0][1])   # facial midline x at teeth
    for f in tm:
        for k in tm[f]:
            tm[f][k] = tm[f][k] - np.array([xf, 0.0])
    F = []
    # 0. reference sanity: is the facial midline perpendicular to the interpupillary line?
    a, sa = _line_angle(fm[0], fm[1], sd, vertical=True)
    F.append(finding("reference_consistency", a, sa, (-3, 3), "deg", note="facial midline vs perpendicular to IPD"))
    # 1. cant of the incisal plane (canine tips) against the IPD line
    a, sa = _line_angle(tm["13"]["edge"], tm["23"]["edge"], sd)
    F.append(finding("incisal_plane_cant", a, sa, (-1.5, 1.5), "deg"))
    # 2. dental midline vs facial midline (mm, deg)
    ypx = np.mean([case["teeth"][f]["edge"][1] for f in SIX])
    xs = np.array([T((x, ypx))[0] for x in case["contacts_x"]]) - xf
    dm = xs[3]
    F.append(finding("midline_deviation", dm, math.sqrt(sd ** 2 + (rel * dm) ** 2), (-2, 2), "mm"))
    d0, d1 = [T(p) for p in case["dental_midline"]]
    a, sa = _line_angle(d0, d1, sd, vertical=True)
    F.append(finding("dental_midline_cant", a - F[0]["value"], math.hypot(sa, F[0]["sd"]), (-3, 3), "deg"))
    # 3. smile arc against the lower lip
    lip = np.array([T(p) for p in case["lip_lower"]]) - np.array([xf, 0.0])
    inc = np.array([tm[f]["edge"] for f in SIX])
    arc = smile_arc(inc, lip, sd_mm=sd)
    F.append(finding("smile_arc_consonant_P", arc["p_class"]["consonant"], 0.1, (0.7, 1.0), "prob",
                     note=f"class={arc['class']} rho={arc['rho']:.2f}", p_ok=arc["p_class"]["consonant"]))
    # 4. gingival display (central zeniths vs upper lip border)
    ul = T((ox, case["upper_lip_y"]))[1]
    zc = np.mean([tm[f]["zenith"][1] for f in ("11", "21")])
    F.append(finding("gingival_display", ul - zc, sd * 1.3, (-BIG, 2.0), "mm", note="negative = gingiva hidden"))
    # 5. proportions from arch-unfolded TRUE widths
    xr = xs - xs[3]
    mu = np.array([TRUE_W[f] for f in SIX]); un = unfold_widths(xr, sd, mu, np.full(6, .5), n_draw=1500, seed=seed)
    def to_px(p):                                   # mm (facial-midline frame) -> image px
        v = np.array([p[0] + xf, p[1]], float)
        return (ox + (c * v[0] - sn * v[1]) / s, oy - (sn * v[0] + c * v[1]) / s)

    def to_mm(p):                                   # image px -> mm (facial-midline frame)
        return T(p) - np.array([xf, 0.0])
    ctx = {"arc": arc, "lip": lip, "xs": xs, "tm": tm, "xf": xf, "to_px": to_px, "to_mm": to_mm, "ul_y": ul,
           "ref_px_x": float(case["facial_midline"][0][0]), "case": case}
    if un["status"] == "estimated":
        W, w = un["_W"], un["_w"]
        rng = np.random.default_rng(seed)
        Lc = np.mean([tm[f]["zenith"][1] - tm[f]["edge"][1] for f in ("11", "21")])
        L = Lc + rng.normal(0, sd * 1.2, len(w))
        Wc = (W[:, 2] + W[:, 3]) / 2
        F.append(_sample_finding("central_wl", Wc / L, w, WL_IDEAL, "ratio", "INFERRED", "arch-unfolded width / length"))
        F.append(_sample_finding("lateral_to_central", (W[:, 1] + W[:, 4]) / (W[:, 2] + W[:, 3]), w, LAT_CEN_IDEAL,
                                 "ratio", "INFERRED"))
        F.append(_sample_finding("canine_to_central", (W[:, 0] + W[:, 5]) / (W[:, 2] + W[:, 3]), w, CAN_CEN_IDEAL,
                                 "ratio", "INFERRED"))
        ctx["W"] = np.average(W, axis=0, weights=w); ctx["Lc"] = Lc
    # 6. symmetry of edges and zeniths about a robust mirror line
    for key in ("edge", "zenith"):
        Lp = np.array([tm["2" + n][key] for n in "321"])
        Rp = np.array([tm["1" + n][key] for n in "321"])
        nrm, cc = fit_mirror_line(Lp, Rp)
        am = asymmetry_mm(Lp, Rp, nrm, cc)
        for n, v in zip("321", am):
            F.append(finding(f"asymmetry_{key}_{n}", v, math.sqrt(2) * sd, (-BIG, 0.5), "mm"))
    # 7. gingival architecture
    GA = {f: {"zenith": tm[f]["zenith"], "axis_x": tm[f]["axis"][0]} for f in SIX}
    F += gingival_architecture(GA, sd)
    # 8. incisal display at rest (optional second photo)
    if "rest" in case:
        r = case["rest"]; v = T((ox, r["upper_lip_y"]))[1] - T((ox, r["edge_11_y"]))[1]
        F.append(finding("incisal_display_rest", v, sd * 1.3, (1.5, 4.0), "mm"))
    byname = {f["name"]: f for f in F}
    ctx["findings"] = byname
    res = {"status": "ok", "sd_mm": sd, "scale_mm_per_px": s, "scale_status": sc["status"], "findings": F, "ctx": ctx}
    res["resolution_note"] = {"px_per_mm": 1 / s, "needed_for_0.5mm": required_px_per_mm(0.5, sd_px)}
    res["score"] = perceptual_score(byname)
    res["plan"] = make_plan(res)
    return res


def perceptual_score(B: dict) -> dict:
    """Weighted P(ideal) per perceptual domain. Domains lacking evidence are dropped and weights renormalised."""
    dom = {}
    if "smile_arc_consonant_P" in B: dom["smile_arc"] = B["smile_arc_consonant_P"]["p_ok"]
    z = [f["p_ok"] for n, f in B.items() if n.startswith(("zenith_offset", "hlh_", "zenith_lr", "canine_vs"))]
    if z: dom["gingival_zenith"] = float(np.mean(z))
    if "incisal_display_rest" in B: dom["incisal_display"] = B["incisal_display_rest"]["p_ok"]
    if "gingival_display" in B: dom["gingival_display"] = B["gingival_display"]["p_ok"]
    if "central_wl" in B: dom["central_wl"] = B["central_wl"]["p_ok"]
    m = [B[n]["p_ok"] for n in ("midline_deviation", "dental_midline_cant") if n in B]
    if m: dom["midline"] = float(np.mean(m))
    if "incisal_plane_cant" in B: dom["cant"] = B["incisal_plane_cant"]["p_ok"]
    wsum = sum(WEIGHTS[k] for k in dom)
    return {"score": sum(WEIGHTS[k] * v for k, v in dom.items()) / wsum, "domains": dom,
            "missing_domains": [k for k in WEIGHTS if k not in dom]}


# =====================================================================================
# N. DESIGN PLANNER  ("edge first", then reconcile)
# 1. Target incisal edges: central/canine = lip curve + gap (0.5 mm, ASM); lateral = central target
#    + lip curvature + 0.75 mm higher (ASM).  Lengthening = current_y - target_y (positive = add length).
# 2. Reconcile with central W/L (target 0.80, window .75-.85): after the arc-driven change
#      ratio < .75 -> cap the lengthening;  ratio > .85 -> the residual length must come apically
#      (gingival re-contouring / crown-lengthening CANDIDATE; bone level cannot be seen on a photo).
# 3. Gingival: out-of-window zenith offsets / HLH get a corrective move (mm).
# 4. Widths: lateral target = 0.70 x central (ASM).
# 5. Midline / cant / reference stated first when outside; the reference check can stop the plan.
# Moves smaller than max(0.3 mm, 2 sd) are reported as "within measurement noise", not as work.
# =====================================================================================

def make_plan(res: dict, gap: float = 0.5, lat_up: float = 0.75, wl_target: float = 0.80) -> list:
    B, ctx, steps = res["ctx"]["findings"], res["ctx"], []
    def add(step, action, detail="", conf="firm"):
        steps.append({"step": step, "action": action, "detail": detail, "confidence": conf})
    if B["reference_consistency"]["status"] == "outside":
        add("0 reference", "VERIFY HEAD POSTURE / REFERENCE BEFORE DESIGNING",
            f"facial midline is {B['reference_consistency']['value']:+.1f} deg off the IPD perpendicular", "stop")
    for n in ("midline_deviation", "dental_midline_cant", "incisal_plane_cant"):
        f = B[n]
        if f["status"] == "outside":
            add("1 alignment", f"{n}: {f['value']:+.1f} {f['unit']} (ideal {f['ideal']})",
                "check the reference first; then correct" if B["reference_consistency"]["status"] == "outside"
                else "correct toward the ideal window", "firm" if not f["precision_limited"] else "tentative")
    # edge-first targets
    tm, lip = ctx["tm"], ctx["lip"]
    pl = np.polyfit(lip[:, 0], lip[:, 1], 2)
    cen_x = [tm[f]["edge"][0] for f in ("11", "21")]
    cen_cur = np.mean([tm[f]["edge"][1] for f in ("11", "21")])
    cen_tgt = np.mean(np.polyval(pl, cen_x)) + gap
    d_arc = cen_cur - cen_tgt                                     # + = lengthen
    d_cen = d_arc
    zen_shift, targets = 0.0, {}
    if "W" in ctx:
        W = (ctx["W"][2] + ctx["W"][3]) / 2; L = ctx["Lc"]
        after = W / (L + d_arc)
        if after < WL_IDEAL[0]:
            d_cen = W / WL_IDEAL[0] - L
            add("2 incisal edge", f"centrals: arc wants {d_arc:+.1f} mm but W/L would fall to {after:.2f}; cap at "
                f"{d_cen:+.1f} mm", "conflict between smile arc and proportions: dentist decides", "tentative")
        elif after > WL_IDEAL[1]:
            extra = W / wl_target - (L + d_arc)
            zen_shift = max(0.0, extra)
            add("3 gingival", f"centrals remain short after arc correction (W/L {after:.2f}): {extra:+.1f} mm "
                "apical length would be needed", "gingival re-contouring / crown-lengthening CANDIDATE; bone level & "
                "biological width are not visible on a photo: probe / CBCT before deciding", "tentative")
    sdd = 1.5 * res["sd_mm"]
    for f in SIX:
        x, y = tm[f]["edge"]
        k = tooth_class(f)
        if k == "c":
            tgt = cen_cur - d_cen
        elif k == "l":
            tgt = (cen_cur - d_cen) + (np.polyval(pl, x) - np.mean(np.polyval(pl, cen_x))) + lat_up
        else:
            tgt = np.polyval(pl, x) + gap
        d = y - tgt
        targets[f] = {"edge_y": float(tgt), "delta": float(d), "zenith_y": float(tm[f]["zenith"][1] + zen_shift),
                      "width_scale": 1.0}
        if abs(d) >= max(0.3, 2 * sdd):
            add("2 incisal edge", f"{f}: {'lengthen' if d > 0 else 'shorten'} edge by {abs(d):.1f} mm",
                "toward smile-arc / lateral-step target", "firm")
    if "W" in ctx and B["lateral_to_central"]["status"] == "outside":
        for s_, (il, ic) in (("1", (1, 2)), ("2", (4, 3))):
            dw = 0.70 * ctx["W"][ic] - ctx["W"][il]
            if abs(dw) >= 0.4:
                lf = "12" if s_ == "1" else "22"
                targets[lf]["width_scale"] = float((ctx["W"][il] + dw) / ctx["W"][il])
                add("4 width", f"{s_}2: {'widen' if dw > 0 else 'narrow'} by ~{abs(dw):.1f} mm (lateral/central 0.70)",
                    "composite/veneer/IPR choice is clinical", "tentative")
    ctx["targets"] = targets
    for n, f in B.items():
        if f["status"] != "outside":
            continue
        if n.startswith("hlh_"):
            m_ = np.mean(f['ideal']) - f['value']
            add("3 gingival", f"{n[-2:]}: lateral zenith {f['value']:.1f} mm coronal (ideal {f['ideal']})",
                f"move it {abs(m_):.1f} mm {'coronally' if m_ > 0 else 'apically'}", "firm" if not f["precision_limited"] else "tentative")
        elif n.startswith("zenith_offset"):
            m_ = np.mean(f['ideal']) - f['value']
            add("3 gingival", f"{n[-2:]}: zenith offset {f['value']:+.1f} mm (ideal {f['ideal']})",
                f"shift it {abs(m_):.1f} mm {'distally' if m_ > 0 else 'mesially'}", "tentative")
        elif n.startswith("asymmetry_edge") or n.startswith("asymmetry_zenith"):
            add("5 symmetry", f"{n}: {f['value']:.1f} mm asymmetry",
                "mirror from the less-deviant side (check per-tooth deltas above)", "tentative")
    if B["gingival_display"]["status"] == "outside":
        add("3 gingival", f"gingival display {B['gingival_display']['value']:.1f} mm (ideal <= 2)",
            "gummy-smile work-up (lip, maxillary excess, passive eruption): beyond photo evidence", "tentative")
    order = {"0": 0, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5}
    return sorted(steps, key=lambda d: order[d["step"][0]])


def report(res: dict) -> str:
    if res["status"] != "ok":
        return f"{res['status']}: {res['reason']}"
    L = [f"Scale {res['scale_mm_per_px']:.4f} mm/px ({res['scale_status']}); perceptual score "
         f"{res['score']['score']:.2f}; no evidence for: {', '.join(res['score']['missing_domains']) or 'none'}"]
    for f in res["findings"]:
        if f["status"] != "within":
            L.append(f"- {f['name']}: {f['value']:+.2f}±{f['sd']:.2f} {f['unit']} (ideal {f['ideal']}) "
                     f"P={f['p_ok']:.2f} {f['status']}{' [precision-limited]' if f['precision_limited'] else ''}")
    L.append("PLAN"); L += [f"  {p['step']}: {p['action']}  [{p['confidence']}] {p['detail']}" for p in res["plan"]]
    return "\n".join(L)


# =====================================================================================
# SELF-TEST: synthetic patient with known truth, then injected defects
# =====================================================================================

def synth_case(rng, mid=0.0, cant_deg=0.0, lat_zen_up=0.0, zen_drop=0.0, noise_px=0.5, s=0.06):
    a, r = 24.0, 0.7; ar = Arch(a, a * r)
    w = np.array([TRUE_W[f] for f in SIX]); sb = np.r_[-np.cumsum(w[:3][::-1])[::-1], 0.0, np.cumsum(w[3:])]
    xb = ar.x_of_s(sb) + mid
    cx = ar.x_of_s((sb[1:] + sb[:-1]) / 2) + mid
    lipf = lambda x: 0.012 * x ** 2 - 78.0
    edge = {}; zen = {}; axis = {}
    for f, x in zip(SIX, cx):
        k = tooth_class(f)
        y = lipf(x) + gap_off(k) + x * math.tan(math.radians(cant_deg))
        edge[f] = (x, y)
    ec = np.mean([edge[f][1] for f in ("11", "21")]); zc = ec + TRUE_W["11"] / 0.80 - zen_drop
    zenx = {"c": 0.8, "l": 0.0, "k": 0.8}
    for f in SIX:
        k = tooth_class(f); sd_ = tooth_side(f)
        x = edge[f][0]
        zen[f] = (x + sd_ * zenx[k], zc)
        axis[f] = (x, zc)
    for sdd in "12":
        xc, xl, xk = (zen[sdd + "1"][0], zen[sdd + "2"][0], zen[sdd + "3"][0]); t = (xl - xc) / (xk - xc)
        zen[sdd + "2"] = (xl, zc - 0.75 + lat_zen_up)
    px = lambda x, y: (x / s + 1200 + rng.normal(0, noise_px), 400 - y / s + rng.normal(0, noise_px))
    lipx = np.linspace(-22, 22, 14)
    return {"scale_sources": [{"name": "ruler", "value": s, "sd": s * 0.01, "kind": "measured"}], "sd_px": noise_px,
            "pupils": [px(-31.5, 0), px(31.5, 0)], "facial_midline": [px(0, 20), px(0, -90)],
            "dental_midline": [px(mid, -70), px(mid, -86)], "contacts_x": [px(x, 0)[0] for x in xb],
            "teeth": {f: {"edge": px(*edge[f]), "zenith": px(*zen[f]), "axis": px(*axis[f])} for f in SIX},
            "lip_lower": [px(x, lipf(x)) for x in lipx], "upper_lip_y": px(0, zc + 1.0)[1]}


def gap_off(k):
    return {"c": 0.5, "l": 1.25, "k": 0.5}[k]


def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(5)
    # K. gingival architecture on exact geometry
    GA = {"11": {"zenith": (-0.8, 10.0), "axis_x": 0.0}, "12": {"zenith": (-6.0, 9.25), "axis_x": -6.0},
          "13": {"zenith": (-11.8, 10.0), "axis_x": -12.6}}
    g = {f["name"]: f for f in gingival_architecture(GA, 0.1)}
    assert g["zenith_offset_11"]["status"] == "within" and abs(g["zenith_offset_11"]["value"] - 0.8) < 1e-9
    assert g["hlh_lateral_12"]["status"] == "within" and abs(g["hlh_lateral_12"]["value"] - 0.75) < 1e-9
    GA["12"]["zenith"] = (-6.0, 10.6)                                        # lateral zenith now apical to the line
    assert {f["name"]: f for f in gingival_architecture(GA, 0.1)}["hlh_lateral_12"]["status"] == "outside"
    x = np.linspace(-3, 3, 41); marg = np.c_[x, 10 - 0.2 * (x - 0.7) ** 2]
    zx, zy = find_zenith(marg); assert abs(zx - 0.7) < 0.05 and abs(zy - 10) < 0.01
    # L. shape model: recovers variation, predicts a missing tooth, and audits the DP labelling
    model = fit_shape_model(synthetic_training_shapes(400, 1))
    acc_dp, acc_sh, perr = [], [], []
    tr = synthetic_training_shapes(40, 99)
    for k in range(40):
        sh = tr[k]; wid = template_projected((24.0, 0.7))[1] + rng.normal(0, .3, 10)
        miss = 3                                                              # lateral 12 not detected
        keep = [i for i in range(10) if i != miss]
        D = np.c_[sh[keep, 0] + rng.normal(0, .3, 9), sh[keep, 1] + rng.normal(0, .25, 9), wid[keep]]
        D = np.vstack([D, [sh[miss, 0] + .3, sh[miss, 1] - 4.0, wid[miss]]])   # adversarial blob: right x/width, wrong y
        truth = [LABELS[i] for i in keep] + [None]
        dp_only = label_teeth(D[:, 0], D[:, 2])["assignment"]
        a1 = np.mean([dp_only[i][0] == truth[i] for i in range(10)])
        out = label_with_shape(D, model)
        a2 = np.mean([out["labels"][i] == truth[i] for i in range(10)])
        acc_dp.append(a1); acc_sh.append(a2)
        if "12" in out["missing_predicted_xy"]:
            perr.append(np.hypot(*(np.array(out["missing_predicted_xy"]["12"]) - sh[miss])))
    mdp, msh = float(np.mean(acc_dp)), float(np.mean(acc_sh))
    assert msh >= mdp + 0.05 and msh >= 0.9, (mdp, msh)
    # M/N. end to end
    clean = assess_case(synth_case(rng))
    bad_clean = [f["name"] for f in clean["findings"] if f["status"] == "outside"]
    assert len(bad_clean) <= 2, bad_clean
    B = lambda r: r["ctx"]["findings"]
    r1 = assess_case(synth_case(rng, mid=3.0));       assert B(r1)["midline_deviation"]["status"] == "outside"
    r2 = assess_case(synth_case(rng, cant_deg=3.0));  assert B(r2)["incisal_plane_cant"]["status"] == "outside"
    r3 = assess_case(synth_case(rng, lat_zen_up=1.5))
    assert B(r3)["hlh_lateral_12"]["status"] == "outside" and any("lateral zenith" in p["action"] for p in r3["plan"])
    r4 = assess_case(synth_case(rng, zen_drop=2.5))
    assert B(r4)["central_wl"]["status"] == "outside" and any(p["step"].startswith("3") for p in r4["plan"])
    low = synth_case(rng); low["scale_sources"] = []
    assert assess_case(low)["status"] == "INSUFFICIENT_VISUAL_EVIDENCE"
    if verbose:
        print(f"L labelling accuracy, adversarial blob: x/width-only DP {mdp:.2f} -> with Kendall audit {msh:.2f}; "
              f"missing-tooth position error {np.mean(perr):.2f} mm")
        print(f"M clean case: score {clean['score']['score']:.2f}, flagged outside: {bad_clean}")
        print("N defects detected (midline, cant, HLH, short centrals) and gated. Self-test passed.\n")
        print(report(r4))


if __name__ == "__main__":
    selftest()
