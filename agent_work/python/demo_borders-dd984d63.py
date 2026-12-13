"""python demo_borders.py in.jpg out.png [--strip] [--y0 N]  : draws the four borders per tooth on the photo."""
import sys, numpy as np, cv2
from dsd_pipeline import run_frame
from dsd_mouth import strip_marks
if __name__ == "__main__":
    bgr = cv2.imread(sys.argv[1]); y0 = int(sys.argv[sys.argv.index("--y0") + 1]) if "--y0" in sys.argv else 0
    rgb = bgr[y0:, :, ::-1].astype(float)
    if "--strip" in sys.argv: rgb = strip_marks(rgb)
    r = run_frame(rgb); out = np.ascontiguousarray(rgb[..., ::-1].astype(np.uint8))
    if r["status"] != "ok": print(r["status"], r["reason"]); cv2.imwrite(sys.argv[2], out); raise SystemExit
    for t in r["teeth"]:
        if t["outline"] is not None: cv2.polylines(out, [t["outline"].astype(np.int32)], True, (255, 255, 255), 2)
        if t["margin"] is not None:
            col = (0, 215, 255) if t["margin_kind"] == "free_gingival_margin" else (255, 120, 0)
            cv2.polylines(out, [t["margin"].astype(np.int32)], False, col, 2)
        if t["zenith"] is not None: cv2.circle(out, tuple(int(v) for v in t["zenith"]), 6, (0, 0, 255), -1)
        if t["incisal"] is not None: cv2.polylines(out, [t["incisal"].astype(np.int32)], False, (255, 0, 255), 2)
    for w in r["walls"]:
        if w["xy"] is not None: cv2.polylines(out, [w["xy"].astype(np.int32)], False, (0, 220, 0) if w["status"] == "TRACED" else (0, 140, 255), 2)
    cv2.imwrite(sys.argv[2], out)
    print("roll", round(r["roll_deg"], 1), "asym", round(r["aperture_asymmetry"], 2), "lip-proto", r["proto_ok"])
    for t in r["teeth"]: print(t["label"], t["margin_kind"], "d_lip", None if t["d_lip"] is None else round(t["d_lip"], 2), t["wall_status"], "zenith" if t["zenith"] is not None else "-")
