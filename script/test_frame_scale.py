"""Guard: every consumer of a frame's scale must read the same k.

shared/fixtures/frame-scale.json owns one k per frame. This checks that the page fixture agrees with it, and that the
page's float widths divided by that k land on the integer boundary columns the silhouette work uses - so a width and an
interval on the page are the same measurement at the same scale, to within the fit's residual.
"""
import json, sys

scale = json.load(open("shared/fixtures/frame-scale.json"))["frames"]
page = json.load(open("shared/design-page-wide-frame.json"))

fails = []
k_page = float(page["k_px_per_mm"])
k_owned = float(scale["wide"]["k_px_per_mm"])
if abs(k_page - k_owned) > 1e-9:
    fails.append(f"page fixture k {k_page} != frame-scale.json wide k {k_owned}")

cols = [750, 890, 1026, 1212, 1391, 1535, 1692]
px = [cols[i + 1] - cols[i] for i in range(6)]
widths = [t["width_mm"] for t in page["teeth"]]
worst = 0.0
for w, p in zip(widths, px):
    implied = w * k_owned
    worst = max(worst, abs(implied - p))
    if abs(implied - p) > 1.0:
        fails.append(f"width {w} mm implies {implied:.1f} px, boundary columns give {p} px")
print(f"tolerance 1.0 px = {1.0/k_owned:.2f} mm, the fit's residual and well under the 0.5 mm marking tolerance")
print(f"page k {k_page} px/mm, frame-scale.json {k_owned} px/mm, worst width-to-column gap {worst:.2f} px")
for name, v in scale.items():
    print(f"  {name:16s} {v['k_px_per_mm']:6.2f} px/mm  {v['fit']} fit")
if fails:
    print("FAIL")
    for f in fails:
        print(" -", f)
    sys.exit(1)
print("frame scale: one k per frame, page fixture agrees, widths land on the boundary columns")
