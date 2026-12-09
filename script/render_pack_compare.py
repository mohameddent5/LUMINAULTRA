"""Draw one photograph with his ink and the app's outline before and after the erosion, on the same crop.

The legend is the one he already has: white is his line, red is what the app drew before the fix, cyan is what it draws now. The
lines are the app's own: this script reads the contours script/trace-pack-masks.ts wrote, which imports the app's tracer and the
app's radius, and it never reads the tool's results.json, so a picture from here cannot show the tool's line as the app's.

Nothing is written into the pixels: no title, no caption, no legend. The colours carry the legend, as they do in the crops he has.

The crop is the bounding box of his ink and the app's outlines, plus a margin, at the photograph's own resolution and scaled by
--zoom. Pass --crop frame=x0,y0,x1,y1 to use another box instead (his crops were made elsewhere; their boxes are not in the pack).

THE PACK IS PRIVATE PATIENT DATA and is not in this repository. Only the pictures go where they are asked to go.

  python3 script/render_pack_compare.py --pack /path/to/dsd-reference-pack --work /tmp/work --frames 0621ea73,2f1b1473 --out /downloads
"""
import argparse, json, os, sys
from PIL import Image, ImageDraw

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COLOURS = {"ink": (255, 255, 255), "before": (255, 59, 48), "after": (0, 216, 255)}
HALO = (10, 12, 16)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", required=True)
    ap.add_argument("--work", required=True, help="the work directory trace-pack-masks.ts wrote traced.json into")
    ap.add_argument("--frames", required=True)
    ap.add_argument("--out", default="/downloads")
    ap.add_argument("--zoom", type=float, default=2.6)
    ap.add_argument("--margin", type=int, default=26)
    ap.add_argument("--crop", action="append", default=[], help="frame=x0,y0,x1,y1")
    ap.add_argument("--all-outlines", action="store_true", help="draw every traced mask, not only those matched to one of his teeth")
    a = ap.parse_args()
    pack = os.path.abspath(a.pack)
    if pack.startswith(REPO + os.sep):
        sys.exit("refusing to run on a pack inside the repository: it is private patient data and must stay out of the tree")
    crops = {}
    for spec in a.crop:
        frame, box = spec.split("=", 1)
        crops[frame] = tuple(int(v) for v in box.split(","))
    traced_all = json.load(open(os.path.join(a.work, "traced.json")))
    for frame in [f for f in a.frames.split(",") if f]:
        ink = json.load(open(os.path.join(pack, "ink", f"{frame}_contours.json")))["teeth"]
        masks = json.load(open(os.path.join(pack, "masks", frame, "masks.json")))["masks"]
        matched = {m["label"] for m in masks if m["matched_fdi"]}
        traced = [t for t in traced_all if t["frame"] == frame and (a.all_outlines or t["label"] in matched)]
        pts = [p for th in ink for p in th["points"]]
        for t in traced:
            for k in ("before", "after"):
                pts += t[k] or []
        img = Image.open(os.path.join(pack, "frames", f"image-{frame}.jpg")).convert("RGB")
        if frame in crops:
            box = crops[frame]
        else:
            xs = [p["x"] for p in pts]; ys = [p["y"] for p in pts]
            box = (max(0, int(min(xs)) - a.margin), max(0, int(min(ys)) - a.margin),
                   min(img.width, int(max(xs)) + a.margin), min(img.height, int(max(ys)) + a.margin))
        crop = img.crop(box)
        big = crop.resize((int(crop.width * a.zoom), int(crop.height * a.zoom)), Image.LANCZOS)
        d = ImageDraw.Draw(big)

        # Every line the same thin width, so a line drawn a fraction of a pixel outside another does not read as inside it: a thick
        # stroke centred on a path puts colour half its width on each side of the truth, which is what made the cyan look inside his
        # white band while the measurement had it outside. The 1 px halo is only there so white reads on enamel.
        W = 2

        def path(poly, colour):
            q = [((p["x"] - box[0]) * a.zoom, (p["y"] - box[1]) * a.zoom) for p in poly]
            q.append(q[0])
            d.line(q, fill=HALO, width=W + 2, joint="curve")
            d.line(q, fill=colour, width=W, joint="curve")

        for th in ink:
            path(th["points"], COLOURS["ink"])
        for t in traced:
            if t["before"]:
                path(t["before"], COLOURS["before"])
        for t in traced:
            if t["after"]:
                path(t["after"], COLOURS["after"])
        out = os.path.join(a.out, f"app-outline-{frame}.png")
        big.save(out)
        print(f"{frame}: crop {box} at {a.zoom}x -> {out} ({big.width}x{big.height}); outlines drawn {len(traced)} of "
              f"{sum(1 for t in traced_all if t['frame'] == frame)} masks, ink teeth {len(ink)}, radii {sorted({t['erosionPx'] for t in traced})}")


if __name__ == "__main__":
    main()
