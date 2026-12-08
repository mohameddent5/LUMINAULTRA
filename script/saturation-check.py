"""Does the saturation refusal fire, and where? Four frames, the same rule, no tuning.

WHY THIS EXISTS. A refusal arm that never fires looks exactly like an arm that passes. The
colour-saturation test was first anchored on the whole scan window, which refuses 8 of the 21
published points on clinical-sample because the window is mostly enamel below the margin by
construction; it is now anchored on the gum side, the first 12 rows the margin has to be found
against. This script runs the committed rule unchanged on four frames and prints, per frame, the
frame-level colour verdict and the share of columns each refusal arm takes, so the arm is seen to
fire where the rule cannot serve and to stay quiet where it can.

NOTHING HERE IS TUNED. The rule, its thresholds and both anchors are script/gum-margin-rule.py's.
Frames and geometry come from the contour dumps, converted to the trace's {X0, X1, top, bot, poly}
by bounding box, so a second frame is the same code path as the first.
"""
import json, statistics, sys
from PIL import Image

RG, VF, SAT_MAX, SLOPE_MIN, SLOPE_WINDOW = 72, 120, 0.90, 0.35, 5
FRAME_SPAN = (0.05, 0.95)
FRAMES = [
    ('clinical-sample', 'client/public/samples/clinical-sample.png', '/downloads/gum-margin-trace-9541337b.json'),
    ('20261207', '/downloads/20261207_161929-41448861.jpg', '/downloads/contours-20261207-a17eb0b.json'),
    ('img1', 'client/public/samples/img1.png', '/downloads/contours-img1-a17eb0b.json'),
    ('img2', 'client/public/samples/img2.png', '/downloads/contours-img2-a17eb0b.json'),
    ('img3', 'client/public/samples/img3.png', '/downloads/contours-img3-a17eb0b.json'),
]

def geometry(path):
    d = json.load(open(path))
    if 'frames' in d: d = d['frames'][0]
    if 'teeth' in d:
        out = {}
        for t in d['teeth']:
            pts = [(float(a), float(b)) for a, b in t['points']]
            xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
            out[str(t['fdi'])] = dict(poly=pts, X0=min(xs), X1=max(xs), top=min(ys), bot=max(ys))
        return out
    return d

def run(name, frame, gpath):
    im = Image.open(frame).convert('RGB'); W, H = im.size; px = im.load()
    def rg(x, y):
        r, g, _ = px[x, y]; return r - g
    def vm(x, y):
        r, g, b = px[x, y]; return (r + g + b) / 3.0
    def scan_bounds(top, bot):
        return max(1, int(top) - 6), min(H - 4, int(top + 0.8 * (bot - top)))
    tr = geometry(gpath)

    wins = [(x, *scan_bounds(tr[t]['top'], tr[t]['bot'])) for t in tr for x in range(int(tr[t]['X0']), int(tr[t]['X1']) + 1)]
    vals = sorted(rg(x, y) for x, y0, y1 in wins for y in range(y0, y1))
    q = lambda f: vals[int(f * (len(vals) - 1))]
    lo, hi = q(FRAME_SPAN[0]), q(FRAME_SPAN[1])
    ok = lo <= RG <= hi

    def margin(x, top, bot):
        y0, y1 = scan_bounds(top, bot)
        if y1 - y0 < 8: return None, 'short window'
        def c(y): return rg(x, y) <= RG
        def f(y): return vm(x, y) >= VF
        n = y1 - y0; gum_n = min(12, n)
        if sum(1 for y in range(y0, y0 + gum_n) if c(y)) / gum_n > SAT_MAX: return None, 'colour test saturated'
        if sum(1 for y in range(y0, y1) if f(y)) / n > SAT_MAX: return None, 'floor test saturated'
        for y in range(y0, y1):
            if c(y) and f(y) and c(y+1) and f(y+1) and c(y+2) and f(y+2) and c(y+3) and f(y+3) and not (c(y-1) and f(y-1)):
                v = [(rg(x, k+1) - rg(x, k)) for k in range(max(y0, y - SLOPE_WINDOW), min(y1, y + SLOPE_WINDOW + 1))]
                if abs(statistics.fmean(v) if v else 0.0) < SLOPE_MIN: return None, 'colour test does not determine the row'
                return y, 'ok'
        return None, 'no crossing'

    reasons = {}
    scored = 0; total = 0
    sat_share = []
    for t in tr:
        for x in range(int(tr[t]['X0']), int(tr[t]['X1']) + 1):
            total += 1
            r = margin(x, tr[t]['top'], tr[t]['bot'])
            if r[0] is None: reasons[r[1]] = reasons.get(r[1], 0) + 1
            else: scored += 1
            y0, y1 = scan_bounds(tr[t]['top'], tr[t]['bot'])
            gn = min(12, y1 - y0)
            if gn > 0:
                sat_share.append(sum(1 for y in range(y0, y0 + gn) if rg(x, y) <= RG) / gn)
    sat_share.sort()
    print('%-16s %4dx%-5d teeth %d  columns %4d  scored %4d' % (name, W, H, len(tr), total, scored))
    print('   frame R-G: median %3d  5th %3d  95th %3d  threshold %d -> %s'
          % (q(0.5), lo, hi, RG, 'INSIDE the distribution, frame accepted' if ok else 'OUTSIDE, frame REFUSED'))
    print('   colour share over the 12-row gum anchor: median %.2f  p90 %.2f  max %.2f  (saturation cut %.2f)'
          % (statistics.median(sat_share), sat_share[int(0.9 * (len(sat_share) - 1))], sat_share[-1], SAT_MAX))
    for k in sorted(reasons, key=lambda k: -reasons[k]):
        print('   refused: %-40s %4d  (%5.1f%% of columns)' % (k, reasons[k], 100.0 * reasons[k] / total))
    if not reasons: print('   refused: none')
    print()
    return ok

print('SATURATION AND FRAME CHECK, the committed rule on five frames, nothing tuned\n')
verdicts = [run(*f) for f in FRAMES]
print('frames accepted %d of %d' % (sum(verdicts), len(verdicts)))
