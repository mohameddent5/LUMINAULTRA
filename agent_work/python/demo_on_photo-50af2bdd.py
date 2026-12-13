"""Run dsd_contours on a screenshot that still carries the old overlay: strip cyan/orange/label pixels, inpaint,
analyse, draw. Usage: python demo_on_photo.py in.jpg out.png"""
import sys, numpy as np, cv2
from dsd_contours import analyze_frontal, industry_gate

def strip_overlay(bgr):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV); h, s, v = [hsv[..., i].astype(int) for i in range(3)]
    cyan = (h > 80) & (h < 105) & (s > 120) & (v > 150)
    orange = (h > 8) & (h < 25) & (s > 150) & (v > 170)
    m = (cyan | orange).astype(np.uint8)
    near = cv2.dilate(orange.astype(np.uint8), np.ones((25, 45), np.uint8)) > 0
    m |= (near & (v < 70)).astype(np.uint8)                      # black label boxes next to orange text
    m = cv2.dilate(m, np.ones((5, 5), np.uint8))
    return cv2.inpaint(bgr, m * 255, 4, cv2.INPAINT_TELEA), m

if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    bgr = cv2.imread(src); y0 = int(sys.argv[3]) if len(sys.argv) > 3 else 237
    photo = bgr[y0:]; clean, _ = strip_overlay(photo)
    rgb = clean[..., ::-1].astype(float)
    H, W = rgb.shape[:2]
    roi = tuple(int(v) for v in (sys.argv[4].split(",") if len(sys.argv) > 4 else (.12 * W, .10 * H, .88 * W, .80 * H)))
    mid = tuple(float(v) for v in sys.argv[5].split(",")) if len(sys.argv) > 5 else None
    res = analyze_frontal(rgb, roi, mid=mid)
    out = clean.copy()
    for t in res["teeth"]:
        col = (255, 200, 0) if t["status"] == "observed" else (0, 140, 255)
        if t["outline"] is not None:
            cv2.polylines(out, [t["outline"].astype(np.int32)], True, col, 2)
            c, d = t["axis"]; p0, p1 = c - d * 70, c + d * 70
            cv2.line(out, tuple(map(int, p0)), tuple(map(int, p1)), (0, 255, 255), 1, cv2.LINE_AA)
        cv2.putText(out, t["label"], (int((t["x_left"] + t["x_right"]) / 2) - 10, 25), cv2.FONT_HERSHEY_SIMPLEX, .6, col, 2)
    cv2.imwrite(dst, out); cv2.imwrite(dst.replace(".png", "_mask.png"), (res["mask"] * 255).astype(np.uint8))
    print("K", res["K"], "extent", res["extent"], "boundaries", res["boundaries"].tolist())
    for t in res["teeth"]:
        print(t["label"], round(t["width_ratio"], 2), round(t["seam_strength"], 2), t["status"])
    print(industry_gate(res))
