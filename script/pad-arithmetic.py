#!/usr/bin/env python3
"""What the crop margin costs, per tooth, from the audit's measured spans and the code's constant.

WHY THIS IS ARITHMETIC AND NOT A MEASUREMENT. The app's width is the segmentation component's bounding box, built in
smileEngine.ts as (x1 + 4) - (x0 - 3), which is (x1 - x0 + 1) + 6: three pixels of crop margin on each side, kept so
the convex fill has a border. autoDesign.ts:511 then reads that same box as the tooth's width. So every printed width
carries six pixels of margin, and the correction is a subtraction that needs no photograph.

THE ONE EMPIRICAL FACT, checked: whether the margin is clipped at the image edge on this frame, since Math.min(w, x1 + 4)
trims it there and the bias would then vary per tooth. From maskstages-clinical-sample-a17eb0b.json, the eight mask boxes
at the 1280x598 analysis frame sit 170 px from the left edge at the nearest, 1047 px from the right, 147 from the top and
340 from the bottom. Nothing is within three pixels of an edge, so the margin is the full six on every tooth.

INPUTS AND WHERE THEY COME FROM.
  before  the audit's measured span + 6 px, DERIVED, not measured: the app's printed width.
  after   the audit's measured span itself, in frame pixels: 11 214, 12 128, 13 129, 14 71, 21 223, 22 100, 23 148.
  mm      at the app's assumed central of 8.5 mm, which rescales with the central, so the mm column moves less than px.
  share   the tooth's span over the mean span of 11 and 21.
"""
PAD = 6  # 3 px of crop margin on each side: (x1 + 4) - (x0 - 3) = (x1 - x0 + 1) + 6
SPAN = {11: 214, 12: 128, 13: 129, 14: 71, 21: 223, 22: 100, 23: 148}
ASSUMED_CENTRAL_MM = 8.5

def rows():
    before = {f: s + PAD for f, s in SPAN.items()}
    for label, w in (("before (app as it prints today)", before), ("after (crop margin removed)", SPAN)):
        mean_c = (w[11] + w[21]) / 2
        mm_per_px = ASSUMED_CENTRAL_MM / w[11]
        yield label, w, mean_c, mm_per_px

print("PAD =", PAD, "px; assumed central", ASSUMED_CENTRAL_MM, "mm; spans in frame pixels")
for label, w, mean_c, mm_per_px in rows():
    print(f"\n{label}   (central mean {mean_c:.1f} px, {mm_per_px:.5f} mm/px)")
    print("  fdi   width px   width mm   share of central")
    for f in sorted(w):
        print(f"  {f:>3}   {w[f]:>8}   {w[f]*mm_per_px:>8.2f}   {100*w[f]/mean_c:>10.2f} %")
    print(f"  12/11 = {w[12]/w[11]:.4f}   13/11 = {w[13]/w[11]:.4f}")

b = {f: s + PAD for f, s in SPAN.items()}
print("\nTHE MOVEMENT, both ways")
print(f"  12/11  {b[12]/b[11]:.4f} -> {SPAN[12]/SPAN[11]:.4f}   (drops: numerator and denominator both shrink)")
print(f"  13/11  {b[13]/b[11]:.4f} -> {SPAN[13]/SPAN[11]:.4f}")
for f in (11, 12, 13):
    mb, ma = b[f] * ASSUMED_CENTRAL_MM / b[11], SPAN[f] * ASSUMED_CENTRAL_MM / SPAN[11]
    print(f"  {f} mm  {mb:.2f} -> {ma:.2f}   (moves less than px because the assumed central rescales with it)")
