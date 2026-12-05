"""Build boundary patches from the TeethFrontView COCO segmentation set (CC BY 4.0).

Positive: x where two adjacent tooth masks meet, or the outer edge of an end tooth.
Negative: x inside the row that is far from every tooth boundary (gum, mid-tooth, lip).

Patch: strip of width 1.0 * median tooth width centred on x, height = row y range,
resized to 32x64 grayscale, mean/std normalised.
"""
import json, os, sys, numpy as np
from PIL import Image, ImageDraw

SRC = "/tmp/rf/tfv"
OUT = "/tmp/rf/patches"
PW, PH = 32, 64

def load(split):
    d = json.load(open(f"{SRC}/{split}/_annotations.coco.json"))
    cats = {c["id"]: c["name"] for c in d["categories"]}
    by_img = {}
    for a in d["annotations"]:
        name = cats[a["category_id"]]
        if name == "teeth":
            continue
        arch = "up" if "Upper" in name else ("lo" if "Lower" in name else None)
        if arch is None:
            continue
        by_img.setdefault(a["image_id"], []).append((arch, a["segmentation"], a["bbox"]))
    return d, by_img

def patches_for(img_path, teeth):
    im = Image.open(img_path).convert("L")
    W, H = im.size
    px = im.load()
    out = []
    for arch in ("up", "lo"):
        ts = [t for t in teeth if t[0] == arch]
        if len(ts) < 3:
            continue
        rows = [t[2] for t in ts]  # bbox x,y,w,h
        widths = [b[2] for b in rows]
        mw = float(np.median(widths))
        if mw < 8:
            continue
        y0 = min(b[1] for b in rows); y1 = max(b[1] + b[3] for b in rows)
        x0 = min(b[0] for b in rows); x1 = max(b[0] + b[2] for b in rows)
        order = sorted(range(len(ts)), key=lambda i: rows[i][0] + rows[i][2] / 2)
        pos = []
        for k in range(len(order) - 1):
            a, b = rows[order[k]], rows[order[k + 1]]
            ax1, bx0 = a[0] + a[2], b[0]
            if abs(bx0 - ax1) > 0.35 * mw:
                continue
            pos.append((max(a[0], b[0]) + min(ax1, bx0)) / 2 if bx0 < ax1 else (ax1 + bx0) / 2)
        pos.append(rows[order[0]][0])
        last = rows[order[-1]]; pos.append(last[0] + last[2])
        pos = [x for x in pos if x0 - mw <= x <= x1 + mw]
        if len(pos) < 3:
            continue
        half = mw / 2
        def crop(cx):
            l = int(round(cx - half)); r = int(round(cx + half))
            t = int(round(y0)); b = int(round(y1))
            l = max(0, l); r = min(W, r); t = max(0, t); b = min(H, b)
            if r - l < 6 or b - t < 6:
                return None
            box = im.crop((l, t, r, b)).resize((PW, PH), Image.BILINEAR)
            a = np.asarray(box, dtype=np.float32) / 255.0
            m, s = a.mean(), a.std() + 1e-3
            return ((a - m) / s).astype(np.float32)
        for cx in pos:
            p = crop(cx)
            if p is not None:
                out.append((p, 1))
        rng = np.random.default_rng(int(abs(hash((img_path, arch))) % (2 ** 31)))
        tries = 0
        negs = 0
        while negs < len(pos) and tries < 40:
            tries += 1
            cx = float(rng.uniform(x0, x1))
            if min(abs(cx - x) for x in pos) < 0.45 * mw:
                continue
            p = crop(cx)
            if p is not None:
                out.append((p, 0)); negs += 1
    return out

def build(split, cap=None):
    d, by_img = load(split)
    imgs = {i["id"]: i["file_name"] for i in d["images"]}
    X, Y = [], []
    for iid, teeth in by_img.items():
        path = f"{SRC}/{split}/{imgs[iid]}"
        if not os.path.exists(path):
            continue
        for p, y in patches_for(path, teeth):
            X.append(p); Y.append(y)
        if cap and len(X) >= cap:
            break
    return np.stack(X), np.array(Y, dtype=np.float32)

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for split, cap in (("train", None), ("valid", None)):
        X, Y = build(split, cap)
        np.save(f"{OUT}/{split}_x.npy", X); np.save(f"{OUT}/{split}_y.npy", Y)
        print(split, X.shape, "pos", int(Y.sum()), "neg", int((1 - Y).sum()), flush=True)
