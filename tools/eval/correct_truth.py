#!/usr/bin/env python3
"""Build a literature-corrected copy of a plate truth set, next to the raw marks.

The user's own marks are the annotation set and are never edited. This script writes a
SECOND set where a landmark is moved to the paper-based position only when a hard clamp
from the clamp verdicts says the marked value is impossible in a real mouth, and it
records every move in a ledger (landmark, tooth, paper, distance moved). Anything with no
paper behind it stays exactly as marked and is listed as ungrounded.

Accuracy is then reported against both sets, labelled: raw marks measure accuracy on real
anatomy, the corrected set measures agreement with the norms.

Usage:
  correct_truth.py TRUTH.json CLAMP_VERDICTS.csv OUT_CORRECTED.json OUT_LEDGER.json

Truth entry schema (per plate):
  {
    "photo": "...", "w": 1280, "h": 484, "status": "eye-checked",
    "truth": [x, x, ...],                 # contact edges, no paper bound -> never moved
    "landmarks": [                        # optional, only where a paper bound exists
      {"kind": "gingival_zenith_position", "tooth": "maxillary_central",
       "value": 0.9, "unit": "mm from VBM", "px": 1234}
    ],
    "px_per_mm": 12.0                    # optional; without it, mm values are uncalibrated
  }
"""
import csv, json, sys


def load_clamps(path):
    out = {}
    for r in csv.DictReader(open(path)):
        key = (r["landmark"].strip(), r["tooth"].strip())
        lo, hi = r["clamp_low"].strip(), r["clamp_high"].strip()
        out.setdefault(key, []).append({
            "verdict": r["clamp_type"].strip(),
            "low": float(lo) if lo else None,
            "high": float(hi) if hi else None,
            "unit": r["unit"].strip(),
            "depends_on": r["depends_on"].strip(),
            "rationale": r["rationale"].strip(),
        })
    return out


HARD = ("hard", "wide hard", "wide hard only", "hard (directional)", "hard (directional) + wide numeric")


def clamp_for(clamps, kind, tooth):
    rows = clamps.get((kind, tooth)) or clamps.get((kind, "all"))
    if not rows:
        return None
    return next((r for r in rows if (kind, tooth) in clamps), rows[0])


def main():
    truth_path, clamp_path, out_corr, out_ledger = sys.argv[1:5]
    truth = json.load(open(truth_path))
    clamps = load_clamps(clamp_path)

    corrected, ledger = {}, []
    for plate, rec in truth.items():
        if rec.get("status") != "eye-checked":
            continue
        c = dict(rec)
        c["source"] = "literature-corrected"
        c["raw_source"] = "user marks"
        c["landmarks"] = []
        moved = 0
        # `landmarks` is the structured list when present; a plate whose only record is a
        # written note keeps that note untouched under `landmark_note`.
        structured = rec.get("landmarks") if isinstance(rec.get("landmarks"), list) else rec.get("landmarks_measured")
        if isinstance(rec.get("landmarks"), str):
            c["landmark_note"] = rec["landmarks"]
        for lm in (structured or []):
            kind, tooth, value = lm["kind"], lm["tooth"], float(lm["value"])
            v = clamp_for(clamps, kind, tooth)
            entry = {"plate": plate, "landmark": kind, "tooth": tooth, "raw": value,
                     "unit": lm.get("unit"), "px": lm.get("px")}
            if v is None:
                entry.update(corrected=value, moved=0.0, status="ungrounded",
                             note="no paper bound for this landmark; left as marked")
            elif v["verdict"] in HARD and v["low"] is not None and v["high"] is not None:
                new = min(max(value, v["low"]), v["high"])
                entry.update(corrected=new, moved=abs(new - value),
                             status="moved" if new != value else "inside",
                             paper=v["rationale"])
                if new != value:
                    moved += 1
                    # move the pixel position too, when the landmark carries one
                    if lm.get("px") is not None and rec.get("px_per_mm"):
                        d = (new - value) * rec["px_per_mm"]
                        entry["moved_px"] = d
                        lm_px = lm["px"] + d
                    else:
                        lm_px = lm.get("px")
                else:
                    lm_px = lm.get("px")
                c["landmarks"].append({"kind": kind, "tooth": tooth, "value": new, "px": lm_px,
                                       "corrected_from": value if new != value else None})
                ledger.append(entry)
                continue
            else:
                entry.update(corrected=value, moved=0.0, status="soft" if "soft" in v["verdict"] else "report_only",
                             paper=v["rationale"], note="reported, not corrected")
            c["landmarks"].append({"kind": kind, "tooth": tooth, "value": entry["corrected"], "px": lm.get("px"),
                                   "corrected_from": value if entry["corrected"] != value else None})
            ledger.append(entry)

        c["borders"] = list(rec.get("truth", []))
        c["corrections"] = moved
        corrected[plate] = c
        if not (structured or []):
            ledger.append({"plate": plate, "landmark": "contact_edges", "tooth": None,
                           "raw": len(rec.get("truth", [])), "corrected": len(rec.get("truth", [])),
                           "moved": 0.0, "status": "ungrounded",
                           "note": "contact edges carry no paper bound; left exactly as marked"})

    json.dump(corrected, open(out_corr, "w"), indent=1)
    json.dump(ledger, open(out_ledger, "w"), indent=1)

    plates = len(corrected)
    lm = sum(len(c["landmarks"]) for c in corrected.values())
    moved = sum(1 for e in ledger if e["status"] == "moved")
    grounded = sum(1 for e in ledger if e.get("paper"))
    print(f"plates {plates}  landmarks {lm}  ledger rows {len(ledger)}  moved {moved}  with a paper {grounded}")


if __name__ == "__main__":
    main()
