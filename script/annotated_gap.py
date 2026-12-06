"""smile_annotated has five boundaries and four intervals, and one interval is 10.53 mm wide - wider than any central
should be beside a 6.75 mm neighbour. Either a contact inside it was not marked, or the set is wrong in another way.
This looks for a luminance minimum inside that interval that behaves like the marked contacts: a local minimum, a dark
band at least 4 px wide, and a depth comparable to the frame's other contacts. It measures; it does not decide the
frame's labels. Run from the repo root.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import annotation_reader as AR
import silhouette as S

frame = "/downloads/smile_annotated-e08a287e.jpg"
im = Image.open(frame)
L = S.lum(im)
label = AR.read_label("/downloads/labels/image-de2975e7.label.json") if os.path.exists("/downloads/labels/image-de2975e7.label.json") else None
print("frame", im.size, "label", "read" if label else "not found")

blue = AR.blue_mask(im) if hasattr(AR, "blue_mask") else None
if blue is None:
    a = np.asarray(im.convert("RGB")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    blue = (b > 120) & (b > r + 40) & (b > g + 20)
y0, y1 = S.crown_band(im, blue)
p = S.profile(L, y0, y1)
crown = np.percentile(p, 90)
print(f"crown band rows {y0}-{y1}, crown level {crown:.1f}")

xs = [434, 534, 690, 794, 909]
for i in range(len(xs) - 1):
    a_, b_ = xs[i] + 6, xs[i + 1] - 6
    seg = p[a_:b_]
    j = int(np.argmin(seg))
    depth = (crown - seg[j]) / crown * 100
    below = seg < crown * 0.9
    run = 0
    k = j
    while k < len(seg) and below[k]:
        run += 1; k += 1
    k = j - 1
    while k >= 0 and below[k]:
        run += 1; k -= 1
    print(f"interval {i} x {xs[i]}-{xs[i+1]} ({xs[i+1]-xs[i]} px): deepest minimum at x {a_+j}, "
          f"{depth:.1f} % below crown, dark band {run} px wide")
