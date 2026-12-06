"""The chain behind the seam: build the contour API v1 response from one photograph.

The contract is docs/contour-api-v1.md and shared/contour-api.v1.json. Nothing here decides how a
number is measured; it reads the chain's own row set (final_inv.run_image) and shapes it into the
response. Millimetres exist only when a calibration is handed in, and the calibration says whether it
is labelled or paper-anchored.
"""
import sys, os, json, uuid, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import final_inv as FI
import ladder as LD
import proposal as PR

API_VERSION = "1.2.1"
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

def _calib(mmpp, plate, source, basis):
    if mmpp is None:
        return {"mm_per_px": None, "source": "none", "basis": "no calibration on this photograph", "plate": plate}
    if basis is None:
        basis = ("paper crown width divided by the measured pixel span of the widest tooth: the proportions and "
                 "the left-right difference are measured, the absolute millimetres are paper millimetres until a "
                 "known-size object is in the frame")
    return {"mm_per_px": mmpp, "source": source or "inferred", "basis": basis, "plate": plate}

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

def _role(r, teeth):
    """What this photograph can serve, said the way you would say it across a chair."""
    arch_known = bool(r.get("arch_known"))
    if not teeth:
        cov = float(r.get("enamel_cov") or 0.0)
        if cov > 0.15:
            return ("none",
                    "This is a photograph of a face, not of a mouth: at this distance the teeth are too small for me to place the embrasures between them, and I would rather say that than guess.",
                    [{"missing": "a close-up: the teeth fill too little of the frame to find the contacts between them",
                      "what_to_do": "Move in until the front teeth fill the frame, keep the camera square on, and lift the lip clear of the gum so the gum line is in the picture."}])
        return ("none",
                "I cannot find a tooth in this photograph, so there is nothing to measure and nothing to draw.",
                [{"missing": "teeth large enough to place the embrasures",
                  "what_to_do": "Take it closer, with the mouth filling the frame and the teeth in focus."}])
    if not arch_known:
        return ("design",
                "This photograph is usable for design. It is not usable for measurement: I cannot tell whether this is the upper or the lower arch, and a margin drawn the wrong way round is worse than no margin.",
                [{"missing": "the arch, and with it the direction of the margin",
                  "what_to_do": "Shoot the smile square on with the upper teeth and the lip line both in frame, or send a retracted view where the incisal edge is clearly the near edge."}])
    refused = [t for t in teeth if (t.get("height") or {}).get("available") is False]
    if teeth and len(refused) == len(teeth) and all((t["height"].get("refusal") or {}).get("evidence", {}).get("reason") == "material_at_margin" for t in refused):
        return ("design",
                "This photograph is usable for design. It is not usable for measurement: the cervical third of the tooth in it is not enamel, so the crown height cannot be read there, and a height taken from the enamel that is left would be short.",
                [{"missing": "enamel at the cervical third: caries, old restorative material or heavy calculus covers it",
                  "what_to_do": "clean the tooth and shoot again, or send a view with a different tooth measurable; a filled or heavily stained tooth is a design reference, not a height measurement"}])
    if all(t["height"]["height_px"] is None and t["height"]["primary_mm"] is None for t in teeth):
        return ("design",
                "This photograph is usable for design. It is not usable for measurement: the cervical margin is not in the frame, so what is photographed is a smile and not a crown.",
                [{"missing": "the cervical margin",
                  "what_to_do": "Shoot again with the lip lifted clear of the gum, so the gum line and the incisal edge are both visible on the same tooth."}])
    return ("measure",
            "This photograph can be measured: the arch is readable and at least one tooth has its cervical margin and its incisal edge in the frame.", [])

LOCATE_RULE = ("perceived ratios (golden proportion): a photographic rule, how widths appear in a "
               "two-dimensional projection. It is what places a contact in a photograph.")
SIZE_RULE = ("anatomical ratios (crown table): real mesiodistal width. It is what the millimetre "
             "cross-check and the height ratio are read against.")


def _height_words(ref):
    """Why a crown height is not reported, in the words you would use across a chair."""
    if ref.get("reason") == "material_at_margin":
        return ("non-enamel material across the cervical third of this tooth: caries, old restorative material or "
                "heavy calculus. The enamel run stops there, so the top edge of the crown is not in the picture as "
                "enamel, and a height read from the enamel that is left would be short",
                "clean the tooth and shoot again, or measure a different tooth in the same view; on a filled or "
                "heavily stained tooth the crown height cannot be read from a photograph like this one")
    return ("no column of this tooth carries a margin reading",
            "lift the lip clear of the gum so the gum line and the incisal edge of the same tooth are both in frame")


def _side_sentence(side, ts):
    """One line per side, in the words you would use across a chair."""
    if not ts:
        return "%s: nothing to walk, no contact to start from" % side
    bits = []
    for t in ts:
        if t["status"] == "confirmed":
            bits.append("%s confirmed at %s px, %s of the central's apparent width%s" % (
                t["name"], t["width_px"], t["measured_frac_of_central"],
                (", crown height %s mm" % t["height"]["primary_mm"]) if t.get("height", {}).get("primary_mm") else ""))
        elif t["status"] == "not_in_frame":
            bits.append("%s not in the photograph" % t["name"])
        elif t["status"] == "not_reached":
            if bits:
                bits[-1] += ", so the %s was not searched (it is measured from the tooth before it)" % t["name"]
            else:
                bits.append("%s not searched" % t["name"])
        else:
            bits.append("%s present but unmeasured" % t["name"])
    return "%s: %s" % (side, "; ".join(bits))


def _ladder_block(lad, mmpp):
    """The ladder as the interface carries it: a confirmed tooth with its provenance, or a named refusal."""
    per = lad.get("perceived") or {}
    ana = lad.get("anatomical") or {}
    if not per.get("anchor"):
        return {"available": False, "reason": (per.get("notes") or ["no central pair to anchor on"])[0],
                "locate_rule": LOCATE_RULE, "size_rule": SIZE_RULE}
    a = per["anchor"]
    sides, cross = [], []
    for side in ("left", "right"):
        ts = []
        for t in (per.get("sides", {}).get(side) or []):
            e = {"name": t["tooth"], "status": t["status"], "predicted_px": t.get("predicted_px")}
            if t["status"] == "confirmed":
                h = t.get("height") or {}
                e.update({"span_px": t["span_px"], "width_px": t["width_px"],
                          "width_mm": t.get("width_mm") if mmpp else None,
                          "offset_px": t["offset_px"], "offset_frac_of_central": t["offset_frac"],
                          "measured_frac_of_central": t["measured_frac"],
                          "provenance": t["provenance"], "margin_drawn": False,
                          "margin_note": ("no margin is drawn on a recovered tooth: an unfinished margin is worse "
                                          "than none"),
                          "margin_attempt": t.get("margin_attempt")})
                if "h_over_w" in h:
                    e["height"] = {"primary_px": h["h_px"], "primary_mm": h.get("h_mm") if mmpp else None,
                                   "measured_h_over_w": h["h_over_w"], "paper_h_over_w": h["paper_h_over_w"],
                                   "paper_h_mm": h["paper_h_mm"], "sd_from_paper": h["sd_from_paper"],
                                   "within_paper_spread": (h["sd_from_paper"] is not None and abs(h["sd_from_paper"]) <= 1.0),
                                   "basis": ("contiguous enamel run over the recovered span, the same function the "
                                             "centrals use; a projected height, not a mesiodistal one")}
                else:
                    e["height"] = {"note": h.get("note", "height unmeasured")}
                at = next((x for x in (ana.get("sides", {}).get(side) or [])
                           if x["tooth"] == t["tooth"]), None)
                if at is None:
                    cross.append({"name": t["tooth"], "side": side, "anatomical": "not run"})
                elif at["status"] == "confirmed":
                    cross.append({"name": t["tooth"], "side": side, "anatomical": "confirmed",
                                  "anatomical_offset_frac_of_central": at["offset_frac"],
                                  "note": ("the anatomical ratio places this contact %s of a tooth width from where "
                                           "the photograph shows it" % at["offset_frac"])})
                else:
                    cross.append({"name": t["tooth"], "side": side, "anatomical": at["status"],
                                  "note": "the anatomical ratio would put this contact outside the photograph or on nothing"})
            else:
                e.update({"reason": t.get("reason"), "what_to_do": t.get("what_to_do")})
                if t.get("seen"):
                    e["seen"] = t["seen"]
            ts.append(e)
        sides.append({"side": side, "teeth": ts, "sentence": _side_sentence(side, ts)})
    confirmed = sum(1 for s in sides for t in s["teeth"] if t["status"] == "confirmed")
    joined = "; ".join(s["sentence"] for s in sides)
    summary = ("Beyond the pair, %d tooth confirmed: %s." % (confirmed, joined) if confirmed
               else "Beyond the pair, nothing confirmed: %s." % joined)
    return {"available": True,
            "anchor": {"span_left_px": a["span_left_px"], "span_right_px": a["span_right_px"],
                       "width_px": a["width_px"], "midline_px": a["midline_px"]},
            "direction": "outward, both sides of the midline",
            "locate_rule": LOCATE_RULE, "size_rule": SIZE_RULE,
            "sides": sides, "confirmed": confirmed,
            "anatomical_cross_check": cross,
            "summary": summary}


def analyze(im, mmpp=None, plate=None, calib_source=None, calib_basis=None):
    r = FI.run_image(im, plate=plate, mmpp=mmpp, errpx=None, allow_scale_fallback=False)
    arch_known = bool(r.get("arch_known"))
    calib = _calib(mmpp, plate, calib_source, calib_basis)
    if r.get("note"):
        return {"api_version": API_VERSION, "request_id": "req_" + uuid.uuid4().hex[:16], "engine": engine(),
                "image": {"width": im.size[0], "height": im.size[1]}, "calibration": calib,
                "role": "none",
                "role_reason": "I cannot find a tooth in this photograph, so there is nothing to measure and nothing to draw.",
                "refusals": _role(r, [])[2],
                "teeth": [], "pairs": [],
                "ladder": {"available": False,
                           "reason": "the ladder needs a measured central pair, and on this photograph there is no tooth to anchor it",
                           "locate_rule": LOCATE_RULE, "size_rule": SIZE_RULE},
                "proposal": {"available": False, "teeth": [],
                             "reason": "no measured tooth to anchor a proposal on: a proposal sits on a measurement, and on this photograph there is none"},
                "excluded": [], "unmeasured": [{"name": "any tooth", "reason": r["note"]}],
                "notes": ["nothing was measured on this photograph"]}
    teeth, excluded, flags_all = [], [], []
    for k, t in enumerate(r["teeth"]):
        if "excluded" in t:
            excluded.append({"span_px": [t["x0"], t["x1"]], "reason": t["excluded"]}); continue
        if "w_px" not in t: continue
        x0, x1 = t["x0"], t["x1"]
        curve, inc = t.get("margin_curve"), t.get("incisal")
        ms = t.get("margin_src") or {"measured": t.get("margin_measured_cols", 0), "mirrored": 0,
                                     "none": t.get("margin_paper_cols", 0)}
        top = _height_at(x0, curve, inc)
        flags = list(t.get("flags") or []); flags_all += flags
        has_mm = mmpp is not None
        tooth = {
            "id": "t%d" % (k + 1), "arch": r.get("arch") or "unknown", "span_px": [x0, x1],
            "width_px": t["w_px"], "width_mm": t.get("w_mm"),
            "class": {"value": t["cls"], "basis": "nearest paper apparent width, then the width ladder",
                      "paper_width_mm": t.get("paper_w")},
            "contour": _contour(x0, x1, curve, inc) if arch_known else None,
            "margin": {
                "curve": ([[x0 + j, y] for j, y in enumerate(curve)] if curve else []) if arch_known else [],
                "columns": ({"measured": ms.get("measured", 0), "mirrored": ms.get("mirrored", 0), "paper": ms.get("none", 0)}
                            if arch_known else {"measured": 0, "mirrored": 0, "paper": 0}),
                "zenith_frac_from_distal": 0.375 if arch_known else None,
                "exponent": ((t.get("margin_final") or {}).get("p") if arch_known else None),
                "residual_px": ((t.get("margin_final") or {}).get("resid_px") if arch_known else None),
                "source": ("measured on this tooth, then the partner across the midline scaled by the pair width ratio, then the paper scallop"
                           if arch_known else "not drawn: the arch is unknown, so the margin direction is unknown"),
            },
            "height": {
                "primary_mm": (t.get("contig_mm") if has_mm else None) if arch_known else None,
                "primary_basis": ("median of the per-column margin height over the columns that carry a measurement" if has_mm
                                  else "no calibration on this photograph, so no millimetres: read the pixel fields") if arch_known else "not measured: the arch is unknown",
                "cross_check_mm": (t.get("derived_mm") if has_mm else None) if arch_known else None,
                "cross_check_basis": "width x paper height/width ratio, paper spread and contact error in quadrature",
                "spread_mm": (t.get("spread_mm") if has_mm else None) if arch_known else None,
                "diff_mm": ((None if (t.get("contig_mm") is None or t.get("derived_mm") is None) else round(t["contig_mm"] - t["derived_mm"], 2)) if has_mm else None) if arch_known else None,
                "primary_px": t.get("contig_px") if arch_known else None,
                "cross_check_px": t.get("derived_px") if arch_known else None,
                "spread_px": t.get("spread_px") if arch_known else None,
                "diff_px": (None if (t.get("contig_px") is None or t.get("derived_px") is None) else round(t["contig_px"] - t["derived_px"], 1)) if arch_known else None,
                "flagged": (bool(abs(t["contig_px"] - t["derived_px"]) > t["spread_px"]) if (t.get("contig_px") is not None and t.get("derived_px") is not None and t.get("spread_px") is not None) else True) if arch_known else True,
                "height_px": (None if top is None else round(top[0], 1)) if arch_known else None,
                "at_px": (None if top is None else [top[1], top[3], top[2]]) if arch_known else None,
            },
            "flags": flags,
        }
        if t.get("height_refused"):
            ref = t["height_refused"]
            missing, todo = _height_words(ref)
            tooth["height"] = {"available": False, "primary_mm": None, "primary_basis": "not reported",
                               "cross_check_mm": None, "cross_check_basis": None, "spread_mm": None,
                               "diff_mm": None, "primary_px": None, "cross_check_px": None,
                               "spread_px": None, "diff_px": None, "flagged": False,
                               "height_px": None, "at_px": None,
                               "refusal": {"missing": missing, "what_to_do": todo,
                                           "evidence": {"reason": ref.get("reason"),
                                                        "enamel_cervical_third": ref.get("enamel_cerv_cov"),
                                                        "measured_margin_columns": ref.get("measured_cols"),
                                                        "enamel_run_fraction_of_paper_height": ref.get("run_frac")}}}
        else:
            tooth["height"]["available"] = True
        teeth.append(tooth)
    pairs = []
    for a, b in zip(teeth, teeth[1:]):
        if a["span_px"][1] != b["span_px"][0]: continue
        ga, gb = a["height"]["primary_mm"], b["height"]["primary_mm"]
        if ga is None or gb is None or mmpp is None:
            pairs.append({"teeth": [a["id"], b["id"]], "gap_mm": None, "verdict": "unmeasured",
                          "expected": "a near mirror pair should read a near mirror height", "proposal": None,
                          "tolerance_mm": TOL_MM, "tolerance_basis": TOL_BASIS}); continue
        gap = round(abs(ga - gb), 2); short = a if ga < gb else b
        verdict = "disagrees" if gap > TOL_MM else "match"
        pairs.append({"teeth": [a["id"], b["id"]], "gap_mm": gap,
                      "expected": "a near mirror pair should read a near mirror height", "verdict": verdict,
                      "tolerance_mm": TOL_MM, "tolerance_basis": TOL_BASIS,
                      "proposal": ({"tooth": short["id"], "delta_mm": round(gap / 2.0, 2), "direction": "increase",
                                    "basis": "split the gap evenly: the shorter tooth is the one the photograph reads short, so half of the gap on each side brings the pair together"} if verdict == "disagrees" else None)})
    role, role_reason, refusals = _role(r, teeth)
    if role != "measure":
        for t in teeth:
            t["contour"] = None
            t["margin"]["curve"] = []
    if role != "measure": pairs = []
    unmeasured = []
    if teeth and all(any("specular unmeasured" in f for f in (t["flags"] or [])) for t in teeth):
        unmeasured.append({"name": "specular height", "reason": "gloss covers too few columns to measure a per-tooth height"})
    for t in r["teeth"]:
        if t.get("height_refused"):
            unmeasured.append({"name": "crown height on the tooth at x%s to %s" % (t["x0"], t["x1"]),
                               "reason": ("non-enamel material across the cervical third" if t["height_refused"].get("reason") == "material_at_margin"
                                          else "no measured margin columns")})
    if any("texture" in f for f in flags_all):
        unmeasured.append({"name": "texture height", "reason": "texture runs short of the paper cross-check on this photograph, recorded as a negative and not used"})
    lad = LD.from_run(im, r, mmpp) if (arch_known and len(r.get("contacts") or []) >= 3) else None
    ladder_block = (_ladder_block(lad, mmpp) if lad is not None else
                    {"available": False,
                     "reason": ("the ladder needs a measured central pair and a known arch; on this photograph "
                                + ("the arch could not be read" if not arch_known else "there is no central pair")),
                     "locate_rule": LOCATE_RULE, "size_rule": SIZE_RULE})
    r["width_px_image"] = im.size[0]
    prop = PR.build(r, mmpp)
    notes = []
    if arch_known:
        notes.append("the top edge is the cervical margin, about a millimetre apical to the free gingival margin, not a measured gum line")
    else:
        notes.append("the arch could not be read on this photograph, so no margin was drawn: an unknown arch treated as upper would put the margin in the gum on a view from below")
    return {"api_version": API_VERSION, "request_id": "req_" + uuid.uuid4().hex[:16], "engine": engine(),
            "image": {"width": im.size[0], "height": im.size[1]}, "calibration": calib,
            "role": role, "role_reason": role_reason, "refusals": refusals,
            "teeth": teeth, "pairs": pairs, "ladder": ladder_block, "proposal": prop,
            "excluded": excluded, "unmeasured": unmeasured, "notes": notes}

if __name__ == "__main__":
    from contact_finder import photo_for
    p = sys.argv[1] if len(sys.argv) > 1 else "c4278a6f"
    im = Image.open("/downloads/" + photo_for(p)).convert("RGB")
    mm = float(FI.G[p]["mm_per_px_from_central"]) if p in FI.G else None
    d = analyze(im, mmpp=mm, plate=p)
    print(json.dumps({k: d[k] for k in ("api_version", "role", "role_reason", "refusals", "calibration")}, indent=1))
    for t in d["teeth"]:
        print(t["id"], t["span_px"], "H", t["height"]["primary_mm"], "px", t["height"]["height_px"], "flag", t["height"]["flagged"])
