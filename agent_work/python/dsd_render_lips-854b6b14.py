"""DSD_RENDER_LIPS: (1) draw the design on the photo, (2) model how the lips change what the design means.
numpy + scipy only (SVG is plain text). Builds on dsd_clinician.py (use the patched version that exposes
ctx['targets'], ctx['to_px'], ctx['to_mm']).

STATUS: EXPERIMENTAL (EXP). Own constructions; NOT validated on clinical data. ASM = assumed number to be
replaced by calibration. Decision support for a clinician, not a treatment plan.

  1. render_svg      : SVG drawing in PHOTO PIXELS (overlay-ready): IPD line, facial and dental midlines, lip
                       line, current vs target tooth outlines, target smile arc and gingival line, per-tooth
                       edge deltas. Same numbers as the planner (it reads the planner's targets; nothing is
                       re-derived here, so the drawing cannot disagree with the plan).
  2. lip_dynamics    : rest -> smile lip lift, rest incisal display (age/sex window), PREDICTED rest display after
                       the planned edge change (+ the largest lengthening that keeps it in window), and the
                       probability of high / gummy smile across smile intensities (posed vs spontaneous),
                       before and after the plan.
  3. robust_gaps     : edge-to-lower-lip clearance chosen to survive lower-lip movement (vertical shift and
                       curvature change), with an asymmetric loss: covering the edge is worse than a small gap.
  4. run_all         : the whole chain in one call.

Photo-registration assumption (stated, not checked): the rest photo has the same head pose, camera and scale as
the smile photo, so one pixel frame serves both. Jaw opening between photos changes edge height: use the
rest photo's OWN edge measurement (done here).

Run:  python -m dentalkb.dsd_render_lips
"""
from __future__ import annotations
import html
import math
import numpy as np
from scipy.optimize import minimize_scalar

try:
    from .dsd_clinician import finding, SIX, tooth_class, assess_case, report
except ImportError:
    from dsd_clinician import finding, SIX, tooth_class, assess_case, report

# =====================================================================================
# 1. RENDERER
# Tooth outline = superellipse (exponent by tooth class) with a cervical taper, fitted between its two
# interproximal x (apparent, as the camera sees it) and its edge / zenith heights. TARGET outline: the planner's
# edge and zenith targets, width scaled by the planner's width_scale about the tooth centre.
# =====================================================================================

SHAPE_N = {"c": 2.8, "l": 2.3, "k": 2.2}          # ASM, see dsd_extras.tooth_form
TAPER = {"c": 0.82, "l": 0.78, "k": 0.70}          # cervical/incisal width, ASM


def tooth_outline_mm(x_l, x_r, y_edge, y_zen, k, m=72):
    hh = (y_zen - y_edge) / 2
    if hh <= 0 or x_r <= x_l:
        return None
    cx, hw, cy = (x_l + x_r) / 2, (x_r - x_l) / 2, (y_edge + y_zen) / 2
    t = np.linspace(0, 2 * np.pi, m, endpoint=False); n = SHAPE_N[k]
    u = np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / n)
    v = np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / n)
    taper = 1 - (1 - TAPER[k]) * (v + 1) / 2          # 1 at the edge, TAPER at the zenith
    return np.c_[cx + hw * u * taper, cy + hh * v]


def _pts(arr):
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in arr)


def render_svg(res: dict, photo_href: str | None = None, size: tuple | None = None) -> str:
    if res.get("status") != "ok":
        raise ValueError("no design to draw: " + str(res.get("status")))
    ctx = res["ctx"]; case = ctx["case"]; px = ctx["to_px"]; tm, xs, tg = ctx["tm"], ctx["xs"], ctx["targets"]
    P = lambda arr: [px(p) for p in arr]
    el, allp = [], []

    def poly(arr, stroke, w=2, dash=None, fill="none", op=1.0, close=False):
        q = P(arr); allp.extend(q)
        d = f' stroke-dasharray="{dash}"' if dash else ""
        tag = "polygon" if close else "polyline"
        el.append(f'<{tag} points="{_pts(q)}" fill="{fill}" fill-opacity="{op}" stroke="{stroke}" '
                  f'stroke-width="{w}"{d}/>')

    def text(p, s, color="#222", size=18):
        q = px(p); allp.append(q)
        el.append(f'<text x="{q[0]:.1f}" y="{q[1]:.1f}" fill="{color}" font-size="{size}" '
                  f'font-family="sans-serif" text-anchor="middle">{html.escape(s)}</text>')

    # reference guides (already in photo px)
    for key, col, dash in (("pupils", "#c0392b", "10 6"), ("facial_midline", "#c0392b", None),
                           ("dental_midline", "#2980b9", None)):
        pts = case[key]; allp.extend(pts)
        d = f' stroke-dasharray="{dash}"' if dash else ""
        el.append(f'<line x1="{pts[0][0]:.1f}" y1="{pts[0][1]:.1f}" x2="{pts[1][0]:.1f}" y2="{pts[1][1]:.1f}" '
                  f'stroke="{col}" stroke-width="2"{d}/>')
    poly(ctx["lip"], "#8e44ad", 2)                                           # lower-lip border
    order = np.argsort([tm[f]["edge"][0] for f in SIX]); SO = [SIX[i] for i in order]
    tgt_e = np.array([[tm[f]["edge"][0], tg[f]["edge_y"]] for f in SO])
    cur_z = np.array([tm[f]["zenith"] for f in SO])
    tgt_z = np.array([[tm[f]["zenith"][0], tg[f]["zenith_y"]] for f in SO])
    xg = np.linspace(tgt_e[:, 0].min(), tgt_e[:, 0].max(), 40)
    poly(np.c_[xg, np.polyval(np.polyfit(tgt_e[:, 0], tgt_e[:, 1], 2), xg)], "#16a085", 2, "8 5")   # target arc
    poly(cur_z, "#7f8c8d", 2, "4 4"); poly(tgt_z, "#16a085", 2)                                      # gingival line
    for i, f in enumerate(SIX):
        k = tooth_class(f); xl, xr = xs[i], xs[i + 1]; cx = (xl + xr) / 2
        half = (xr - xl) / 2 * tg[f]["width_scale"]
        cur = tooth_outline_mm(xl, xr, tm[f]["edge"][1], tm[f]["zenith"][1], k)
        new = tooth_outline_mm(cx - half, cx + half, tg[f]["edge_y"], tg[f]["zenith_y"], k)
        if cur is not None:
            poly(cur, "#7f8c8d", 2, "5 4", close=True)
        if new is not None:
            poly(new, "#16a085", 3, fill="#16a085", op=0.12, close=True)
        if abs(tg[f]["delta"]) >= 0.3:
            text((cx, tg[f]["edge_y"] - 1.6), f"{f} {tg[f]['delta']:+.1f} mm", "#16a085", 17)
    a = np.array(allp)
    if size:
        vb = f"0 0 {size[0]} {size[1]}"
    else:
        x0, y0 = a.min(0) - 40; x1, y1 = a.max(0) + 40
        vb = f"{x0:.0f} {y0:.0f} {x1 - x0:.0f} {y1 - y0:.0f}"
    img = f'<image href="{html.escape(photo_href)}" x="0" y="0"/>' if photo_href else ""
    legend = ("grey dashed = current | teal = target | purple = lower lip | red = IPD / facial midline | "
              "blue = dental midline. DECISION SUPPORT, not a treatment plan; see the report for uncertainty.")
    vx, vy = [float(t) for t in vb.split()[:2]]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><title>DSD design overlay</title>{img}'
            + "".join(el) + f'<text x="{vx + 10:.0f}" y="{vy + 24:.0f}" font-size="16" font-family="sans-serif" '
            f'fill="#222">{html.escape(legend)}</text></svg>')


# =====================================================================================
# 2. LIP DYNAMICS
# Quantities (mm, y up): lift = upper-lip level at smile - at rest;  rest display = rest upper lip - rest
# incisal edge;  at smile, gingival display gd = lip - zenith and crown fraction = (lip - edge)/(zenith - edge).
# Smile intensity varies (posed vs spontaneous): lip_smile ~ N(measured, sigma_lift^2 + measurement^2); the
# class probabilities integrate over that, so "gummy" is a PROBABILITY not a yes/no.
# Windows (ASM): lip lift 5-9 mm; rest display (F 3.4 / M 1.9 mm at age 30, minus 0.04 mm/yr, +-1 mm);
# smile line: gd >= 3 high-gummy, gd > 0 high, crown fraction >= 0.75 average, else low.
# =====================================================================================

LIFT_IDEAL = (5.0, 9.0)


def rest_display_window(age=None, sex=None):
    if age is None or sex not in ("F", "M"):
        return (1.5, 4.0)
    v = (3.4 if sex == "F" else 1.9) - 0.04 * (age - 30)
    return (max(0.0, v - 1.0), v + 1.0)


def smile_line_class(frac, gd):
    return np.where(gd >= 3.0, "high_gummy", np.where(gd > 0, "high", np.where(frac >= 0.75, "average", "low")))


def _scenario(ul_draw, edge, zen):
    gd = ul_draw - zen; frac = np.clip((ul_draw - edge) / (zen - edge), 0, None)
    cls = smile_line_class(frac, gd)
    return {"gd_median": float(np.median(gd)), "gd_p10_p90": (float(np.percentile(gd, 10)), float(np.percentile(gd, 90))),
            "P_gd_gt_2mm": float(np.mean(gd > 2.0)),
            "class_probs": {c: float(np.mean(cls == c)) for c in ("low", "average", "high", "high_gummy")}}


def lip_dynamics(res: dict, rest: dict, age=None, sex=None, sigma_lift: float = 1.0, n_mc: int = 4000, seed: int = 0):
    ctx, sd, tg, tm = res["ctx"], res["sd_mm"], res["ctx"]["targets"], res["ctx"]["tm"]
    to_mm, x0 = ctx["to_mm"], ctx["ref_px_x"]
    rest_ul = to_mm((x0, rest["upper_lip_y_px"]))[1]; rest_edge = to_mm((x0, rest["edge_11_y_px"]))[1]
    ul_s = ctx["ul_y"]; win = rest_display_window(age, sex)
    disp = rest_ul - rest_edge; d_c = float(np.mean([tg["11"]["delta"], tg["21"]["delta"]]))
    F = [finding("lip_lift", ul_s - rest_ul, sd * 1.4, LIFT_IDEAL, "mm", note="smile minus rest; photos assumed registered"),
         finding("incisal_display_rest", disp, sd * 1.4, win, "mm"),
         finding("incisal_display_rest_after_plan", disp + d_c, sd * 1.4, win, "mm", "INFERRED",
                 note=f"after the planned central edge change {d_c:+.1f} mm")]
    warn = []
    if disp + d_c > win[1]:
        warn.append(f"planned central lengthening {d_c:+.1f} mm raises rest display to {disp + d_c:.1f} mm "
                    f"(window {win[0]:.1f}-{win[1]:.1f}); limit lengthening to about {max(0.0, win[1] - disp):.1f} mm "
                    "or accept more tooth show at rest")
    if disp + d_c < win[0]:
        warn.append(f"planned change leaves rest display {disp + d_c:.1f} mm (< {win[0]:.1f}): teeth hidden at rest")
    rng = np.random.default_rng(seed)
    ul_draw = ul_s + rng.normal(0, math.hypot(sigma_lift, 1.3 * sd), n_mc)
    edge_c = np.mean([tm[f]["edge"][1] for f in ("11", "21")]); zen_c = np.mean([tm[f]["zenith"][1] for f in ("11", "21")])
    edge_t = np.mean([tg[f]["edge_y"] for f in ("11", "21")]); zen_t = np.mean([tg[f]["zenith_y"] for f in ("11", "21")])
    sc = {"current": _scenario(ul_draw, edge_c, zen_c), "after_plan": _scenario(ul_draw, edge_t, zen_t)}
    if sc["after_plan"]["P_gd_gt_2mm"] > 0.3:
        warn.append(f"P(gingival display > 2 mm) = {sc['after_plan']['P_gd_gt_2mm']:.2f} across smile intensities: "
                    "gummy-smile work-up before committing")
    return {"findings": F, "scenarios": sc, "warnings": warn, "rest_window": win}


# =====================================================================================
# 3. ROBUST EDGE-TO-LIP CLEARANCE
# Lower-lip posture varies with smile intensity: lip(x) = fit(x) + e_v + (kappa - 1) a x^2,
# e_v ~ N(0, sig_v), kappa ~ N(1, sig_c) (ASM).  Clearance gap = g - e(x) for an edge placed at fit(x) + g.
# Choose g minimising E[c_cov * overlap + c_gap * excess over window top]; the lip covering an edge costs more
# than a hair of gap (c_cov = 2 c_gap, ASM).  Reports P(gap in window) at the optimum and at the planner's gap.
# =====================================================================================

def robust_gaps(res: dict, sig_v: float = 0.8, sig_c: float = 0.15, window=(0.0, 1.5), c_cov: float = 2.0,
                c_gap: float = 1.0, planner_gap: float = 0.5, n_mc: int = 4000, seed: int = 0) -> dict:
    ctx = res["ctx"]; lip, tm = ctx["lip"], ctx["tm"]
    pl = np.polyfit(lip[:, 0], lip[:, 1], 2); a = pl[0]
    rng = np.random.default_rng(seed); ev = rng.normal(0, sig_v, n_mc); kap = rng.normal(1, sig_c, n_mc) - 1
    out = {}
    for f in SIX:
        x = tm[f]["edge"][0]; eps = ev + kap * a * x ** 2
        L = lambda g: float(np.mean(c_cov * np.maximum(0, -(g - eps)) + c_gap * np.maximum(0, (g - eps) - window[1])))
        g = float(minimize_scalar(L, bounds=(window[0] - 3, window[1] + 3), method="bounded").x)
        P = lambda g_: float(np.mean(((g_ - eps) >= window[0]) & ((g_ - eps) <= window[1])))
        out[f] = {"g_star": g, "edge_y_robust": float(np.polyval(pl, x) + g), "p_ok_at_g_star": P(g),
                  "p_ok_at_planner_gap": P(planner_gap), "loss_gain": L(planner_gap) - L(g),
                  "lip_sd_at_x": float(eps.std())}
    return out


# =====================================================================================
# 4. ONE CALL
# =====================================================================================

def run_all(case: dict, rest: dict | None = None, age=None, sex=None, photo_href=None, size=None) -> dict:
    res = assess_case(case)
    if res["status"] != "ok":
        return {"status": res["status"], "reason": res.get("reason"), "text": report(res)}
    out = {"status": "ok", "assessment": res, "svg": render_svg(res, photo_href, size), "robust": robust_gaps(res)}
    lines = [report(res)]
    if rest:
        out["lips"] = lip_dynamics(res, rest, age, sex)
        lines.append("LIP DYNAMICS")
        for f in out["lips"]["findings"]:
            lines.append(f"- {f['name']}: {f['value']:+.2f}±{f['sd']:.2f} {f['unit']} (ideal {tuple(round(v, 1) for v in f['ideal'])}) "
                         f"P={f['p_ok']:.2f} {f['status']}")
        for k, v in out["lips"]["scenarios"].items():
            lines.append(f"  {k}: P(gd>2mm)={v['P_gd_gt_2mm']:.2f} classes={ {c: round(p, 2) for c, p in v['class_probs'].items()} }")
        lines += [f"  ! {w}" for w in out["lips"]["warnings"]]
    else:
        lines.append("LIP DYNAMICS: INSUFFICIENT_VISUAL_EVIDENCE (no rest photo measurements supplied)")
    gaps = out["robust"]
    lines.append("ROBUST CLEARANCE g* (mm): " + ", ".join(f"{f}:{gaps[f]['g_star']:.2f}" for f in SIX))
    out["text"] = "\n".join(lines)
    return out


# =====================================================================================
# SELF-TEST (simulation; checks logic and geometry, not clinical validity)
# =====================================================================================

def selftest(verbose: bool = True) -> None:
    import xml.etree.ElementTree as ET
    try:
        from .dsd_clinician import synth_case
    except ImportError:
        from dsd_clinician import synth_case
    rng = np.random.default_rng(3)
    # coordinate round trip: the drawing and the measurements share one frame
    res = assess_case(synth_case(rng)); ctx = res["ctx"]
    for _ in range(20):
        p = rng.uniform(-20, 20, 2); q = ctx["to_mm"](ctx["to_px"](p))
        assert np.allclose(p, q, atol=1e-6), (p, q)
    # renderer: valid XML, 6 current + 6 target outlines, guides, optional photo, only finite coordinates
    r_cant = assess_case(synth_case(rng, cant_deg=3.0))
    svg = render_svg(r_cant, photo_href="photo.jpg")
    root = ET.fromstring(svg); ns = "{http://www.w3.org/2000/svg}"
    assert len(root.findall(f"{ns}polygon")) == 12 and len(root.findall(f"{ns}image")) == 1
    assert any("mm" in (t.text or "") for t in root.findall(f"{ns}text")[:-1])          # delta labels present
    assert "nan" not in svg and "inf" not in svg.lower().replace("information", "")
    for g in ("targets",):
        assert set(r_cant["ctx"][g]) == set(SIX)
    # drawn target heights equal the planner's targets (round trip through px)
    f = "13"; tgt = r_cant["ctx"]["targets"][f]["edge_y"]
    assert abs(ctx["to_mm"](ctx["to_px"]((r_cant["ctx"]["tm"][f]["edge"][0], tgt)))[1] - tgt) < 1e-6
    # lip dynamics on a constructed rest photo (rest display 3.5 mm, lift ~8 mm)
    case = synth_case(rng); res = assess_case(case); ctx = res["ctx"]
    ec = np.mean([ctx["tm"][f]["edge"][1] for f in ("11", "21")])
    rest = {"upper_lip_y_px": ctx["to_px"]((0, ec + 3.5))[1], "edge_11_y_px": ctx["to_px"]((0, ec))[1]}
    ld = lip_dynamics(res, rest)
    B = {f["name"]: f for f in ld["findings"]}
    assert abs(B["lip_lift"]["value"] - 8.25) < 0.2 and B["lip_lift"]["status"] == "within"
    assert abs(B["incisal_display_rest"]["value"] - 3.5) < 0.2 and B["incisal_display_rest"]["status"] == "within"
    assert not ld["warnings"], ld["warnings"]
    res["ctx"]["targets"]["11"]["delta"] = res["ctx"]["targets"]["21"]["delta"] = 3.0      # force a big lengthening
    ld2 = lip_dynamics(res, rest); assert any("limit lengthening" in w for w in ld2["warnings"])
    # gingival scenarios: apical gingival move lowers P(gummy)
    rs = assess_case(synth_case(rng, zen_drop=2.5)); cs = rs["ctx"]
    ecs = np.mean([cs["tm"][f]["edge"][1] for f in ("11", "21")])
    rest_s = {"upper_lip_y_px": cs["to_px"]((0, ecs + 3.5))[1], "edge_11_y_px": cs["to_px"]((0, ecs))[1]}
    sc = lip_dynamics(rs, rest_s, sigma_lift=1.2)["scenarios"]
    assert sc["after_plan"]["P_gd_gt_2mm"] < sc["current"]["P_gd_gt_2mm"]
    assert abs(sum(sc["current"]["class_probs"].values()) - 1) < 1e-9
    assert rest_display_window(60, "F")[1] < rest_display_window(25, "F")[1]
    # robust clearance: canines face more lip uncertainty than centrals; optimum beats the fixed gap
    rg = robust_gaps(res)
    assert rg["13"]["lip_sd_at_x"] > rg["11"]["lip_sd_at_x"]
    assert all(rg[f]["loss_gain"] >= -1e-9 for f in SIX) and rg["11"]["g_star"] > 0.5
    # one call, with and without the rest photo
    full = run_all(case, rest, age=35, sex="F"); assert full["status"] == "ok" and "LIP DYNAMICS" in full["text"]
    no_rest = run_all(case); assert "INSUFFICIENT_VISUAL_EVIDENCE" in no_rest["text"]
    bad = case.copy(); bad["scale_sources"] = []; assert run_all(bad)["status"] == "INSUFFICIENT_VISUAL_EVIDENCE"
    if verbose:
        open("example_design.svg", "w").write(render_svg(r_cant))
        print(f"renderer ok (wrote example_design.svg, {len(svg)} bytes); lip model ok; robust g* at 11 = "
              f"{rg['11']['g_star']:.2f} mm, at 13 = {rg['13']['g_star']:.2f} mm (planner uses 0.50)")
        print("Self-test passed.\n"); print(full["text"])


if __name__ == "__main__":
    selftest()
