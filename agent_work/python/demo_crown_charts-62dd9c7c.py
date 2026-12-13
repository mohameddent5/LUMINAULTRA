"""python demo_crown_charts.py in.jpg out.png [--strip] [--y0 N]: canonical crown chart of every tooth (cervical top, incisal
bottom, left/right wall) from ONE frame, after specular + illumination normalisation. Accumulate many frames with
CrownHeatMap.update for the heat map."""
import sys, numpy as np, cv2
from dsd_pipeline import run_frame
from dsd_mouth import strip_marks
from dsd_contours import rgb_to_lab
from dsd_stable import ToothBorders, sample_chart, specular_mask, flatten_illumination, CrownHeatMap
if __name__ == "__main__":
    bgr = cv2.imread(sys.argv[1]); y0 = int(sys.argv[sys.argv.index("--y0") + 1]) if "--y0" in sys.argv else 0
    rgb = bgr[y0:, :, ::-1].astype(float)
    if "--strip" in sys.argv: rgb = strip_marks(rgb)
    r = run_frame(rgb)
    if r["status"] != "ok": print(r["status"], r["reason"]); raise SystemExit
    rot, bd = r["internal"]["rot"], r["internal"]["bd"]
    spec = specular_mask(rot); lab = rgb_to_lab(rot); lab[..., 0] = flatten_illumination(lab[..., 0], 0.15 * rot.shape[1])
    tiles = []; hms = {}
    for k, t in enumerate(bd["teeth"]):
        wl, wr = bd["walls"][k], bd["walls"][k + 1]
        if "incisal_y" not in t or "coef" not in wl or "coef" not in wr: continue
        sc = t.get("scallop", {})
        yc = sc["curve"] if sc.get("ok") else (lambda x, mx=t["margin_x"], my=t["margin_y"]: np.interp(x, mx, my))
        yi = lambda x, ix=t["incisal_x"], iy=t["incisal_y"]: np.interp(x, ix, iy)
        b = ToothBorders(lambda y, c=wl["coef"]: np.polyval(c, y), lambda y, c=wr["coef"]: np.polyval(c, y), yc, yi,
                         y_init=0.5 * (np.mean(t["margin_y"]) + np.mean(t["incisal_y"])))
        patch, valid = sample_chart(lab, b, 32); sp, _ = sample_chart(spec.astype(float)[..., None], b, 32)
        hm = CrownHeatMap(32); hm.update(patch, valid, sp[..., 0] > 0.3, 0.8); hms[t["label"]] = hm
        # lab -> displayable: L only for the flattened chart
        L = np.clip(patch[..., 0], 0, 100) / 100 * 255; tile = np.stack([L] * 3, -1).astype(np.uint8)
        tile = cv2.resize(tile, (120, 120), interpolation=cv2.INTER_CUBIC); cv2.putText(tile, str(t["label"]), (4, 16), 0, .5, (0, 255, 255), 1)
        tiles.append(tile)
    cv2.imwrite(sys.argv[2], np.hstack(tiles) if tiles else np.zeros((10, 10, 3), np.uint8)); print("charts:", len(tiles))
