"""Score the chain against a hand annotation on a phone photograph.

His convention: cyan along the cervical, red along the incisal, blue or black vertical strokes at
the contacts. Teeth are the intervals between adjacent contact strokes, never the spans between
them, which is the rule the plates already established.

Nothing here tunes anything. It reads his strokes, reads the chain's own output on the same frame,
and reports the difference in pixels, plus the crown height and height over width from his contour
against the paper, which is scale free and therefore honest on a frame with no calibration.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy import ndimage

import final_inv as FI
import annotation_reader as AR
from contact_finder import clean_image
from enamel_band import CROWN_MM
from finder5 import find5

MIN_TOOTH_W = 40      # the chain's own resolution floor, applied to his teeth too


def line_at(mask, x0, x1, upper=True, inset=6):
    """His line at the tooth's own middle.

    Not a median over the whole span: his cyan and red lines dip into the embrasures at both ends,
    so a median over the span reads a shorter tooth than he drew. A crown height is measured at the
    tooth's mid-column, which is what the chain does too, so the middle third is sampled here.
    """
    mid = (x0 + x1) / 2.0
    half = max(6.0, 0.15 * (x1 - x0))
    a, b = int(mid - half), int(mid + half)
    if b - a < 4:
        a, b = int(x0 + 2), int(x1 - 2)
    if b - a < 2:
        return None
    sub = mask[:, a:b]
    rows = np.where(sub.any(axis=1))[0]
    if not len(rows):
        return None
    return round(float(np.median(rows)), 1)


def score(path):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(float)
    cyan, blue, red, pen = AR.masks(a)
    strokes = AR.segments(blue | pen, min_area=100, gap=3)
    xs = [round((s["x0"] + s["x1"]) / 2.0, 1) for s in strokes]
    teeth = []
    for x0, x1 in zip(xs[:-1], xs[1:]):
        w = x1 - x0
        if w < MIN_TOOTH_W:
            continue
        cy = line_at(cyan, x0, x1, upper=True)
        ry = line_at(red, x0, x1, upper=False)
        teeth.append({"span_px": [x0, x1], "width_px": round(w, 1),
                      "cervical_y": cy, "incisal_y": ry,
                      "height_px": (round(ry - cy, 1) if (cy is not None and ry is not None) else None)})

    # his own closed contour per tooth, as a label
    label_teeth = []
    for k, t in enumerate(teeth):
        if t["height_px"] is None:
            continue
        poly = []
        for x in range(int(t["span_px"][0]) + 3, int(t["span_px"][1]) - 2, 4):
            col = np.where(cyan[:, x])[0]
            if len(col):
                poly.append([x, int(col.min())])
        for x in range(int(t["span_px"][1]) - 3, int(t["span_px"][0]) + 2, -4):
            col = np.where(red[:, x])[0]
            if len(col):
                poly.append([x, int(col.max())])
        label_teeth.append({"index": k + 1, "span_px": t["span_px"], "width_px": t["width_px"],
                            "height_px": t["height_px"], "contour_px": poly,
                            "class": None, "h_over_w": None, "paper_h_over_w": None})

    # class by width: the two widest adjacent teeth are the centrals, the next out are laterals
    order = sorted(range(len(label_teeth)), key=lambda i: -label_teeth[i]["width_px"])
    if len(order) >= 2:
        label_teeth[order[0]]["class"] = 1
        label_teeth[order[1]]["class"] = 1
        for i in order[2:]:
            label_teeth[i]["class"] = 2 if label_teeth[i]["width_px"] > 0.55 * label_teeth[order[0]]["width_px"] else 3
    for t in label_teeth:
        cls = t["class"] or 1
        paper = CROWN_MM.get(cls, CROWN_MM[1])
        t["h_over_w"] = round(t["height_px"] / t["width_px"], 3)
        t["paper_h_over_w"] = round(paper[0] / paper[2], 3)
        t["h_over_w_vs_paper"] = round(t["h_over_w"] - paper[0] / paper[2], 3)
        t["paper_h_mm"] = paper[0]
        t["paper_h_sd_mm"] = paper[1]

    # the chain on the same frame, unchanged
    r = FI.run_image(im)
    clean, _ = clean_image(im)
    fc = find5(clean)
    chain_contacts = [round(c["x"], 1) for ar in fc["arches"] for c in ar["contacts"]]
    for t in teeth:
        near = [min((abs(x - c) for c in chain_contacts), default=None) for x in t["span_px"]]
        t["nearest_chain_contact_px"] = [None if v is None else round(v, 1) for v in near]

    return {"image": os.path.basename(path), "size": list(im.size),
            "his_contact_strokes_px": xs, "his_teeth": teeth,
            "his_teeth_n": len(teeth),
            "unread": {"teeth_without_a_line": [t["span_px"] for t in teeth if t["height_px"] is None],
                       "teeth_under_the_floor": [t["span_px"] for t in teeth if t["width_px"] < MIN_TOOTH_W]},
            "chain": {"refused": bool(r.get("note")), "reason": r.get("note"),
                      "contacts": chain_contacts,
                      "teeth_measured": len([t for t in (r.get("teeth") or []) if "w_px" in t])},
            "found_of_his": sum(1 for t in teeth if any(v is not None and v <= 12 for v in t["nearest_chain_contact_px"])),
            "label": {"format": "lumina-annotation-v1", "source": os.path.basename(path),
                      "annotator": "user",
                      "convention": {"cervical": "cyan", "incisal": "red",
                                     "contacts": "blue or black vertical stroke"},
                      "teeth": label_teeth}}


if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else "/downloads/image-0affac0a.jpg"
    out = score(path)
    print(json.dumps({k: v for k, v in out.items() if k != "label"}, indent=1))
    lab = "/downloads/labels/" + os.path.splitext(os.path.basename(path))[0] + ".label.json"
    os.makedirs(os.path.dirname(lab), exist_ok=True)
    json.dump(out["label"], open(lab, "w"), indent=1)
    print("label written to", lab, "with", len(out["label"]["teeth"]), "teeth")
