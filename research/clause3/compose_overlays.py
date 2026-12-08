#!/usr/bin/env python3
"""Add a colour key to the harness overlays.

run.ts writes research/clause3/out/<frame>-overlay.png. The colours mean something
specific and the picture travels on its own, so the key is burned into the image
rather than left in the console.

Usage:  python3 research/clause3/compose_overlays.py
"""
import glob
import os

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")

KEY = [
    ((226, 60, 52), "box: the shared detection box, handed to both columns"),
    ((52, 96, 220), "A: the application's current polygon (box x fixed ratio)"),
    ((24, 150, 96), "B: contour traced from image evidence, all four gates passed"),
    ((232, 140, 30), "B: contour found then rejected by a gate, no number printed"),
    ((0, 168, 190), "synthetic truth: the outline this frame was drawn from"),
    ((24, 150, 96), "tick row M D I C: boundary found (red tick: not found)"),
]


def font(size):
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def main():
    f = font(13)
    head = font(13)
    files = sorted(glob.glob(os.path.join(OUT, "*-overlay.png")))
    if not files:
        raise SystemExit("no overlays found; run `tsx research/clause3/run.ts` first")
    for path in files:
        im = Image.open(path).convert("RGB")
        bar_h = 18 * len(KEY) + 34
        out = Image.new("RGB", (max(im.width, 640), im.height + bar_h), (250, 250, 248))
        out.paste(im, (0, 0))
        d = ImageDraw.Draw(out)
        y = im.height + 8
        d.text((10, y), "SYNTHETIC FRAME - NOT CLINICAL. No annotated clinical ground truth exists.", font=head, fill=(140, 20, 20))
        y += 20
        for colour, label in KEY:
            d.rectangle([10, y + 2, 24, y + 12], fill=colour)
            d.text((32, y), label, font=f, fill=(30, 30, 30))
            y += 18
        out.save(path)


SHEET_FRAMES = ["01_base", "08_crowded", "13_shapes"]


def handcheck_sheet(out_dir):
    """Three frames at the same scale, the crown count printed beside each, and two separate
    annotator columns. The checks are deliberately left empty: they are a person's, and filling
    them in myself would be the exact thing the criterion is guarding against."""
    import json as _json

    rep = _json.load(open(os.path.join(out_dir, "report.json")))
    by_id = {f["frame"]: f for f in rep["frames"]}
    f = font(13)
    tiles = []
    for fid in SHEET_FRAMES:
        path = os.path.join(out_dir, f"{fid}-overlay.png")
        if not os.path.exists(path):
            continue
        im = Image.open(path).convert("RGB")
        rec = by_id.get(fid, {})
        st = rec.get("stats", {})
        cap = f"{fid}: crowns drawn {st.get('boxed', '?')} | contours printed {st.get('bContoured', '?')} | refused {st.get('bRefused', '?')}"
        tiles.append((im, cap))
    if not tiles:
        return
    w = max(t[0].width for t in tiles)
    h = sum(t[0].height + 34 for t in tiles)
    sheet = Image.new("RGB", (w, h + 30), (250, 250, 248))
    d = ImageDraw.Draw(sheet)
    d.text((10, 8), "HAND-CHECK SHEET: one contour per crown, centroid inside the crown, count matching the crowns present.", font=f, fill=(20, 20, 20))
    y = 30
    for im, cap in tiles:
        sheet.paste(im, (0, y))
        d.rectangle([0, y + im.height, w, y + im.height + 32], fill=(240, 240, 236))
        d.text((10, y + im.height + 8), cap, font=f, fill=(20, 20, 20))
        y += im.height + 34
    sheet.save(os.path.join(out_dir, "handcheck-sheet.png"))

    rows = []
    for fid in SHEET_FRAMES:
        rec = by_id.get(fid, {})
        st = rec.get("stats", {})
        rows.append(
            f"| {fid} | {st.get('boxed', '?')} | {st.get('bContoured', '?')} |  |  |  |  |  |"
        )
    record = [
        "# Hand check record",
        "",
        "Two people, separately, without seeing each other's answers. One row per frame per annotator.",
        "The printed counts are what the harness produced; the hand counts are what a person sees in the picture.",
        "",
        "The columns below are EMPTY. They are a person's judgement and filling them in from the code would",
        "defeat the check. Until they are filled, the criterion 'hand-checked overlays across at least three",
        "frames from at least two people' is NOT met, and this file is the evidence that it is not met yet.",
        "",
        "| frame | printed crowns | printed contours | annotator 1: crowns seen | annotator 1: centroid inside? | annotator 1: agree? | annotator 2: crowns seen | annotator 2: agree? |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ] + rows
    open(os.path.join(out_dir, "handcheck-record.md"), "w").write("\n".join(record) + "\n")


if __name__ == "__main__":
    main()
    handcheck_sheet(OUT)
