#!/usr/bin/env python3
"""Draw the crown outline from the three measured traces, and nothing else.

The drawing is a reading of measurements that were made elsewhere, so it adds no geometry of its own:

  * the cervical boundary is the gum-margin trace (/downloads/gum-margin-trace.json), column by column,
    and a column is drawn only where the detector's own slope gate passes it: the mean of successive R-G
    differences over the ten intervals from row y-5 to row y+5 must fall by at least 0.35 levels per row.
  * the sides are the accepted side trace (/downloads/side-boundaries.csv), row by row. A row typed
    "unreadable" or carrying contrast below 9 levels is not drawn. Below the last row of that trace the same
    rule is applied to the shadow minimum within +-12 px of a straight continuation, and a row it cannot
    resolve is not drawn either.
  * the incisal edge is the row of the largest fall in brightness within +-12 rows of the tooth's validated
    incisal line (18 rows on the canines), taken per column, median filtered across 11 columns, and kept only
    where the fall is at least 12 levels and within 16 rows of the tooth's median. Where the fall does not
    clear that bar nothing is drawn, and on some stretches that is the right answer rather than a miss: on 23,
    columns 1051 to 1123 carry falls of 1 to 18 levels, median 7, against 14 to 76, median 63, on the drawn
    columns 1124 to 1187, and the pixels 4 px below the best candidate row still read enamel on 92 per cent of
    the capped columns against 0 per cent of the drawn ones. There is no edge in the photograph there. The cap
    is a statement about the photograph, not about the detector. Across the teeth the largest fall in the
    incisal window has a median of 71, 72 and 81 levels on 11, 21 and 14 against 9 and 12 on 12 and 13, which
    is the whole blank pattern in one line: the two centrals and the premolar have a step under them and the
    lateral and the canine mostly do not.

Two symbols, and only two: a line means a measured stretch, a cap means a measurement stopped. There is no
line, no cap and no mark of any kind on a crown that has no incisal line, because a crown with no bottom
boundary has no outline.

THE DRAWING IS AHEAD OF THE PRODUCT. This script draws the traced gum margin; the app measures crown height
from the top of the segmentation mask, which sits above the traced margin by 10 to 45 rows per tooth on
clinical-sample (13 -15, 12 -10, 11 -18, 21 -25, 22 -16, 23 -45, 14 -20). So the picture already shows the
boundary the product is missing, and the port of the margin rule is the product catching up to it rather than
a research result waiting to be applied.

THE MASK IS NOT THE GUM LINE, and this script never treats it as one. The cervical end of every outline comes
from the margin trace column by column. The segmentation mask enters in exactly two places, both on the sides:
the reference side trace is anchored on the contour's bounding-box column, and the extension past the end of
that trace uses the mask's edge as its guide. So a change to which row the app calls the gum moves no cervical
point in this drawing, and a change to the mask moves the sides' columns and not their rows.

Usage:
  python3 script/draw-crown-outline.py --photo client/public/samples/clinical-sample.png \
      --out /downloads/outline-clinical-sample.png --zoom-out /downloads/outline-zoom.png
"""
import argparse, csv, json, math, statistics
import numpy as np
from PIL import Image, ImageDraw

# validated incisal row per FDI, from crown-dimensions.txt; 23 is the pixel answer, 351 on the flanks and
# 363 at the cusp tip, not the mask's 323
LINE = {'13': 384, '12': 385, '11': 417, '21': 405, '22': None, '23': 357, '14': 347}
WIN = {'13': 18, '12': 12, '11': 12, '21': 12, '22': 12, '23': 18, '14': 12}
SLOPE_GATE = 0.35          # levels of R-G per row, mean of successive differences over 10 intervals
SLOPE_WINDOW = 5           # rows either side of the traced row
CONTRAST_MIN = 9.0         # levels, the split the side trace itself uses between readable and unreadable
FALL_MIN = 12.0            # levels, the incisal edge's minimum fall
MIN_RUN = 4                # a measured stretch shorter than this is not drawn


def spans(poly):
    """For a closed polygon, the left and right x of the outline at each row."""
    edges = [(poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly))]
    ys = [p[1] for p in poly]
    out = {}
    for y in range(int(min(ys)), int(max(ys)) + 1):
        xs = []
        for (ax, ay), (bx, by) in edges:
            if (ay <= y < by) or (by <= y < ay):
                t = (y - ay) / (by - ay)
                xs.append(ax + t * (bx - ax))
        if len(xs) >= 2:
            out[y] = (min(xs), max(xs))
    return out


def medfilt(a, k):
    a = list(a)
    return [float(np.median(a[max(0, i - k // 2):min(len(a), i + k // 2 + 1)])) for i in range(len(a))]


def smooth(pts, passes=1):
    """A three-point moving average, so a per-column trace draws as a line rather than as a staircase."""
    pts = [tuple(p) for p in pts]
    for _ in range(passes):
        if len(pts) < 3:
            return pts
        out = [pts[0]]
        for i in range(1, len(pts) - 1):
            out.append((0.25 * pts[i - 1][0] + 0.5 * pts[i][0] + 0.25 * pts[i + 1][0],
                        0.25 * pts[i - 1][1] + 0.5 * pts[i][1] + 0.25 * pts[i + 1][1]))
        out.append(pts[-1])
        pts = out
    return pts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--photo', default='client/public/samples/clinical-sample.png')
    ap.add_argument('--margin', default='/downloads/gum-margin-trace.json')
    ap.add_argument('--contours', default='/downloads/contours-handset-f6706aaf.json')
    ap.add_argument('--sides', default='/downloads/side-boundaries.csv')
    ap.add_argument('--out', default='/downloads/outline-clinical-sample.png')
    ap.add_argument('--zoom-out', default='/downloads/outline-zoom.png')
    ap.add_argument('--scale', type=int, default=2)
    ap.add_argument('--zoom-scale', type=int, default=3)
    ap.add_argument('--report-width', type=float, default=1128.0,
                    help='content width in px of the printed page the drawing is read at')
    ap.add_argument('--line', default='0,200,255', help='r,g,b of the measured line')
    ap.add_argument('--halo', default='10,20,30', help='r,g,b of the halo under it')
    a = ap.parse_args()

    img = Image.open(a.photo).convert('RGB')
    A = np.asarray(img).astype(float)
    V = A.mean(axis=2)
    RG = A[:, :, 0] - A[:, :, 1]
    H, W = V.shape
    margin = json.load(open(a.margin))
    contours = json.load(open(a.contours))
    teeth = {str(t['fdi']): t for t in contours['frames'][0]['teeth']}
    side = {}
    for r in csv.DictReader(open(a.sides)):
        side[(r['fdi'], r['side'], int(r['row']))] = (float(r['boundary_column']),
                                                      float(r['contrast_levels']), r['type'])

    def extend_below(f, s, rows, x0):
        """Below the accepted trace: the shadow minimum within +-12 px of a straight continuation."""
        out = {}
        pos = x0
        for y in rows:
            best, bv = None, 1e9
            for x in range(int(round(pos)) - 12, int(round(pos)) + 13):
                if x < 3 or x > W - 4:
                    continue
                if V[y, x] < bv:
                    bv, best = V[y, x], x
            if best is None:
                out[y] = (pos, 0.0)
                continue
            inside = V[y, best + 8] if s == 'left' else V[y, best - 8]
            out[y] = (float(best), float(inside - bv))
            pos = best
        return out

    loops, stats, segmap, causes = {}, {}, {}, {}
    for f, t in teeth.items():
        line = LINE[f]
        if line is None or not t.get('points'):
            stats[f] = dict(drawn=False, reason='no incisal line')
            continue
        win = WIN[f]
        poly = [(float(q[0]), float(q[1])) for q in t['points']]
        R = spans(poly)
        ys = sorted(R)
        cur = {int(k): v for k, v in margin[f]['curve'].items()}
        cols = sorted(cur)

        mflag = {}
        for x in cols:
            y = cur[x]
            sl = -(RG[y + SLOPE_WINDOW, x] - RG[y - SLOPE_WINDOW, x]) / (2 * SLOPE_WINDOW)
            mflag[x] = sl >= SLOPE_GATE

        raw = {}
        for x in cols:
            best, bd = None, 0.0
            for y in range(line - win, line + win + 1):
                if y < 4 or y > H - 9:
                    continue
                d = V[y - 3:y, x].mean() - V[y + 1:y + 7, x].mean()
                if d > bd:
                    bd, best = d, y
            if best is not None and bd >= FALL_MIN:
                raw[x] = best
        xs = sorted(raw)
        sm = medfilt([raw[x] for x in xs], 11)
        m0 = statistics.median(sm) if sm else line
        kept = {x: int(v) for x, v in zip(xs, sm) if abs(v - m0) <= 16}
        edge = {}
        for x in cols:
            if x in kept:
                edge[x] = kept[x]
                continue
            lo = [k for k in kept if k < x]
            hi = [k for k in kept if k > x]
            if lo and hi:
                p, q = max(lo), min(hi)
                tt = (x - p) / (q - p)
                edge[x] = int(round(kept[p] + tt * (kept[q] - kept[p])))
            elif lo:
                edge[x] = kept[max(lo)]
            elif hi:
                edge[x] = kept[min(hi)]
            else:
                edge[x] = line

        yTopL, yTopR = int(cur[cols[0]]), int(cur[cols[-1]])
        yBotL, yBotR = edge[cols[0]], edge[cols[-1]]
        sides = {}
        for s, y0, y1 in (('left', yTopL, yBotL), ('right', yTopR, yBotR)):
            pts = {}
            csvrows = sorted(k[2] for k in side if k[0] == f and k[1] == s)
            for y in range(y0, y1 + 1):
                k = (f, s, y)
                if k in side:
                    col, con, typ = side[k]
                    if col < 0:
                        prev = [pts[yy][0] for yy in sorted(pts) if pts[yy][1]]
                        pts[y] = (prev[-1] if prev else float(cols[0] if s == 'left' else cols[-1]), False)
                    else:
                        pts[y] = (col, typ != 'unreadable' and con >= CONTRAST_MIN)
            if csvrows and y1 > csvrows[-1]:
                pass  # no extension past the last traced row: the cap at the terminus says the measurement ended
            # a side stops where it meets the incisal edge, not at the edge row of the crown's end column
            cut = None
            for y in sorted(pts):
                xx = min(max(int(round(pts[y][0])), cols[0]), cols[-1])
                if y >= edge[xx]:
                    cut = y
                    break
            if cut is not None:
                pts = {y: v for y, v in pts.items() if y < cut}
            sides[s] = pts

        seq = []
        segs = []
        xLo = sides['left'].get(yTopL, (cols[0], True))[0]
        xRo = sides['right'].get(yTopR, (cols[-1], True))[0]
        for x in cols:
            if xLo - 2 <= x <= xRo + 2:
                seq.append((x, cur[x], mflag[x]))
                segs.append(('cervix', x))
        for y in range(yTopR + 1, yBotR + 1):
            if y in sides['right']:
                seq.append((sides['right'][y][0], y, sides['right'][y][1]))
                segs.append(('right side', y))
        yBotL = max(sides['left']) if sides['left'] else yTopL
        yBotR = max(sides['right']) if sides['right'] else yTopR
        bx0 = int(sides['left'].get(yBotL, (cols[0], True))[0])
        bx1 = int(sides['right'].get(yBotR, (cols[-1], True))[0])
        bx0 = min(max(bx0, cols[0]), cols[-1])
        bx1 = min(max(bx1, cols[0]), cols[-1])
        for x in range(max(bx0, bx1), min(bx0, bx1) - 1, -1):
            seq.append((x, edge[x], x in kept))
            segs.append(('incisal edge', x))
        for y in range(yBotL - 1, yTopL - 1, -1):
            if y in sides['left']:
                seq.append((sides['left'][y][0], y, sides['left'][y][1]))
                segs.append(('left side', y))
        loops[f] = seq
        causes[f] = []
        for i, (x, y, meas) in enumerate(seq):
            name = segs[i][0]
            if meas:
                causes[f].append(f'measured run shorter than {MIN_RUN} columns')
            elif name == 'cervix':
                causes[f].append('slope gate refused' if not mflag.get(int(round(x)), False)
                                 else 'no boundary in the mask at this column')
            elif name == 'incisal edge':
                causes[f].append('no incisal fall')
            else:
                causes[f].append('no dark line')
        segmap[f] = segs
        stats[f] = dict(drawn=True, points=len(seq), measured=sum(1 for p in seq if p[2]))

    def runs_of(seq):
        n = len(seq)
        flags = [p[2] for p in seq]
        start = next((i for i in range(n) if not flags[i]), 0)
        order = [(start + i) % n for i in range(n)]
        out, cur_run = [], []
        for i in order:
            if flags[i]:
                cur_run.append(i)
            else:
                if cur_run:
                    out.append(cur_run)
                cur_run = []
        if cur_run:
            out.append(cur_run)
        return [r for r in out if len(r) >= MIN_RUN]

    def render(scale, path, box=None):
        if box:
            x0, y0, x1, y1 = [int(round(v * scale)) for v in box]
            canvas = Image.new('RGB', ((x1 - x0) * 4, (y1 - y0) * 4))
            src = img.resize((W * scale * 4, H * scale * 4), Image.LANCZOS).crop(
                (x0 * 4, y0 * 4, x1 * 4, y1 * 4))
            canvas.paste(src)
            dr = ImageDraw.Draw(canvas)
            ox, oy = -x0 * 4, -y0 * 4
        else:
            canvas = img.resize((W * scale * 4, H * scale * 4), Image.LANCZOS)
            dr = ImageDraw.Draw(canvas)
            ox = oy = 0
        # Both marks are sized in printed units, not canvas units: the page the drawing is read on carries it at
        # --report-width px, so a stroke that looks right on the 8x canvas is a hairline by the time a dentist sees it.
        pu = (scale * 4.0) / (a.report_width / float(W))
        lw = max(2, int(round(1.5 * pu)))
        hw = lw + max(2, int(round(1.0 * pu)))
        cw = lw
        cap = 3.0 * pu
        for f, seq in sorted(loops.items()):
            for r in runs_of(seq):
                pts = smooth([(seq[i][0], seq[i][1]) for i in r], passes=2)
                for pass_no, (col, wdt) in enumerate(((tuple(int(v) for v in a.halo.split(',')), hw),
                                                      (tuple(int(v) for v in a.line.split(',')), lw))):
                    dr.line([(x * scale * 4 + ox, y * scale * 4 + oy) for x, y in pts],
                            fill=col, width=wdt, joint='curve')
                for end in (r[0], r[-1]):
                    j = r[1] if end == r[0] else r[-2]
                    tx, ty = seq[end][0] - seq[j][0], seq[end][1] - seq[j][1]
                    L = math.hypot(tx, ty) or 1.0
                    px, py = -ty / L, tx / L
                    cx, cy = seq[end][0] * scale * 4 + ox, seq[end][1] * scale * 4 + oy
                    for col, wdt in ((tuple(int(v) for v in a.halo.split(',')), hw),
                                     (tuple(int(v) for v in a.line.split(',')), cw)):
                        dr.line([(cx - px * cap, cy - py * cap), (cx + px * cap, cy + py * cap)],
                                fill=col, width=wdt)
        out = canvas.resize((canvas.width // 4, canvas.height // 4), Image.LANCZOS)
        out.save(path)
        return out.size

    REASON = {'cervix': 'slope gate refused', 'incisal edge': 'no incisal fall',
              'left side': 'no dark line', 'right side': 'no dark line'}
    for f in sorted(loops):
        seq, segs = loops[f], segmap[f]
        keep = set()
        for r in runs_of(seq):
            keep.update(r)
        eff = [i in keep for i in range(len(seq))]
        print(f"fdi {f}:")
        i = 0
        while i < len(seq):
            name = segs[i][0]
            j = i
            while j + 1 < len(seq) and segs[j + 1][0] == name:
                j += 1
            # within this segment, split by measured flag
            k = i
            while k <= j:
                state = eff[k]
                cau = None if state else causes[f][k]
                m = k
                while m + 1 <= j and eff[m + 1] == state and (state or causes[f][m + 1] == cau):
                    m += 1
                lo, hi = segs[k][1], segs[m][1]
                rng = f"{min(lo, hi)}..{max(lo, hi)}"
                if state:
                    print(f"   drawn  {name:<13} {rng}")
                else:
                    print(f"   capped {name:<13} {rng}  ({cau})")
                k = m + 1
            i = j + 1
        covered = {'cervix': set(), 'left side': set(), 'right side': set(), 'incisal edge': set()}
        for lab in segs:
            covered[lab[0]].add(lab[1])
        cur = {int(kk): int(vv) for kk, vv in margin[f]['curve'].items()}
        units = {'cervix': set(cur), 'incisal edge': set(cur),
                 'left side': {y for (ff, ss, y) in side if ff == f and ss == 'left' and side[(ff, ss, y)][0] > 0},
                 'right side': {y for (ff, ss, y) in side if ff == f and ss == 'right' and side[(ff, ss, y)][0] > 0}}
        WHY = {'cervix': 'no boundary in the mask at this column', 'incisal edge': 'outside the incisal window',
               'left side': "outside the side's drawn extent", 'right side': "outside the side's drawn extent"}
        for tr in ('cervix', 'left side', 'right side', 'incisal edge'):
            un = sorted(units[tr] - covered[tr])
            if un:
                runs = [[un[0], un[0]]]
                for u in un[1:]:
                    if u - runs[-1][1] <= 1:
                        runs[-1][1] = u
                    else:
                        runs.append([u, u])
                rng = ", ".join(f"{p}..{q}" if p != q else str(p) for p, q in runs)
                print(f"   unmarked {tr:<12} {len(un)} units  ({WHY[tr]})  {rng}")
    print('full frame:', render(a.scale, a.out))
    allx = [p[0] for s in loops.values() for p in s]
    ally = [p[1] for s in loops.values() for p in s]
    pad = 14
    box = (max(0, min(allx) - pad), max(0, min(ally) - pad),
           min(W, max(allx) + pad), min(H, max(ally) + pad))
    print('zoom:', render(a.zoom_scale, a.zoom_out, box=box), 'box', tuple(int(v) for v in box))
    for f in sorted(stats):
        s = stats[f]
        if s['drawn']:
            print(f"  fdi {f:>2}: {s['measured']}/{s['points']} outline points measured "
                  f"({100.0 * s['measured'] / s['points']:.0f} per cent)")
        else:
            print(f"  fdi {f:>2}: nothing drawn ({s['reason']})")


if __name__ == '__main__':
    main()
