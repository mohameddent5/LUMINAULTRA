"""Assign tooth names to a frame's boundary set from the widths, not from the index.

The fixed index mapping assumes every set starts at a canine's distal edge and covers six teeth. Three of the
four annotated frames break that assumption (docs/from-strokes.md). This reads the geometry instead: the two
widest adjacent intervals are the centrals, their neighbours are the laterals, the next outward are the canines,
and anything past a canine is named unknown - a premolar or a shadow, we cannot tell from a frontal photograph.
Nothing here is fitted to a ratio: the assignment uses interval widths only, and the ratios are printed after.
"""
import json, statistics as st

LAT_CEN = (0.72, 0.06)   # Thai band, n 140
CAN_LAT = (0.80, 0.13)
CENT_RATIO = (1.389, 0.113)


def assign(widths):
    n = len(widths)
    if n < 2:
        return None, "fewer than two intervals: no central pair"
    sums = [(widths[i] + widths[i + 1], i) for i in range(n - 1)]
    best, i = max(sums)
    names = [None] * n
    names[i], names[i + 1] = "central L", "central R"
    if i - 1 >= 0:
        names[i - 1] = "lateral L"
    if i + 2 < n:
        names[i + 2] = "lateral R"
    if i - 2 >= 0:
        names[i - 2] = "canine L"
    if i + 3 < n:
        names[i + 3] = "canine R"
    rest = [j for j in range(n) if names[j] is None]
    for j in rest:
        names[j] = f"unknown (interval {j})"
    note = "resolved" if not rest else f"{len(rest)} interval(s) left unnamed"
    return names, note


def sd(value, ref):
    return (value - ref[0]) / ref[1]


import os
SCALE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                     "shared", "fixtures", "frame-scale.json")
K = {n: float(v["k_px_per_mm"]) for n, v in json.load(open(SCALE))["frames"].items()}
rows = json.load(open("/tmp/silhouette_mm.json"))
out = {}
for frame in ("wide", "smile3", "smile_annotated", "smile2"):
    fr = [r for r in rows if r["frame"] == frame]
    k = K[frame]
    xs = [r["stroke_x"] for r in fr]
    widths = [round((xs[i + 1] - xs[i]) / k, 2) for i in range(len(xs) - 1)]
    names, note = assign(widths)
    entry = {"k": k, "x": xs, "widths_mm": widths, "names": names, "note": note, "ratios": {}}
    if names:
        idx = {nm: j for j, nm in enumerate(names)}
        for lat, cen, ref in (("lateral L", "central L", LAT_CEN), ("lateral R", "central R", LAT_CEN)):
            if lat in idx and cen in idx:
                r = widths[idx[lat]] / widths[idx[cen]]
                entry["ratios"][f"{lat}/{cen}"] = {"ratio": round(r, 3), "sd": round(sd(r, ref), 1)}
        for can, lat in (("canine L", "lateral L"), ("canine R", "lateral R")):
            if can in idx and lat in idx:
                r = widths[idx[can]] / widths[idx[lat]]
                entry["ratios"][f"{can}/{lat}"] = {"ratio": round(r, 3), "sd": round(sd(r, CAN_LAT), 1)}
    out[frame] = entry
    print(f"-- {frame}  k {k} px/mm  {note}")
    for j, (nm, w) in enumerate(zip(names, widths)):
        print(f"   {j}  x {xs[j]:5d}  {w:5.2f} mm  {nm}")
    for nm, v in entry["ratios"].items():
        print(f"   ratio {nm}: {v['ratio']} ({v['sd']:+.1f} SD)")

json.dump(out, open("/tmp/assigned_teeth.json", "w"), indent=1)
