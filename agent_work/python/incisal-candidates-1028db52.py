#!/usr/bin/env python3
"""Which test rejects which fall, side by side: the check's rule, the stay test alone, and the position guard alone.

This changes nothing and asserts nothing. It exists to answer one question with numbers: does the colour lip test reject
falls that a positional guard - above the detected lip top, inside the tooth's own columns - would keep? Run it on any frame
whose dump the check refuses for reference separation, which is the case it was written for.

  python3 script/incisal-candidates.py DUMP.json PHOTO.png

The columns are the line each variant would use and the rows-off that follows, plus the falls the colour test threw out that
the position guard would have accepted. If a listed fall is deeper than the one used, the colour test is deciding the line.
"""
import importlib.util, json, math, os, sys
spec = importlib.util.spec_from_file_location("chk", "script/check-incisal-clip.py")
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

dump_path, photo = sys.argv[1], sys.argv[2]
d = json.load(open(dump_path))
name = os.path.splitext(os.path.basename(photo))[0]
fr = [f for f in d["frames"] if os.path.splitext(os.path.basename(str(m.photo_of(f) or "")))[0] == name][0]
img = m.Image.open(photo).convert("RGB")
space, kx, ky, how = m.point_space(fr, d, img)
teeth = []
for t in fr.get("teeth", []):
    if not t.get("points"):
        continue
    poly = [(float(p[0]) * kx, float(p[1]) * ky) for p in t["points"]]
    xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
    teeth.append({"fdi": t.get("fdi"), "x0": int(math.floor(min(xs))), "x1": int(math.ceil(max(xs))),
                  "top": int(math.floor(min(ys))), "bottom": int(math.ceil(max(ys)))})
row_x0 = min(t["x0"] for t in teeth); row_x1 = max(t["x1"] for t in teeth)
row_top = min(t["top"] for t in teeth); row_bottom = max(t["bottom"] for t in teeth)
refs = m.references(img, row_x0, row_x1, row_top, row_bottom)
lip = m.vec(refs[0]); en = m.vec(refs[1])
sep = ((lip[0]-en[0])**2 + (lip[1]-en[1])**2) ** 0.5
heights = sorted(t["bottom"] - t["top"] for t in teeth); row_h = heights[len(heights)//2]
lip_top = m.lip_region_top(img, refs, row_x0, row_x1, row_top + 0.5 * row_h)
print(f"{name}: lip rgb{refs[0]} enamel rgb{refs[1]} separation {sep:.0f} (threshold {m.MIN_SEPARATION}), lip top row {lip_top}")
px = img.load()
print(f"{'tooth':>5} {'bottom':>6} | {'used (stay+lip)':>16} {'off':>4} | {'stay only':>10} {'off':>4} | {'stay+pos':>9} {'off':>4} | lip-rejected falls the position guard would keep")
for t in teeth:
    x0, x1 = t["x0"], t["x1"]
    b = m.row_brightness(img, x0, x1, row_top)
    ys = sorted(b); m0, m1 = m.columns(x0, x1)
    cls = {y: m.classify(m.median_colour([px[x, y] for x in range(m0, m1 + 1, 2)]), refs) for y in ys}
    hi = min(lip_top - 3, ys[-1]) if lip_top else ys[-1]
    cands = [y for y in ys if y <= hi]
    crown = max(cands, key=lambda y: b[y])
    both, stay_only, stay_pos, lip_rej = [], [], [], []
    for row in [y for y in cands if y > crown]:
        above = max([b[y] for y in ys if row - m.FALL_SPAN <= y <= row])
        below, below_row = min((b[y], y) for y in ys if row <= y <= row + 6)
        total = above - below
        if total < m.MIN_FALL:
            continue
        under = [y for y in ys if row < y <= row + m.STAY_ROWS]
        stay_ok = not any(b[y] > above - m.STAY_DROP for y in under)
        lip_ok = not any(cls[y] == "lip" for y in under)
        c = {"from": row, "line": below_row, "drop": total}
        if stay_ok:
            stay_only.append(c)
            if row < lip_top:
                stay_pos.append(c)
        if stay_ok and lip_ok:
            both.append(c)
        if stay_ok and not lip_ok and row < lip_top:
            lip_rej.append(c)
    def deepest(v):
        return max(v, key=lambda c: c["drop"]) if v else None
    used = deepest(both); so = deepest(stay_only); sp = deepest(stay_pos)
    off = lambda c: "  n/a" if c is None else f"{t['bottom'] - c['line']:+4d}"
    lip_rej.sort(key=lambda c: c["from"])
    keep = [c for c in lip_rej if used is None or c["drop"] > used["drop"]]
    note = ""
    if keep:
        k = max(keep, key=lambda c: c["drop"])
        note = f"rows {k['from']}-{k['line']} at {k['drop']:.0f} levels would become the line"
    print(f"{t['fdi']:>5} {t['bottom']:>6} | {('%d-%d' % (used['from'], used['line'])) if used else 'none':>16} {off(used):>4} | "
          f"{('%d-%d' % (so['from'], so['line'])) if so else 'none':>10} {off(so):>4} | "
          f"{('%d-%d' % (sp['from'], sp['line'])) if sp else 'none':>9} {off(sp):>4} | {note}")
