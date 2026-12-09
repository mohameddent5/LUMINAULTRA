"""Measure the mask erosion against his ink, on the reference pack, with the app's own tracer.

This is the instrument the pack's README describes, written out here because it has to run on this machine:

  * Mask IoU. His polygon and our outline are rasterised into the photograph's pixel grid, and the intersection over union of
    the filled masks is taken. A reference is usable when the best produced outline reaches IoU >= 0.5 against it.
  * Signed distance. Our boundary is sampled at 320 points, each one's distance to his polygon boundary is measured, and the
    sign comes from whether the sample falls inside his polygon: positive means our outline is outside his ink.
  * Share of his boundary within 3 px. His boundary is sampled at 320 points, and for each the distance to our outline is
    measured; the share at most 3 px is reported.

The tracing is done by the app itself (script/trace-pack-masks.ts imports the app's tracer and the radius the app ships), so a
number from here is a number about the app, not about a re-implementation of it.

What that does not say: the app's own segmenter is not in this loop. It cannot be run headlessly here, so nothing this script
prints measures the app end to end. The app's side of every comparison is the app's tracer and the app's radius applied to the
same masks, which means a number here says what the app does to a mask it is handed, not what it would pick from the
photograph. The rendered comparisons on his frames carry the same limit. The fixture says this too, beside the numbers
(script/fixtures/erosion-pack-numbers.json, "limits"), so a reader who takes a number from there cannot miss it.

Controls, run before any number is believed: circles of known radius give IoU 0.9241 against the analytic 0.9246, and signed
distance +2.0, +5.0, -3.0, -2.0 px exactly as drawn, with the within-3-px share 1.0, 0.0, 1.0. A point exactly 3.0 px away
counts as within 3 px, which is why a circle 3 px inside his ink reports a share near 0.4 rather than 0.

THE PACK IS PRIVATE PATIENT DATA and is not in this repository. This script reads it where it is and refuses to run on a pack
inside the tree. Only the numbers it prints are committed; the frames, the masks and his ink never are.

  python3 script/measure_erosion_pack.py --pack /path/to/dsd-reference-pack --work /tmp/dsd-work --out numbers.json
"""
import argparse, json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

N = 320
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def densify(pts, step=0.25):
    p = np.asarray(pts, float)
    q = np.vstack([p, p[:1]])
    out = []
    for a, b in zip(q[:-1], q[1:]):
        d = math.hypot(*(b - a))
        k = max(1, int(math.ceil(d / step)))
        for i in range(k):
            out.append(a + (b - a) * (i / k))
    return np.asarray(out)


def resample(pts, n=N):
    p = np.asarray(pts, float)
    q = np.vstack([p, p[:1]])
    seg = np.hypot(*(q[1:] - q[:-1]).T)
    cum = np.concatenate([[0], np.cumsum(seg)])
    total = cum[-1]
    if total <= 0:
        return p[:1].repeat(n, 0)
    out = []
    for x in np.linspace(0, total, n, endpoint=False):
        i = min(np.searchsorted(cum, x, side="right") - 1, len(seg) - 1)
        f = (x - cum[i]) / seg[i] if seg[i] > 0 else 0
        out.append(q[i] + (q[i + 1] - q[i]) * f)
    return np.asarray(out)


def filled(pts, w, h):
    im = Image.new("1", (w, h), 0)
    ImageDraw.Draw(im).polygon([(float(x), float(y)) for x, y in pts], fill=1)
    return np.array(im, bool)


def iou(a, b):
    inter = np.count_nonzero(a & b)
    uni = np.count_nonzero(a | b)
    return inter / uni if uni else 0.0


def measure(his, ours, w, h):
    hisFill = filled(his, w, h)
    hisTree = cKDTree(densify(his))
    ourTree = cKDTree(densify(ours))
    s = resample(ours)
    d, _ = hisTree.query(s)
    inside = np.array([hisFill[min(max(int(round(y)), 0), h - 1), min(max(int(round(x)), 0), w - 1)] for x, y in s])
    signed = np.where(inside, -d, d)
    d2, _ = ourTree.query(resample(his))
    return {"iou": round(float(iou(filled(ours, w, h), hisFill)), 3),
            "usable": bool(iou(filled(ours, w, h), hisFill) >= 0.5),
            "median_signed_px": round(float(np.median(signed)), 2),
            "within3_px": round(float(np.mean(d2 <= 3.0)), 3)}


def decode(pack, work):
    os.makedirs(os.path.join(work, "raw"), exist_ok=True)
    man = []
    for fr in sorted(os.listdir(os.path.join(pack, "masks"))):
        d = os.path.join(pack, "masks", fr)
        if not os.path.isdir(d):
            continue
        mj = json.load(open(os.path.join(d, "masks.json")))
        for m in mj["masks"]:
            g = Image.open(os.path.join(pack, m["file"])).convert("L")
            w, h = g.size
            a = (np.array(g) > 127).astype(np.uint8) * 255
            binp = os.path.join(work, "raw", f"{fr}_{m['label']}.bin")
            a.tofile(binp)
            man.append({"frame": fr, "label": m["label"], "w": w, "h": h, "bin": binp,
                        "frame_w": mj["width"], "frame_h": mj["height"], "matched_fdi": m["matched_fdi"]})
    json.dump(man, open(os.path.join(work, "manifest.json"), "w"))
    return man


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", required=True)
    ap.add_argument("--work", default="/tmp/dsd-erosion-work")
    ap.add_argument("--out", default=None)
    ap.add_argument("--radius", default=None, help="override the shipped radius, for a sweep")
    a = ap.parse_args()
    pack = os.path.abspath(a.pack)
    if pack.startswith(REPO + os.sep):
        sys.exit("refusing to run on a pack inside the repository: the pack is private patient data and must stay out of the tree")
    work = os.path.abspath(a.work)
    os.makedirs(work, exist_ok=True)
    man = decode(pack, work)
    cmd = ["npx", "tsx", os.path.join(REPO, "script", "trace-pack-masks.ts"), "--work", work]
    if a.radius is not None:
        cmd += ["--radius", str(a.radius)]
    subprocess.run(cmd, check=True, cwd=REPO)
    traced = json.load(open(os.path.join(work, "traced.json")))
    frames = {}
    for t in traced:
        frames.setdefault(t["frame"], []).append(t)
    ink = {}
    for f in os.listdir(os.path.join(pack, "ink")):
        if f.endswith("_contours.json"):
            ink[f.replace("_contours.json", "")] = json.load(open(os.path.join(pack, "ink", f)))["teeth"]
    refs = json.load(open(os.path.join(pack, "results.json")))

    rows = []
    for r in refs:
        fr, fdi = r["frame"], r["fdi"]
        row = {"frame": fr, "fdi": fdi}
        rows.append(row)
        his = next((t for t in ink.get(fr, []) if t["fdi"] == fdi), None)
        if his is None:
            row["note"] = "no ink polygon for this fdi"
            continue
        w, h = frames[fr][0]["w"], frames[fr][0]["h"]
        hisP = np.asarray([(p["x"], p["y"]) for p in his["points"]], float)
        for cond in ("before", "after"):
            best = None
            for t in frames[fr]:
                poly = t[cond]
                if not poly:
                    continue
                P = np.asarray([(p["x"], p["y"]) for p in poly], float)
                o = iou(filled(P, w, h), filled(hisP, w, h))
                if best is None or o > best["iou"]:
                    best = {"iou": o, "P": P, "label": t["label"], "erosionPx": t["erosionPx"]}
            if best is None:
                row[cond] = {"iou": 0.0, "usable": False, "median_signed_px": None, "within3_px": None, "label": None}
                continue
            m = measure(hisP, best["P"], w, h)
            m.update(label=best["label"], erosionPx=best["erosionPx"],
                     tool_iou=r[cond]["iou"], tool_signed=r[cond]["median_signed_px"], tool_within3=r[cond]["within3_px"])
            row[cond] = m

    ok = [x for x in rows if "before" in x]
    agg = {}
    for cond in ("before", "after"):
        us = [x for x in ok if x[cond]["usable"]]
        agg[cond] = {"usable": len(us), "of": len(ok),
                     "median_iou_usable": round(float(np.median([x[cond]["iou"] for x in us])), 3),
                     "median_signed_px_usable": round(float(np.median([x[cond]["median_signed_px"] for x in us])), 2),
                     "median_within3_usable": round(float(np.median([x[cond]["within3_px"] for x in us])), 3),
                     "mean_within3_over_all": round(float(np.mean([x[cond]["within3_px"] or 0 for x in ok])), 3)}
    per_frame = {}
    for fr in sorted(frames):
        rs = [x for x in ok if x["frame"] == fr]
        ua = [x for x in rs if x["after"]["usable"]]
        ub = [x for x in rs if x["before"]["usable"]]
        med = lambda v: round(float(np.median(v)), 3) if v else None
        per_frame[fr] = {"references": len(rs), "usable_before": len(ub), "usable_after": len(ua),
                         "app_signed_before": med([x["before"]["median_signed_px"] for x in ub]),
                         "app_signed_after": med([x["after"]["median_signed_px"] for x in ua]),
                         "app_within3_before": med([x["before"]["within3_px"] for x in ub]),
                         "app_within3_after": med([x["after"]["within3_px"] for x in ua])}
    radii = {}
    for t in traced:
        radii[str(t["erosionPx"])] = radii.get(str(t["erosionPx"]), 0) + 1
    out = {"pack_masks": len(traced), "references": len(ok), "radius_used": radii,
           "aggregate": agg, "per_frame": per_frame,
           "no_contour": [{"frame": t["frame"], "label": t["label"], "fdi": t["matched_fdi"], "why": t.get("refused")} for t in traced if not t["after"]],
           "no_contour_before": [{"frame": t["frame"], "label": t["label"], "fdi": t["matched_fdi"]} for t in traced if not t["before"]],
           "masks_in_pieces": [{"frame": t["frame"], "label": t["label"], "fdi": t["matched_fdi"], **t["fragments"]} for t in traced if t.get("fragments")],
           "radius_reduced": [{"frame": t["frame"], "label": t["label"], "fdi": t["matched_fdi"], "asked": t["askedPx"], "used": t["erosionPx"]} for t in traced if t["erosionPx"] != t["askedPx"]],
           "per_reference": rows}
    print(json.dumps({k: out[k] for k in ("pack_masks", "references", "radius_used", "aggregate")}, indent=1))
    if a.out:
        json.dump(out, open(a.out, "w"), indent=1)
        print("written:", a.out)


if __name__ == "__main__":
    main()
