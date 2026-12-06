"""
Per-tooth instance masks from the app's own MobileSAM weights, then a width per row and a height of contour on each mask.

Every one-dimensional route failed and the single tooth-colour region could not separate two crowns, so this uses the
segmentation the app already ships (mobilesam_encoder.onnx and mobilesam_decoder.onnx, both in dist/public/models) to get
one mask per tooth.

His strokes are used ONLY as prompts, never as boundaries: the positive point is the centre of a tooth interval and the
negative points are the centres of its two neighbours, so the decoder is told which tooth to return and nothing about where
its edges are. The edges then come from the mask, which is what makes this independent in the way the earlier attempts were
not.

Per tooth mask: the width at a row is the mask's extent on that row, the height of contour is the row where that extent is
largest, and the printed width is the median over rows within 0.5 px of the maximum, with the plateau count as flatness.
Validation is unchanged: signed offsets of the mask's edges from his strokes, per tooth, in millimetres.

STATE: the encoder runs (1024 x 1024 x 3 in, 1 x 256 x 64 x 64 embeddings, about 2.8 s on this machine) but the decoder does
not respond to the prompts. Every prompt returns the whole frame - intersection over union about 1.0 and a mask covering 98
to 100 percent of the image - for coordinates in the resized space, in the original space, with the image scaled 0 to 1, 0 to
255 and 0 to 2, and with orig_im_size in either order. So the prompt transform is wrong, not the threshold: SAM pads the
longest side to 1024 rather than stretching, and the coordinates have to carry that pad offset. Until that is fixed these
masks are not a result and nothing here should be read as one.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import onnxruntime as ort

import annotation_reader as AR

MODELS = "dist/public/models"
FRAMES = [("wide", "/downloads/20261206_045504-33e2ed72.jpg"),
          ("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
          ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg"),
          ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg")]
SIX = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"]
SIDE = 1024


def encoder_session():
    return ort.InferenceSession(f"{MODELS}/mobilesam_encoder.onnx", providers=["CPUExecutionProvider"])


def decoder_session():
    return ort.InferenceSession(f"{MODELS}/mobilesam_decoder.onnx", providers=["CPUExecutionProvider"])


def preprocess(im):
    w, h = im.size
    scale = SIDE / max(w, h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    small = im.convert("RGB").resize((nw, nh), Image.BILINEAR)
    arr = np.asarray(small).astype(np.float32) / 255.0
    return arr, (w, h), (nw, nh)


def embed(enc, arr):
    out = enc.run(None, {"input_image": arr})[0]
    return out


def segment(dec, emb, pts, labels, orig):
    masks, iou, _low = dec.run(None, {
        "image_embeddings": emb,
        "point_coords": np.array([pts], dtype=np.float32),
        "point_labels": np.array([labels], dtype=np.float32),
        "mask_input": np.zeros((1, 1, 256, 256), dtype=np.float32),
        "has_mask_input": np.zeros((1,), dtype=np.float32),
        "orig_im_size": np.array(orig, dtype=np.float32),
    })
    j = int(np.argmax(iou[0]))
    return masks[0][j] > 0.0


strokes = {}
for r in json.load(open("/tmp/silhouette_mm.json")):
    strokes.setdefault(r["frame"], {})[r["label"]] = r["stroke_x"]
ks = {r["frame"]: r["k"] for r in json.load(open("/tmp/silhouette_mm.json"))}

enc, dec = encoder_session(), decoder_session()
out = []
for name, path in FRAMES:
    im = Image.open(path)
    a = np.asarray(im.convert("RGB")).astype(float)
    _c, blue, _r, _p = AR.masks(a)
    ys = np.where(blue.any(axis=1))[0]
    y0, y1 = int(ys.min()), int(ys.max())
    span = y1 - y0
    by0, by1 = y0 + int(0.2 * span), y1 - int(0.2 * span)
    ymid = (by0 + by1) // 2
    items = sorted(strokes.get(name, {}).items(), key=lambda kv: kv[1])
    xs = [x for _l, x in items]
    labels = [l for l, _x in items]
    k = ks[name]
    arr, orig, small = preprocess(im)
    sx, sy = small[0] / orig[0], small[1] / orig[1]
    emb = embed(enc, arr)
    teeth = []
    for i in range(len(xs) - 1):
        cx = (xs[i] + xs[i + 1]) / 2.0
        pts = [[cx * sx, ymid * sy]]
        labs = [1.0]
        if i > 0:
            pts.append([((xs[i - 1] + xs[i]) / 2.0) * sx, ymid * sy]); labs.append(0.0)
        if i + 2 < len(xs):
            pts.append([((xs[i + 1] + xs[i + 2]) / 2.0) * sx, ymid * sy]); labs.append(0.0)
        m = segment(dec, emb, pts, labs, orig)
        if m.shape != (orig[1], orig[0]):
            m = np.asarray(Image.fromarray(m.astype(np.uint8) * 255).resize(orig, Image.NEAREST)) > 0
        widths, ol, orr = [], [], []
        for y in range(by0, by1):
            cols = np.where(m[y])[0]
            if cols.size < 5:
                continue
            left, right = int(cols.min()), int(cols.max())
            if right - left <= 0:
                continue
            widths.append(right - left)
            ol.append(left - xs[i])
            orr.append(right - xs[i + 1])
        if not widths:
            continue
        w = np.array(widths, float)
        wmax = float(w.max())
        plateau = w >= wmax - 0.5
        teeth.append({"tooth": SIX[i] if len(xs) == 7 and i < 6 else labels[i] + " / " + labels[i + 1],
                      "contact_px": float(xs[i + 1] - xs[i]), "hoc_px": round(float(np.median(w[plateau])), 1),
                      "plateau_rows": int(plateau.sum()), "rows_found": len(widths), "band_rows": int(by1 - by0),
                      "left_off_mm": round(float(np.median(ol)) / k, 2),
                      "right_off_mm": round(float(np.median(orr)) / k, 2)})
    for t in teeth:
        t["hoc_mm"] = round(t["hoc_px"] / k, 2)
        t["contact_mm"] = round(t["contact_px"] / k, 2)
        t["diff_mm"] = round(t["hoc_mm"] - t["contact_mm"], 2)
    out.append({"frame": name, "k_px_per_mm": k, "teeth": teeth})
    print(json.dumps({"frame": name, "teeth": len(teeth)}))

with open("/tmp/mask_teeth.json", "w") as f:
    json.dump(out, f, indent=1)

print(f"\n{'frame':16} {'tooth':12} {'contact':>7} {'hoc':>6} {'diff':>6} {'plateau':>8} {'left mm':>8} {'right mm':>9}")
for f in out:
    for t in f["teeth"]:
        print(f"{f['frame']:16} {t['tooth']:12} {t['contact_mm']:7.2f} {t['hoc_mm']:6.2f} {t['diff_mm']:6.2f} "
              f"{t['plateau_rows']:8d} {t['left_off_mm']:8.2f} {t['right_off_mm']:9.2f}")

print("\nratios at the height of contour, from per-tooth masks")
for f in out:
    by = {t["tooth"]: t for t in f["teeth"]}
    r = {}
    for a_, b_ in (("canine L", "lateral L"), ("lateral L", "central L"),
                   ("central R", "lateral R"), ("lateral R", "canine R")):
        if a_ in by and b_ in by:
            r[f"{a_}/{b_}"] = round(by[a_]["hoc_px"] / by[b_]["hoc_px"], 3)
    print(f["frame"], json.dumps(r))
