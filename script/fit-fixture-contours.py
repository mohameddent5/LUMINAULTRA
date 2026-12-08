"""RENDERER INPUT ONLY. Not detection, and it makes no detection claim.

The design renderer takes (clinical photograph, per-tooth closed contours) and draws the panel. To judge the drawing
without waiting on the detector, this script fits a coarse per-tooth contour to a frame inside hand-given spans:

  top     walking up from a seed point inside the crown, the first row that reads as gingiva (red excess above 95) or
          as shadow, which is the cervical margin;
  bottom  walking down from the same seed, the first row where the enamel's brightness falls away or the red excess
          rises, which is the incisal edge - not the lower arch, because the scan stops at the first shadow;
  walls   the span edges, which are the interproximal contacts.

Both curves are then fitted with a smoothing spline and the whole contour is downsampled to about 30 points, so the input
is as coarse and lumpy as a traced contour really is. The point of the fixture is to prove the renderer smooths coarse
input without moving it.

Usage: python3 script/fit-fixture-contours.py <photo> <spans.json> <out.json>
  spans.json: [{"fdi": 11, "x0": 520, "x1": 746, "seed": 330}, ...]   seed = a y inside the crown
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy.interpolate import UnivariateSpline


def fields(im):
    a = np.asarray(im.convert("RGB")).astype(float)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    ex = R - (G + B) / 2.0
    v = a.max(axis=2)
    return ex, v


def margin_up(ex, v, x, seed, stop):
    for y in range(seed, stop, -1):
        if ex[y, x] > 95 or v[y, x] < 150:
            return y + 1
    return None


def margin_down(ex, v, x, seed, stop, vref):
    for y in range(seed, stop):
        if ex[y, x] > 95 or v[y, x] < vref * 0.86:
            return y - 1
    return None


def resample_closed(pts, n):
    pts = np.asarray(pts, dtype=float)
    d = np.diff(np.vstack([pts, pts[:1]]), axis=0)
    seg = np.hypot(d[:, 0], d[:, 1])
    total = seg.sum()
    if total <= 0:
        return pts
    cum = np.concatenate([[0], np.cumsum(seg)])
    out = []
    for k in range(n):
        t = total * k / n
        i = min(int(np.searchsorted(cum, t, side="right") - 1), len(seg) - 1)
        f = (t - cum[i]) / seg[i] if seg[i] else 0
        out.append(pts[i] + (pts[(i + 1) % len(pts)] - pts[i]) * f)
    return np.asarray(out)


def main():
    photo, spans_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
    im = Image.open(photo).convert("RGB")
    ex, v = fields(im)
    H, W = v.shape
    spans = json.load(open(spans_path))
    teeth = []
    for s in spans:
        xs, tops, bots = [], [], []
        seed = s["seed"]
        for x in range(s["x0"], s["x1"] + 1):
            vref = float(np.median(v[seed - 6:seed + 6, max(0, x - 3):x + 4]))
            t = margin_up(ex, v, x, seed, max(0, s.get("ytop", seed - 160)))
            b = margin_down(ex, v, x, seed, min(H - 1, s.get("ybot", seed + 220)), vref)
            if t is None or b is None or b - t < 25:
                continue
            xs.append(x)
            tops.append(t)
            bots.append(b)
        if len(xs) < 0.6 * (s["x1"] - s["x0"] + 1):
            print("withheld", s["fdi"], "margins found on", len(xs), "columns")
            continue
        xs_k = np.array(xs, dtype=float)
        top_s = UnivariateSpline(xs_k, np.array(tops, dtype=float), s=len(xs_k) * 1.6 ** 2)
        bot_s = UnivariateSpline(xs_k, np.array(bots, dtype=float), s=len(xs_k) * 1.6 ** 2)
        tops = top_s(xs_k)
        bots = bot_s(xs_k)
        poly = [(x, tops[i]) for i, x in enumerate(xs)] + [(x, bots[i]) for i, x in reversed(list(enumerate(xs)))]
        pts = resample_closed(poly, s.get("n", 30))
        teeth.append({"fdi": s["fdi"], "points": [[round(float(p[0]), 1), round(float(p[1]), 1)] for p in pts]})
    json.dump(
        {"photo": photo.split("/")[-1], "note": "renderer input fixture, not a detection result", "teeth": teeth},
        open(out_path, "w"),
        indent=1,
    )
    print("wrote", out_path, len(teeth), "teeth")


if __name__ == "__main__":
    main()
