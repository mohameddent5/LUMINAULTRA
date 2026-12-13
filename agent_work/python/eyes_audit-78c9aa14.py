"""EYES AUDIT (EXP): single extra file. After the teeth are found, check them like a second dentist, name them,
clean the incisal line, draw them as an arch under constraints, and say which drawings can be trusted.

  A1 assign_teeth        : FDI number, class and cell for every detected upper tooth (mirroring handled explicitly).
  A2 audit_detection     : width-pattern, left/right symmetry, unsupported edges and incisal-line outliers
                           -> list of issues with severity (info / warn / error). Detects merged or split teeth.
  A3 clean_incisal_edge  : robust smooth-arc fit of the incisal line; replaces only outlier columns.
  A4 draw_arch           : outlines for all templated teeth (U1 to U3 each side) with neighbour-overlap checks and a
                           per-tooth verdict. Premolars/molars and the lower arch are NOT drawn (no template).
  A5 to_svg              : debug picture: outlines, FDI labels, boundaries (dashed = prior_only), lip polygon.

STATUS: EXP. Own constructions, verified on SYNTHETIC renders only (tests/test_eyes_audit.py). Width ratios come from
the textbook-derived table in morphology._DIM (secondary source); tolerances are ASM.
"""
from __future__ import annotations
import copy, math
import numpy as np
from PIL import Image, ImageDraw

from . import eyes as E, morphology as M

# expected width relative to the central incisor, position 1..3 (from the secondary textbook table)
_REL = {1: 1.0, 2: M._DIM["U2"][0] / M._DIM["U1"][0], 3: M._DIM["U3"][0] / M._DIM["U1"][0]}
_CLS = {1: "U1", 2: "U2", 3: "U3"}
WARN_RATIO = 1.4      # ASM
ERR_RATIO = 1.8       # ASM
ASYM_RATIO = 1.35     # ASM


# ---------------------------------------------------------------------------------------------
# A1
# ---------------------------------------------------------------------------------------------
def assign_teeth(res, mirrored: bool = False):
    """Teeth of the upper arch from the ALG-26 boundaries. `mirrored=False`: the photo shows the patient as a viewer
    sees them (patient's right on the image LEFT), so image-left teeth are quadrant 1 (11, 12, ...). Selfie-style
    mirrored previews: pass mirrored=True. Returns a list of dicts ordered left to right in the image."""
    up = res.get("upper") or {}
    if not up.get("ok"): return []
    b = up["bounds"]; sup = up["support"]
    mid = [i for i, s in enumerate(sup) if s == "midline"]
    if not mid: return []
    m = mid[0]; teeth = []
    for i in range(len(b) - 1):
        left_of_mid = i < m
        pos = (m - i) if left_of_mid else (i - m + 1)
        quadrant = (1 if left_of_mid else 2)
        if mirrored: quadrant = 3 - quadrant
        xl, xr = b[i], b[i + 1]
        x_mesial = xr if left_of_mid else xl; x_distal = xl if left_of_mid else xr
        teeth.append(dict(fdi=10 * quadrant + pos, pos=pos, quadrant=quadrant, x_left=xl, x_right=xr,
                          x_mesial=x_mesial, x_distal=x_distal, width_px=xr - xl,
                          support=(sup[i], sup[i + 1]), truncated=("end" in (sup[i], sup[i + 1]) and pos >= 3),
                          cls=_CLS.get(pos)))
    return teeth


# ---------------------------------------------------------------------------------------------
# A3 (used by A2)
# ---------------------------------------------------------------------------------------------
def _robust_arc(x, y, deg=4, iters=8):
    xs = (x - x.mean()) / (np.ptp(x) / 2 + 1e-9); w = np.ones_like(y)
    for _ in range(iters):
        c = np.polyfit(xs, y, deg, w=w)
        r = y - np.polyval(c, xs); s = np.median(np.abs(r)) * 1.4826 + 1e-6
        a = np.abs(r) / (1.5 * s); w = np.where(a <= 1, 1.0, 1.0 / a)
    return lambda xx: np.polyval(c, (xx - x.mean()) / (np.ptp(x) / 2 + 1e-9)), r, s


def incisal_outliers(res, k: float = 3.0, min_px: float = 2.0):
    """Columns whose incisal edge is far from the smooth arc. A real incisal line is a smooth smile arc plus per-tooth
    steps (edge wear, a short tooth); the arc fit is degree 4 so tooth-to-tooth steps of normal size survive."""
    inc = res["columns"]["inc_u"]; xs = np.where(~np.isnan(inc))[0]
    if len(xs) < 30: return np.array([], int), None
    f, r, s = _robust_arc(xs.astype(float), inc[xs])
    thr = max(k * s, min_px)
    return xs[np.abs(r) > thr], f


def clean_incisal_edge(res, k: float = 3.0, min_px: float = 2.0):
    """Returns (new_res, n_replaced). Only outlier columns are replaced by the arc; the input is not modified."""
    bad, f = incisal_outliers(res, k, min_px)
    new = copy.copy(res); cols = dict(res["columns"]); inc = cols["inc_u"].copy()
    if len(bad): inc[bad] = f(bad.astype(float))
    cols["inc_u"] = inc; new["columns"] = cols
    return new, int(len(bad))


# ---------------------------------------------------------------------------------------------
# A2
# ---------------------------------------------------------------------------------------------
def audit_detection(res, teeth=None, mirrored: bool = False):
    teeth = teeth if teeth is not None else assign_teeth(res, mirrored)
    issues = []
    add = lambda sev, code, msg, **kw: issues.append(dict(severity=sev, code=code, message=msg, **kw))
    if not teeth:
        add("error", "no_teeth", "No tooth boundaries were produced."); return dict(issues=issues, ok=False)
    # width pattern against the central incisors
    cents = [t["width_px"] for t in teeth if t["pos"] == 1]
    if cents:
        w1 = float(np.mean(cents))
        for t in teeth:
            if t["pos"] in _REL and not t["truncated"]:
                ratio = t["width_px"] / (w1 * _REL[t["pos"]]); dev = max(ratio, 1 / ratio)
                if dev > ERR_RATIO: add("error", "width_implausible", f"Tooth {t['fdi']} is {ratio:.2f}x the expected width: a merged or split tooth.", fdi=t["fdi"])
                elif dev > WARN_RATIO: add("warn", "width_unusual", f"Tooth {t['fdi']} is {ratio:.2f}x the expected width.", fdi=t["fdi"])
    # left/right symmetry by position
    by = {}
    for t in teeth: by.setdefault(t["pos"], []).append(t)
    for pos, ts in by.items():
        if len(ts) == 2 and not any(t["truncated"] for t in ts):
            r = max(ts[0]["width_px"], ts[1]["width_px"]) / min(ts[0]["width_px"], ts[1]["width_px"])
            if r > ASYM_RATIO: add("warn", "asymmetry", f"Position {pos}: left/right widths differ by {r:.2f}x (perspective, yaw, or a detection error).", pos=pos)
    # supports
    for t in teeth:
        if "prior_only" in t["support"]:
            add("info", "edge_unsupported", f"Tooth {t['fdi']}: an edge was placed by the width prior, no valley seen.", fdi=t["fdi"])
        if t["truncated"]: add("info", "truncated", f"Tooth {t['fdi']} is cut by the corridor/lip: width is a lower bound.", fdi=t["fdi"])
    if res["upper"].get("scale_ambiguous"):
        add("warn", "scale_ambiguous", "Two tooth-size scales fit almost equally well; the tooth count may be off.")
    # incisal line
    bad, _ = incisal_outliers(res)
    if len(bad): add("warn", "incisal_outliers", f"{len(bad)} columns of the incisal edge are off the smooth arc.", columns=bad[:30].tolist())
    sep = E.arch_separation_report(res)
    if not sep["ok"]: add("error", "arch_overlap", f"Upper edge is below the lower edge in {sep['n_violating_columns']} columns.")
    return dict(issues=issues, ok=not any(i["severity"] == "error" for i in issues))


# ---------------------------------------------------------------------------------------------
# A4
# ---------------------------------------------------------------------------------------------
def _mask(shape, poly):
    im = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(im).polygon([tuple(map(float, p)) for p in poly], fill=1)
    return np.asarray(im, bool)


def draw_arch(res, teeth=None, mirrored: bool = False, max_overlap: float = 0.05):
    """Outline for every upper tooth that has a template (U1..U3). Uses the cleaned incisal edge. Each item carries
    the fit verdict; neighbours are checked for overlap. Never draws what ALG-27 refused to draw."""
    teeth = teeth if teeth is not None else assign_teeth(res, mirrored)
    clean, n_fixed = clean_incisal_edge(res)
    H, W = res["states"].shape; items = []
    for t in teeth:
        if t["cls"] is None:
            items.append(dict(fdi=t["fdi"], outline=None, ok=False, notes=["no_template_for_this_position"], iou=None)); continue
        f = E.fit_outline(clean, t["x_mesial"], t["x_distal"], t["cls"])
        notes = list(f.get("notes", [])) + (["truncated_cell"] if t["truncated"] else []) + [f"edge_{s}" for s in t["support"] if s == "prior_only"]
        items.append(dict(fdi=t["fdi"], outline=f.get("outline"), ok=bool(f.get("ok")), iou=f.get("iou"), notes=notes,
                          crown_height=f.get("crown_height")))
    for i in items:
        i["trust"] = ("rejected" if (not i["ok"]) else "caveat" if any(n.startswith(("top_edge", "cervical", "truncated", "edge_")) for n in i["notes"]) else "full")
    # neighbour overlap
    masks = {i["fdi"]: _mask((H, W), i["outline"]) for i in items if i["outline"] is not None}
    ordered = sorted(teeth, key=lambda t: t["x_left"]); overlaps = []
    for a, b in zip(ordered[:-1], ordered[1:]):
        if a["fdi"] in masks and b["fdi"] in masks:
            inter = (masks[a["fdi"]] & masks[b["fdi"]]).sum(); small = max(min(masks[a["fdi"]].sum(), masks[b["fdi"]].sum()), 1)
            fr = float(inter / small)
            if fr > max_overlap:
                overlaps.append((a["fdi"], b["fdi"], fr))
                for i in items:
                    if i["fdi"] in (a["fdi"], b["fdi"]): i["ok"] = False; i["trust"] = "rejected"; i["notes"].append(f"overlaps_neighbour_{fr:.2f}")
    return dict(items=items, overlaps=overlaps, incisal_columns_fixed=n_fixed,
                drawing_ok=all(i["ok"] for i in items if i["outline"] is not None) and not overlaps,
                n_drawn=int(sum(1 for i in items if i["outline"] is not None and i["ok"])))


# ---------------------------------------------------------------------------------------------
# A5
# ---------------------------------------------------------------------------------------------
def to_svg(res, teeth, drawing=None, scale: float = 1.0):
    H, W = res["states"].shape
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W * scale:.0f}" height="{H * scale:.0f}" viewBox="0 0 {W} {H}">',
           f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in res["polygon"])}" fill="none" stroke="#c33" stroke-width="0.8"/>']
    up = res.get("upper") or {}
    if up.get("ok"):
        for x, s in zip(up["bounds"], up["support"]):
            dash = ' stroke-dasharray="3,2"' if s == "prior_only" else ""
            out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="0" y2="{H}" stroke="#39c" stroke-width="0.5"{dash}/>')
    if drawing:
        for it in drawing["items"]:
            if it["outline"] is None: continue
            col = "#2a2" if it["ok"] else "#e80"
            out.append(f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in it["outline"])}" fill="{col}" fill-opacity="0.15" stroke="{col}" stroke-width="1"/>')
    for t in teeth:
        out.append(f'<text x="{(t["x_left"] + t["x_right"]) / 2:.1f}" y="12" font-size="9" text-anchor="middle" fill="#036">{t["fdi"]}</text>')
    out.append("</svg>")
    return "\n".join(out)
