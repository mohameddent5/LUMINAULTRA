"""The chain behind the seam: build the contour API v1 response from one photograph.

The contract is docs/contour-api-v1.md and shared/contour-api.v1.json. Nothing here decides how a
number is measured; it reads the chain's own row set (final_inv.run_image) and shapes it into the
response. Millimetres exist only when the caller hands in a labelled calibration.
"""
import sys, os, json, uuid, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import final_inv as FI

API_VERSION = "1.0.0"
TOL_MM = 0.5
TOL_BASIS = ("half a millimetre between the two central incisors' incisal edges, the difference "
             "usually taken as imperceptible; a stated assumption, not a measurement")

def engine():
    commit = None
    try:
        commit = subprocess.run(["git", "-C", os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                                 "rev-parse", "--short", "HEAD"], capture_output=True, text=True, timeout=5).stdout.strip() or None
    except Exception:
        pass
    return {"kind": "chain", "name": "final_inv", "version": "1.0.0", "commit": commit}

def _contour(x0, x1, curve, inc):
    pts = []
    if not curve or not inc or len(curve) != len(inc):
        return None
    for x, y in zip(range(x0, x1 + 1), curve):
        if y is not None: pts.append([x, y])
    for x, y in zip(range(x1, x0 - 1, -1), list(inc)[::-1]):
        if y is not None: pts.append([x, y])
    if len(pts) < 4: return None
    pts.append(list(pts[0]))
    return pts

def _height_at(x0, curve, inc):
    """the tallest point of the margin, which is where a crown height is read"""
    best = None
    if not curve or not inc or len(curve) != len(inc): return None
    for j, (y, i) in enumerate(zip(curve, inc)):
        if y is None or i is None: continue
        h = abs(i - y)
        if best is None or h > best[0]: best = (h, x0 + j, y, i)
    return best

def analyze(im, mmpp=None, plate=None):
    r = FI.run_image(im, plate=plate, mmpp=mmpp, errpx=None, allow_scale_fallback=False)
    teeth, excluded, flags_all = [], [], []
    if r.get("note"):
        return {
            "api_version": API_VERSION, "request_id": "req_" + uuid.uuid4().hex[:16], "engine": engine(),
            "image": {"width": im.size[0], "height": im.size[1]},
            "calibration": {"mm_per_px": mmpp, "source": "labelled" if mmpp else "none", "plate": plate},
            "teeth": [], "pairs": [], "excluded": [], "unmeasured": [{"name": "any tooth", "reason": r["note"]}],
            "notes": ["nothing was measured on this photograph: " + r["note"]],
        }
    for k, t in enumerate(r["teeth"]):
        if "excluded" in t:
            excluded.append({"span_px": [t["x0"], t["x1"]], "reason": t["excluded"]}); continue
        if "w_px" not in t: continue
        x0, x1 = t["x0"], t["x1"]
        curve, inc = t.get("margin_curve"), t.get("incisal")
        ms = t.get("margin_src") or {}
        top = _height_at(x0, curve, inc)
        flags = list(t.get("flags") or [])
        flags_all += flags
        teeth.append({
            "id": "t%d" % (k + 1),
            "arch": r.get("arch") or "unknown",
            "span_px": [x0, x1],
            "width_px": t["w_px"],
            "width_mm": t.get("w_mm"),
            "class": {"value": t["cls"], "basis": "nearest paper apparent width, then the width ladder",
                      "paper_width_mm": t.get("paper_w")},
            "contour": _contour(x0, x1, curve, inc),
            "margin": {
                "curve": [[x0 + j, y] for j, y in enumerate(curve)] if curve else [],
                "columns": {"measured": ms.get("measured", 0), "mirrored": ms.get("mirrored", 0), "paper": ms.get("none", 0)},
                "zenith_frac_from_distal": 0.375,
                "exponent": (t.get("margin_final") or {}).get("p"),
                "residual_px": (t.get("margin_final") or {}).get("resid_px"),
                "source": "measured on this tooth, then the partner across the midline scaled by the pair width ratio, then the paper scallop",
            },
            "height": {
                "primary_mm": t.get("contig_mm"),
                "primary_basis": "median of the per-column margin height over the columns that carry a measurement" if mmpp else "no labelled calibration on this photograph, so no millimetres",
                "cross_check_mm": t.get("derived_mm"),
                "cross_check_basis": "width x paper height/width ratio, paper spread and contact error in quadrature",
                "spread_mm": t.get("spread_mm"),
                "diff_mm": None if t.get("contig_mm") is None or t.get("derived_mm") is None else round(t["contig_mm"] - t["derived_mm"], 2),
                "flagged": bool(abs((t.get("contig_mm") or 0) - (t.get("derived_mm") or 0)) > (t.get("spread_mm") or 0)) if t.get("contig_mm") is not None else True,
                "height_px": None if top is None else round(top[0], 1),
                "at_px": None if top is None else [top[1], top[3], top[2]],
            },
            "flags": flags,
        })
    pairs = []
    for a, b in zip(teeth, teeth[1:]):
        if a["span_px"][1] != b["span_px"][0]: continue
        ga, gb = a["height"]["primary_mm"], b["height"]["primary_mm"]
        if ga is None or gb is None:
            pairs.append({"teeth": [a["id"], b["id"]], "gap_mm": None, "verdict": "unmeasured",
                          "expected": "a near mirror pair should read a near mirror height",
                          "proposal": None, "tolerance_mm": TOL_MM, "tolerance_basis": TOL_BASIS})
            continue
        gap = round(abs(ga - gb), 2)
        short = a if ga < gb else b
        verdict = "disagrees" if gap > TOL_MM else "match"
        pairs.append({
            "teeth": [a["id"], b["id"]], "gap_mm": gap,
            "expected": "a near mirror pair should read a near mirror height",
            "verdict": verdict,
            "tolerance_mm": TOL_MM, "tolerance_basis": TOL_BASIS,
            "proposal": ({"tooth": short["id"], "delta_mm": round(gap / 2.0, 2), "direction": "increase",
                          "basis": "split the gap evenly: the shorter tooth is the one the photograph reads short, so half of the gap on each side brings the pair together"} if verdict == "disagrees" else None),
        })
    unmeasured = []
    if teeth and all(t["flags"] and any("specular unmeasured" in f for f in t["flags"]) for t in teeth):
        unmeasured.append({"name": "specular height", "reason": "gloss covers too few columns to measure a per-tooth height"})
    if any("texture" in f for f in flags_all):
        unmeasured.append({"name": "texture height", "reason": "texture runs short of the paper cross-check on this photograph, recorded as a negative and not used"})
    return {
        "api_version": API_VERSION, "request_id": "req_" + uuid.uuid4().hex[:16], "engine": engine(),
        "image": {"width": im.size[0], "height": im.size[1]},
        "calibration": {"mm_per_px": mmpp, "source": "labelled" if mmpp else "none", "plate": plate},
        "teeth": teeth, "pairs": pairs, "excluded": excluded, "unmeasured": unmeasured,
        "notes": ["the top edge is the cervical margin, about a millimetre apical to the free gingival margin, not a measured gum line"],
    }

if __name__ == "__main__":
    from contact_finder import photo_for
    p = sys.argv[1] if len(sys.argv) > 1 else "c4278a6f"
    im = Image.open("/downloads/" + photo_for(p)).convert("RGB")
    mm = float(FI.G[p]["mm_per_px_from_central"]) if p in FI.G else None
    print(json.dumps(analyze(im, mmpp=mm, plate=p), indent=1)[:4000])
