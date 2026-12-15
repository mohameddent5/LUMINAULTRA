#!/usr/bin/env python3
"""Count traced outlines that are not crown-shaped, per photo and per tooth.

Criteria (the same numbers the refusal uses in client/src/lib/toothtrace/toothTrace.ts):
  aspect = outline bbox width / bbox height;  degenerate when aspect > 1.3 or aspect < 0.45
  fill   = polygon area / bbox area;          degenerate when fill < 0.35

HOW THE INPUT IS PRODUCED (17 photos, run once before the fix and once after it is deployed):
  For each photo in /downloads/image-*.jpg on https://luminaultra-sandy.vercel.app:
    1. load the photo and let detection finish
    2. step 3 (Share) -> open [data-testid=more-actions] -> [data-testid=save-case-pair]
       with URL.createObjectURL hooked and navigator.canShare forced false, so the
       -case.json blob is captured rather than shared
    3. save that JSON as /tmp/sweep/<photo>-<appversion>.json
  The export carries, per tooth, traced.outline_px (the raw traced outline, null when the
  trace was refused) and design.outline_px (the outline actually drawn).

USAGE
  python3 script/sweep-outlines.py /tmp/sweep/before /tmp/sweep/after
Each directory holds one or more *-case.json files. Prints per-file and total counts.
"""
import json, sys, glob, os

def metrics(pts):
    if not pts or len(pts) < 3:
        return None
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    w = max(xs) - min(xs); h = max(ys) - min(ys)
    a2 = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]; x2, y2 = pts[(i + 1) % len(pts)]
        a2 += x1 * y2 - x2 * y1
    area = abs(a2) / 2.0
    return {"w": w, "h": h,
            "aspect": (w / h) if h > 0.5 else float("inf"),
            "fill": (area / (w * h)) if w > 0.5 and h > 0.5 else 0.0}

def degenerate(m):
    return m is not None and (m["aspect"] > 1.3 or m["aspect"] < 0.45 or m["fill"] < 0.35)

def sweep(d):
    files = sorted(glob.glob(os.path.join(d, "*-case.json")))
    tot_traced = tot_des = 0
    rows = []
    for f in files:
        case = json.load(open(f))
        n_tr = n_de = 0
        for t in case.get("teeth", []):
            tr = metrics((t.get("traced") or {}).get("outline_px"))
            de = metrics((t.get("design") or {}).get("outline_px"))
            if tr is not None:
                n_tr += 1
                if degenerate(tr):
                    n_de += 1
                    rows.append((os.path.basename(f), t.get("fdi"), "traced",
                                 round(tr["aspect"], 2), round(tr["fill"], 2)))
            if degenerate(de):
                rows.append((os.path.basename(f), t.get("fdi"), "design",
                             round(de["aspect"], 2), round(de["fill"], 2)))
        tot_traced += n_tr; tot_des += n_de
        print(f"{os.path.basename(f):45s} traced outlines {n_tr:2d}  degenerate {n_de:2d}")
    print(f"\n{d}: {len(files)} photos, {tot_traced} traced outlines, {tot_des} degenerate")
    for r in rows:
        print("   ", r)
    return len(files), tot_traced, tot_des

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    for d in sys.argv[1:]:
        if os.path.isdir(d):
            sweep(d)
        else:
            print(f"skip {d}: not a directory")
