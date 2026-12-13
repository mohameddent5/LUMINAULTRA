#!/usr/bin/env python3
"""ONE PHOTOGRAPH IN, THE APP'S OUTLINES OUT: AN OVERLAY IMAGE AND A JSON OF PIXEL COORDINATES.

    python3 script/tooth-outlines.py --photo /downloads/image-97e283cf.jpg --out /downloads/teeth-97e283cf

Writes <out>.png (the photo with one coloured outline per tooth and its index) and <out>.json (each outline in the
photograph's own pixel coordinates, with its box, its mask area and the timings). Nothing else is produced, and nothing
touches the app: no browser, no build, no server.

The pipeline is the one measured in research/dsd/SAM-CPU-MEASUREMENT.md and locked at its best end-to-end setting:

  1. OWLv2 (`google/owlv2-base-patch16-ensemble`) asked for "a tooth" at threshold 0.05, NMS at box IoU 0.55.
     No box refinement: at 0.05 the refinement costs one tooth and buys nothing (42 of 46 unrefined, 41 refined).
  2. One MobileSAM box prompt per box, using the app's own shipped ONNX files from client/public/models.
  3. Each kept mask eroded by a fixed 4 px, then the eroded boundary traced, simplified, and written out.

Measured on his ten per-tooth frames: 26 of 46 tooth-sized reference outlines usable at mask IoU >= 0.5 with the
4 px erosion (24 of 46 without it), median mask IoU 0.900, about 18 s per frame on CPU, 26.5 boxes per frame. The
42 of 46 that is sometimes quoted is the ceiling over every candidate box before the one-outline-per-tooth and row
rules; it is not what this tool emits.

WHAT THIS IS NOT
No identity: the labels are left-to-right indices, not FDI numbers, because the app's facial midline needs face
landmarks that are not in this repository. No clinical validation: one annotator, drawn frames, a detector being
diagnosed. Outlines are what the app would draw, not what a dentist would sign.

DEPENDENCIES (development only; the app ships none of them)
  pip install torch --index-url https://download.pytorch.org/whl/cpu
  pip install transformers scikit-image onnxruntime numpy pillow

Weights are read from the Hugging Face cache after the first run, so the first invocation also downloads about 600 MB
and later ones do not. There is no other state: every run is independent, and two runs on the same photo give the same
result.
"""
import argparse
import json
import os
import sys
import time

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi
from skimage import measure

# the locked operating point
THRESHOLD = 0.05
NMS_IOU = 0.55
QUERY = "a tooth"
# a tooth outline is traced from a mask; drop specks and whole-frame masks
MIN_AREA_FRAC = 0.00015
MAX_AREA_FRAC = 0.25
# polygon simplification tolerance in px
SIMPLIFY_PX = 1.2

# EROSION, IN PX, APPLIED TO EVERY KEPT MASK BEFORE ITS BOUNDARY IS TRACED.
# Measured, not chosen. Against his ink on the ten scored frames the SAM mask sits outside by a median of 3.94 px with
# no erosion, and by +0.17 px at 4 px; the share of his boundary more than 3 px away from ours falls from 0.752 to
# 0.006 and the median mask IoU rises from 0.800 to 0.900. The bias is not the upsampling ratio: its correlation with
# the frame's width is -0.08 and with its height +0.08, and a rule fitted on half the frames and tested on the other
# half, radius = -0.0159 * the mask's width in SAM's 1024-pixel space + 5.160, only ever returns 3 to 5 px, so it buys
# a fraction of a pixel on the median and nothing on the failure mode below. Erosion is uniform, so it also moves the
# teeth that were already close: at 4 px the three closest references go 2.63, 2.36 and 1.59 px INSIDE his ink, from
# +1.35, +1.68 and +2.35 px outside, and the worst negative in the set is -2.63 px. That residual is known and is not
# corrected here. A line slightly inside his ink on a tooth that was already right is the price of a line off the gum
# on the teeth that were not.
#
# THIS RADIUS BELONGS TO THIS BOX SOURCE, NOT TO THE TOOTH. It was fitted where the boxes come from OWLv2 at 0.05, whose
# boxes are loose enough that SAM overshoots onto the gum. Prompt the same MobileSAM with the app's own tight per-tooth
# instances and the same measurement gives a different answer: 0 px sits +5.30 px outside his ink, 2 px gives IoU 0.898
# and 0.838 within 3 px, 4 px gives 0.883 and 0.800 and lands 3.52 px INSIDE. That path wants 2 px. The relation is
# about 2.2 px of signed distance per pixel of radius, not one to one, so do not carry this number to another box source:
# measure it there. A mask path that lands outside his ink wants shrinking and one that lands inside wants growing, and
# the sign is the diagnostic. research/dsd/APP-SEGMENTER-MASKS.md has both measurements.
EROSION_PX_OWLV2_BOXES = 4

COLOURS = [
    (255, 64, 64), (64, 200, 255), (255, 220, 0), (170, 90, 255), (60, 255, 120), (255, 130, 0),
    (0, 255, 230), (255, 0, 190), (140, 255, 0), (0, 140, 255), (255, 255, 255), (200, 40, 40),
    (40, 160, 90), (200, 160, 255), (255, 200, 160), (120, 120, 255), (255, 120, 200), (0, 200, 160),
]


def box_iou(a, b):
    x0, y0, x1, y1 = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, x1 - x0) * max(0.0, y1 - y0)
    ar = lambda q: max(0.0, q[2] - q[0]) * max(0.0, q[3] - q[1])
    return inter / (ar(a) + ar(b) - inter + 1e-9)


def boxes_from_output(out, input_hw, image_wh):
    """The detector's boxes in the photograph's own pixels, from the padded network input.

    OWLv2's boxes are normalised to the network input, not to the photograph. Owlv2Processor scales the long
    side to that input (960 by default) and pads the rest bottom and right, so a normalised coordinate
    multiplied by the photograph's width and height is only right on a square frame. transformers'
    post_process_* helpers do exactly that multiplication, which is why a 1280x824 frame came back with every
    box about 100 px above the teeth (b073d815, transformers 4.46.3), and why the same call silently returns
    garbage boxes on any non-square frame in that version. Unpad and unscale here, explicitly, so this script
    does not depend on what the installed version does inside the library call.
    """
    import torch

    in_h, in_w = input_hw
    W, H = image_wh
    scale = min(in_w / float(W), in_h / float(H))     # the processor's resize: long side to the network input
    # the photograph sits at 0,0 of the padded input and the padding is bottom and right; measured on
    # transformers 4.46.3. If a future version centres the pad, this pair of zeros is the only line to change.
    pad_x, pad_y = 0.0, 0.0
    scores = torch.sigmoid(out.logits[0])[:, 0]
    b = out.pred_boxes[0]
    cx, cy, bw, bh = b[:, 0], b[:, 1], b[:, 2], b[:, 3]
    x0 = torch.clamp(((cx - bw / 2) * in_w - pad_x) / scale, 0, W)
    x1 = torch.clamp(((cx + bw / 2) * in_w - pad_x) / scale, 0, W)
    y0 = torch.clamp(((cy - bh / 2) * in_h - pad_y) / scale, 0, H)
    y1 = torch.clamp(((cy + bh / 2) * in_h - pad_y) / scale, 0, H)
    rows = [(float(s), [float(a) for a in (p0, p1, q0, q1)])
            for s, p0, p1, q0, q1 in zip(scores, x0, y0, x1, y1) if float(s) >= THRESHOLD]
    return sorted(rows, key=lambda t: -t[0])


def detect_boxes(img, models_note):
    """OWLv2, one text query, the locked threshold and NMS."""
    import torch
    from transformers import Owlv2ForObjectDetection, Owlv2Processor

    t0 = time.time()
    proc = Owlv2Processor.from_pretrained("google/owlv2-base-patch16-ensemble")
    model = Owlv2ForObjectDetection.from_pretrained("google/owlv2-base-patch16-ensemble").eval()
    t_load = time.time() - t0
    W, H = img.size
    t1 = time.time()
    inp = proc(text=[[QUERY]], images=img, return_tensors="pt")
    with torch.no_grad():
        out = model(**inp)
    raw = boxes_from_output(out, tuple(inp["pixel_values"].shape[-2:]), (W, H))
    keep = []
    for s, b in raw:
        if all(box_iou(b, k[1]) < NMS_IOU for k in keep):
            keep.append((s, b))
    return keep, dict(detector_load_s=round(t_load, 2), detector_s=round(time.time() - t1, 2),
                      boxes_before_nms=len(raw), models=models_note)


def sam_masks(img, boxes, models_dir):
    """One MobileSAM box prompt per box, using the app's own ONNX files."""
    so = ort.SessionOptions()
    so.intra_op_num_threads = 4
    so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    t0 = time.time()
    enc = ort.InferenceSession(os.path.join(models_dir, "mobilesam_encoder.onnx"), so, providers=["CPUExecutionProvider"])
    dec = ort.InferenceSession(os.path.join(models_dir, "mobilesam_decoder.onnx"), so, providers=["CPUExecutionProvider"])
    t_load = time.time() - t0
    rgb = np.asarray(img.convert("RGB"))
    H, W = rgb.shape[:2]
    # SAM's own preprocessing: long side to 1024, zero padded bottom/right, prompts in that frame
    s = 1024.0 / max(H, W)
    nw, nh = int(round(W * s)), int(round(H * s))
    padded = np.zeros((1024, 1024, 3), np.uint8)
    padded[:nh, :nw] = np.asarray(Image.fromarray(rgb).resize((nw, nh), Image.BILINEAR))
    t1 = time.time()
    emb = enc.run(None, {"input_image": padded.astype(np.float32)})[0]
    t_enc = time.time() - t1
    masks = []
    t2 = time.time()
    for _, b in boxes:
        pc = np.array([[[b[0] * s, b[1] * s], [b[2] * s, b[3] * s]]], np.float32)
        o = dec.run(None, {
            "image_embeddings": emb,
            "point_coords": pc,
            "point_labels": np.array([[2, 3]], np.float32),
            "mask_input": np.zeros((1, 1, 256, 256), np.float32),
            "has_mask_input": np.array([0], np.float32),
            "orig_im_size": np.array([H, W], np.float32),
        })
        masks.append(o[0][0, 0] > 0.0)
    return masks, dict(sam_load_s=round(t_load, 2), encoder_s=round(t_enc, 2), decoder_s=round(time.time() - t2, 2),
                       masks=len(masks))


def disk(r):
    """A filled disk of radius r, for a binary erosion."""
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return (x * x + y * y) <= r * r


def outline_of(mask):
    """The mask's outer boundary as an ordered, simplified polygon in pixel coordinates."""
    pad = np.pad(mask.astype(np.uint8), 1)
    contours = measure.find_contours(pad, 0.5)
    if not contours:
        return []
    c = max(contours, key=len) - 1.0                      # back to the mask's own coordinates
    poly = np.stack([c[:, 1], c[:, 0]], axis=1)           # (x, y)
    # simplify: keep every point that is more than SIMPLIFY_PX from the chord it sits on
    keep = [0]
    i = 0
    n = len(poly)
    while i < n - 1:
        j = i + 1
        while j < n - 1:
            a, b = poly[i], poly[j + 1]
            ab = b - a
            L = np.hypot(*ab)
            if L < 1e-6:
                j += 1
                continue
            d = np.abs(np.cross(ab, poly[i + 1:j + 1] - a)) / L
            if d.max() > SIMPLIFY_PX:
                break
            j += 1
        keep.append(j)
        i = j
    return [[round(float(poly[k][0]), 1), round(float(poly[k][1]), 1)] for k in keep]


def main():
    ap = argparse.ArgumentParser(description="one photograph in, the app's tooth outlines out")
    ap.add_argument("--photo", required=True)
    ap.add_argument("--out", required=True, help="output prefix; writes <out>.png and <out>.json")
    ap.add_argument("--models", default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                                                     "client", "public", "models"))
    a = ap.parse_args()
    if not os.path.exists(a.photo):
        sys.exit("no such photograph: %s" % a.photo)

    t_all = time.time()
    img = Image.open(a.photo).convert("RGB")
    W, H = img.size

    boxes, dmeta = detect_boxes(img, "owlv2-base-patch16-ensemble, query '%s'" % QUERY)
    masks, smeta = sam_masks(img, boxes, a.models)

    # the app's own tooth rule, applied to each mask: enamel is bright and neutral, lip and skin are redder
    rgb = np.asarray(img.convert("RGB")).astype(np.float32)
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    red = (rgb[:, :, 0] - rgb[:, :, 1]) / (lum + 1)
    lt0 = float(np.percentile(lum, 50)) * 0.95
    rt0 = float(np.percentile(red, 70))

    teeth = []
    for i, ((score, b), m) in enumerate(zip(boxes, masks)):
        area = int(m.sum())
        if area < MIN_AREA_FRAC * W * H or area > MAX_AREA_FRAC * W * H:
            continue
        if float(lum[m].mean()) < lt0 or float(red[m].mean()) > rt0:
            continue                                      # not enamel: lip, gum, skin, beard
        ys0, xs0 = np.nonzero(m)
        hh, ww = ys0.max() - ys0.min() + 1, xs0.max() - xs0.min() + 1
        if not (0.45 <= hh / max(1, ww) <= 4.0):
            continue
        poly = outline_of(m)
        if len(poly) < 6:
            continue
        ys, xs = np.nonzero(m)
        teeth.append(dict(_mask=m, _cx=float(xs.mean()), _cy=float(ys.mean()), _w=int(xs.max()-xs.min()+1),
                          _h=int(ys.max()-ys.min()+1),
            label="tooth_%02d" % (len(teeth) + 1),
            label_kind="left-to-right index, not FDI: the app's facial midline needs face landmarks this tool does not have",
            detector_score=round(score, 3),
            box=[int(round(b[0])), int(round(b[1])), int(round(b[2])), int(round(b[3]))],
            mask_box=[int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
            area_px=area,
            outline=poly,
        ))

    # one outline per tooth: drop a mask that overlaps a bigger one, then keep only the row the teeth are in
    teeth.sort(key=lambda t: -t["area_px"])
    kept = []
    for t in teeth:
        m = t["_mask"]
        if any((m & k["_mask"]).sum() / max(1, (m | k["_mask"]).sum()) >= 0.30 for k in kept):
            continue
        kept.append(t)
    if kept:
        cy = float(np.median([t["_cy"] for t in kept]))
        h = float(np.median([t["_h"] for t in kept]))
        w = float(np.median([t["_w"] for t in kept]))
        kept = [t for t in kept if abs(t["_cy"] - cy) <= 0.9 * h and t["_w"] <= 3.0 * w]
    kept.sort(key=lambda t: t["_cx"])
    teeth = kept

    # the measured fix: trace every kept outline from a mask eroded by EROSION_PX. The selection above is untouched,
    # so dedup and the row rule still see the raw masks; only the geometry that is written out changes.
    for t in teeth:
        er = ndi.binary_erosion(t["_mask"], disk(EROSION_PX_OWLV2_BOXES), border_value=0)
        poly = outline_of(er) if er.sum() >= 0.5 * t["_mask"].sum() else []
        if len(poly) >= 6:
            t["outline"] = poly
            t["erosion_px"] = EROSION_PX_OWLV2_BOXES
        else:
            t["erosion_px"] = 0                            # too small to erode without eating the tooth

    for i, t in enumerate(teeth):
        for k in ("_mask", "_cx", "_cy", "_w", "_h"):
            t.pop(k, None)
        t["label"] = "tooth_%02d" % (i + 1)

    # one colour per tooth, drawn on the photo at 1:1, plus a 2x crop of the teeth for inspection
    over = img.copy()
    dr = ImageDraw.Draw(over)
    for i, t in enumerate(teeth):
        col = COLOURS[i % len(COLOURS)]
        pts = [tuple(p) for p in t["outline"]]
        dr.line(pts + [pts[0]], fill=col, width=2)
        bx = t["box"]
        dr.text((bx[0] + 2, max(0, bx[1] - 12)), t["label"].replace("tooth_", ""), fill=col)
    over.save(a.out + ".png")

    ys = [t["box"][1] for t in teeth] + [t["box"][3] for t in teeth]
    xs = [t["box"][0] for t in teeth] + [t["box"][2] for t in teeth]
    if ys:
        y0, y1 = max(0, min(ys) - 30), min(H, max(ys) + 30)
        x0, x1 = max(0, min(xs) - 30), min(W, max(xs) + 30)
        crop = over.crop((x0, y0, x1, y1))
        crop = crop.resize((crop.width * 2, crop.height * 2), Image.LANCZOS)
        crop.save(a.out + "-crop.png")

    meta = dict(photo=os.path.abspath(a.photo), width=W, height=H,
                pipeline="OWLv2 boxes -> MobileSAM masks -> traced outlines",
                threshold=THRESHOLD, nms_iou=NMS_IOU, query=QUERY,
                box_refinement=False, erosion_px=EROSION_PX_OWLV2_BOXES,
                measured="26 of 46 tooth-sized references usable at IoU >= 0.5 with the 4 px erosion, 24 of 46 "
                         "without it, on the ten scored frames; median mask IoU 0.900, median signed distance to "
                         "his boundary +0.17 px, worst -2.63 px",
                not_clinical="one annotator, drawn frames, a detector being diagnosed; not validation",
                teeth=teeth, counts=dict(teeth=len(teeth)),
                timing=dict(total_s=round(time.time() - t_all, 2), **dmeta, **smeta))
    with open(a.out + ".json", "w") as f:
        json.dump(meta, f, indent=1)

    print("%s  %dx%d  %d outlines  %.1f s" % (a.out, W, H, len(teeth), time.time() - t_all))
    print("  overlay  %s.png" % a.out)
    print("  crop     %s-crop.png" % a.out)
    print("  outlines %s.json" % a.out)
    print("  timing   detector %.1f s, encoder %.1f s, decoder %.1f s" % (dmeta["detector_s"], smeta["encoder_s"],
                                                                        smeta["decoder_s"]))


if __name__ == "__main__":
    main()
