"""Full-frame demo: python demo_full_frame.py in.jpg out.png [--strip]   (--strip removes hand-drawn marks first)"""
import sys, numpy as np, cv2
from dsd_mouth import analyze_photo, strip_marks

if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    bgr = cv2.imread(src); rgb = bgr[..., ::-1].astype(float)
    if "--strip" in sys.argv:
        rgb = strip_marks(rgb)
    r = analyze_photo(rgb)
    out = np.ascontiguousarray(rgb[..., ::-1].astype(np.uint8))
    if r["status"] != "ok":
        print(r["status"], r["reason"]); cv2.imwrite(dst, out); raise SystemExit
    cnt, _ = cv2.findContours(r["aperture"]["mask"].astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(out, cnt, -1, (0, 200, 0), 2)
    for t in r["teeth"]:
        if t["outline_photo"] is None:
            continue
        col = (255, 200, 0) if t["status"] == "observed" else (0, 140, 255)
        cv2.polylines(out, [t["outline_photo"].astype(np.int32)], True, col, 2)
        c = t["outline_photo"].mean(0); cv2.putText(out, t["label"], (int(c[0]) - 12, int(c[1]) - 8), 0, .55, col, 2)
    cv2.imwrite(dst, out)
    print("source", r["aperture"]["source"], "bbox", r["aperture"]["bbox"], "roll", round(r["roll_deg"], 1),
          "width_asym", round(r["oblique_log_ratio"], 2), "aperture_asym", round(r["aperture_asymmetry"], 2),
          "OBLIQUE (numbers invalid)" if r["oblique"] else "frontal")
    for t in r["teeth"]:
        print(t["label"], round(t["width_ratio"], 2), t["status"])
    print(r["gate"])
