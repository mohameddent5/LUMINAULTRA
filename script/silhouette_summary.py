"""
Turn the per-boundary silhouette distances into millimetres at each frame's own fitted k, and pool them by tooth
class. The ratio table prints the class median with its n, so a reader can see which ratios came off the image and
which came off the clinician.

px to mm is k / 1000 per px? No: k is millimetres per pixel already (shape_select fits width_mm = k * px), so mm is
dist_px * k. Each frame's k comes from its own fit, so a distance in px on the wide frame and on smile3 are not
compared without going through their k.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import shape_select as SS

FRAMES = [("wide", "/downloads/20261206_045504-33e2ed72.jpg"),
          ("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
          ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg"),
          ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg")]

# one k per frame, read from the single file that owns it (script/frame_scale.py writes it)
scale_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                          "shared", "fixtures", "frame-scale.json")
k_by_frame = {n: float(v["k_px_per_mm"]) for n, v in json.load(open(scale_path))["frames"].items()}
print(json.dumps(k_by_frame, indent=1))

rows = json.load(open("/tmp/silhouette.json"))
for r in rows:
    r["k"] = k_by_frame[r["frame"]]
    r["a_dist_mm"] = round(r["a_dist"] / r["k"], 3) if r["a_dist"] is not None else None

def pooled(group):
    mm = [r["a_dist_mm"] for r in group if r["a_dist_mm"] is not None]
    return {"n": len(mm), "median_mm": round(float(np.median(mm)), 3) if mm else None,
            "min_mm": round(min(mm), 3) if mm else None, "max_mm": round(max(mm), 3) if mm else None,
            "within_5px": len([r for r in group if r["a_dist"] is not None and r["a_dist"] <= 5])}

canine = [r for r in rows if r["label"].startswith("canine")]
lateral = [r for r in rows if r["label"].startswith("lateral")]
# the fixture view's four rows are the wide frame's, so each row carries the distance of its own distal boundary on that
# frame: the outer wall of the tooth named first, which is the boundary that sets the numerator of the ratio
WIDE_ROWS = {"lateral L / central L": "canine L/lateral L",
             "lateral R / central R": "lateral R/canine R",
             "canine L / lateral L": "canine L distal",
             "canine R / lateral R": "canine R distal"}
rows_out = {}
for ratio, label in WIDE_ROWS.items():
    hit = [r for r in rows if r["frame"] == "wide" and r["label"] == label]
    if hit:
        rows_out[ratio] = {"boundary": label, "dist_mm": hit[0]["a_dist_mm"], "dist_px": hit[0]["a_dist"]}

out = {"source": "script/silhouette.py on the four annotated frames; mm = px / k, k being px per mm",
       "marking_tolerance_mm": 0.5,
       "canine": pooled(canine), "lateral": pooled(lateral),
       "rows": rows_out}
print(json.dumps(out, indent=1))
with open("shared/fixtures/silhouette-support.json", "w") as f:
    json.dump(out, f, indent=1)
json.dump(rows, open("/tmp/silhouette_mm.json", "w"), indent=1)
