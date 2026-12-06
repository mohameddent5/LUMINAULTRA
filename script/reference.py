"""The reference set: his two annotated phone frames, scored every run.

The target is one number per frame: reproduce his contour from the pixels alone. This prints, per
tooth and per contact, the chain's pixel error against his strokes, and it prints "not measured"
where the chain refuses, because a refusal is a result and must not be averaged away.

Run it after any change to the locator, the mask or the margin fit. A change that moves the error
from one tooth to another has not helped, and this table is the only way to see that.

    python3 reference.py            # every label in /downloads/labels
"""
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image

import final_inv as FI
import annotation_reader as AR
from contact_finder import clean_image
from finder5 import find5

LABEL_DIR = "/downloads/labels"
MATCH_PX = 12      # a contact counts as found when it lands within this of his stroke


def chain_view(path):
    """What the chain says about one frame, in the coordinates of that frame."""
    im = Image.open(path).convert("RGB")
    r = FI.run_image(im)
    clean, _ = clean_image(im)
    fc = find5(clean)
    contacts = [float(c["x"]) for ar in fc["arches"] for c in ar["contacts"]]
    teeth = []
    for t in (r.get("teeth") or []):
        if "excluded" in t or "w_px" not in t:
            continue
        curve = t.get("margin_curve")
        inc = t.get("incisal")
        teeth.append({"x0": t["x0"], "x1": t["x1"], "w_px": t["w_px"],
                      "cervical_y": (float(np.median(curve)) if curve else None),
                      "incisal_y": (float(inc) if inc is not None else None)})
    return {"refused": bool(r.get("note")), "reason": r.get("note"), "contacts": contacts, "teeth": teeth}


def score_label(label_path):
    lab = json.load(open(label_path))
    src = os.path.join("/downloads", lab["source"])
    ch = chain_view(src)
    rows = []
    for t in lab["teeth"]:
        mid = (t["span_px"][0] + t["span_px"][1]) / 2.0
        near = min((abs(mid - c["x0"]) for c in ch["teeth"]), default=None)
        mine = None
        for c in ch["teeth"]:
            if c["x0"] <= mid <= c["x1"]:
                mine = c
                break
        rows.append({
            "tooth": t["index"], "span_px": t["span_px"],
            "his_cervical_y": round(float(np.median([p[1] for p in t["contour_px"] if p[1] < (t["span_px"][0] + 1e9)])), 1) if False else None,
            "his_height_px": t["height_px"],
            "chain_height_px": (round(mine["cervical_y"] - mine["incisal_y"], 1)
                                if mine and mine["cervical_y"] is not None and mine["incisal_y"] is not None else None),
            "chain_tooth": ("measured" if mine else ("nearest tooth centre %.0f px away" % near if near is not None else "no tooth")),
        })
    contacts = []
    for t in lab["teeth"]:
        for x in t["span_px"]:
            d = min((abs(x - c) for c in ch["contacts"]), default=None)
            contacts.append({"x": x, "error_px": (None if d is None else round(d, 1)),
                             "found": bool(d is not None and d <= MATCH_PX)})
    seen, uniq = set(), []
    for c in contacts:
        if c["x"] in seen:
            continue
        seen.add(c["x"])
        uniq.append(c)
    found = [c for c in uniq if c["found"]]
    return {"label": os.path.basename(label_path), "source": lab["source"],
            "chain_refused": ch["refused"], "chain_reason": ch["reason"],
            "chain_contacts": [round(c, 1) for c in ch["contacts"]],
            "contacts_his": len(uniq), "contacts_found": len(found),
            "contact_median_error_px": (round(float(np.median([c["error_px"] for c in found])), 1) if found else None),
            "per_contact": uniq, "per_tooth": rows}


def report(paths=None):
    paths = paths or sorted(glob.glob(os.path.join(LABEL_DIR, "*.label.json")))
    out = []
    for p in paths:
        s = score_label(p)
        out.append(s)
        print("==", s["source"], "| chain refused:", s["chain_refused"], "|", s["chain_reason"])
        print("   contacts: his %d, found %d, median error %s px"
              % (s["contacts_his"], s["contacts_found"], s["contact_median_error_px"]))
        for c in s["per_contact"]:
            print("      contact x=%6.1f  error %s px  %s" % (c["x"], c["error_px"], "found" if c["found"] else "missed"))
        for t in s["per_tooth"]:
            print("      tooth %d span %6.1f-%6.1f  his height %s  chain height %s  (%s)"
                  % (t["tooth"], t["span_px"][0], t["span_px"][1], t["his_height_px"],
                     t["chain_height_px"], t["chain_tooth"]))
    return out


if __name__ == "__main__":
    report(sys.argv[1:] or None)
