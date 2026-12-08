"""Gap arm: how far apart the gum and the enamel read, in the same units the rule uses.

WHY THERE ARE TWO NUMBERS AND THEY ARE NOT INTERCHANGEABLE.

  VALIDATION ANCHOR, from the traced margin. For each tooth: median(R-G) over the gum band
  minus median(R-G) over the enamel band. This is a DIFFERENCE OF MEDIANS, and it is the
  quantity the published gaps are: 88-61=27, 84-59=25, 83-64=19, 81-58=23, 78-63=15, 72-63=9,
  64-57=7. So this is the number the 22-level criterion is a statement about, and it is the
  only one of the two that may be compared with it.

  PRODUCTION ANCHOR, from the detector's own row. Per column: band(gum) minus band(enamel)
  around the row the detector found, then the median of those per-column gaps. This is a
  MEDIAN OF DIFFERENCES, a SELF-CONSISTENCY measure: a row that lands in enamel makes the band
  above it read enamel-like, the gap collapses, and the column refuses. That self-correction is
  the point of the arm, and it is why this number must not be read as a separation the image
  has, nor compared with the published gaps or with the 22.

  The two quantities differ by construction on the same data, which is what made an earlier
  version of this arm unreadable: it printed one number under the other's name.

THE 22 IS AN ESTIMATE, NOT A LAW, and it comes from four teeth: 11's gap of 27 clears 6 per
cent of crown height at 3.1, 21's 25 at 0.6, 12's 19 fails at 8.8, 13's 15 at 6.8, 14's 9 at
14.4, 23's 7 at 9.1. It is printed beside every refusal share so the share can be read as a
consequence of a stated threshold rather than as a quality score.

BANDS: gum margin-12..margin-4, enamel margin+8..margin+20, both exclusive of the 4 rows either
side of the row itself, so neither band contains the transition. Median of R-G over the band,
V = (R+G+B)/3 for the floor test, R-G <= 72 and V >= 120 for enamel, as the rule defines them.
"""
import json, statistics
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
TRACE = '/downloads/gum-margin-trace-9541337b.json'
PUB_GAP = {11: 27, 21: 25, 12: 19, 22: 23, 13: 15, 14: 9, 23: 7}
PUB_GUM = {11: 88, 21: 84, 12: 83, 22: 81, 13: 78, 14: 72, 23: 64}
PUB_ENAM = {11: 61, 21: 59, 12: 64, 22: 58, 13: 63, 14: 63, 23: 57}
PUB = {13: (237, 237, 256), 12: (238, 236, 257), 11: (247, 256, 259), 21: (255, 250, 243),
       22: (339, 315, 329), 23: (240, 224, 223), 14: (248, 250, 261)}
GAP_MIN = 22.0
GUM_BAND, ENAM_BAND = (-12, -4), (8, 20)
RG, VF = 72, 120
ROWS_PER_LEVEL, SLOPE_MIN, SAT_MAX, SLOPE_WINDOW = 1.5, 0.35, 0.90, 5

im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
def rg(x, y):
    r, g, _ = px[x, y]; return r - g
def vm(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0
def scan_bounds(top, bot):
    return max(1, int(top) - 6), min(H - 4, int(top + 0.8 * (bot - top)))

def margin(x, top, bot):
    """The committed rule, script/gum-margin-rule.py, unchanged: (row, ...) or (None, reason)."""
    y0, y1 = scan_bounds(top, bot)
    if y1 - y0 < 8: return None, 'short window'
    def c(y): return rg(x, y) <= RG
    def f(y): return vm(x, y) >= VF
    n = y1 - y0; gum_n = min(12, n)
    if sum(1 for y in range(y0, y0 + gum_n) if c(y)) / gum_n > SAT_MAX: return None, 'colour test saturated'
    if sum(1 for y in range(y0, y1) if f(y)) / n > SAT_MAX: return None, 'floor test saturated'
    for y in range(y0, y1):
        if c(y) and f(y) and c(y+1) and f(y+1) and c(y+2) and f(y+2) and c(y+3) and f(y+3) and not (c(y-1) and f(y-1)):
            vals = [(rg(x, k+1) - rg(x, k)) for k in range(max(y0, y - SLOPE_WINDOW), min(y1, y + SLOPE_WINDOW + 1))]
            slope = statistics.fmean(vals) if vals else 0.0
            if abs(slope) < SLOPE_MIN: return None, 'colour test does not determine the row'
            return y, slope
    return None, 'no crossing'

def band(x, row, a, b):
    ys = [y for y in range(int(row) + a, int(row) + b) if 0 <= y < H]
    return statistics.median([rg(x, y) for y in ys]) if ys else None

tr = json.load(open(TRACE))

# ---- gate: the rule reproduces its own published points before any gap is printed ----
exact = 0; ds = []; refused = []
for t, pubs in sorted(PUB.items()):
    d = tr[str(t)]
    for frac, p in zip((0.2, 0.5, 0.8), pubs):
        x = int(round(d['X0'] + frac * (d['X1'] - d['X0'])))
        r = margin(x, d['top'], d['bot'])
        if r[0] is None: refused.append((t, frac, r[1])); continue
        ds.append(abs(r[0] - p)); exact += (r[0] == p)
print('GATE, the rule before any gap: 21 published points, exact %d/%d scored, median |d| %.1f, max %d'
      % (exact, 21 - len(refused), statistics.median(ds), max(ds)))
if refused: print('  refused at the gate: ' + ', '.join('%d@%d%% (%s)' % (t, int(f * 100), w) for t, f, w in refused))
print()

# ---- VALIDATION ANCHOR: difference of medians, the published quantity ----
print('VALIDATION ANCHOR, traced margin. Quantity: median(gum band) MINUS median(enamel band),')
print('per tooth. Bands: gum %d..%d, enamel +%d..+%d rows from the traced row.' % (GUM_BAND[0], GUM_BAND[1], ENAM_BAND[0], ENAM_BAND[1]))
print('fdi  gum   enam  gap  published  d   cols')
vg = {}
for t in sorted(tr, key=lambda k: -int(k)):
    d = tr[t]; curve = {int(k): v for k, v in d['curve'].items()}
    gum = [band(x, m, *GUM_BAND) for x, m in curve.items()]
    enam = [band(x, m, *ENAM_BAND) for x, m in curve.items()]
    gum = [g for g in gum if g is not None]; enam = [e for e in enam if e is not None]
    g, e = statistics.median(gum), statistics.median(enam)
    vg[int(t)] = g - e
    print('%3s %5.1f %6.1f %5.1f %10d %+4.0f %6d' % (t, g, e, g - e, PUB_GAP[int(t)], g - e - PUB_GAP[int(t)], len(curve)))
print('  published gap reproduced: median |d| %.1f, max |d| %.0f over %d teeth'
      % (statistics.median([abs(vg[int(t)] - PUB_GAP[int(t)]) for t in tr]), max(abs(vg[int(t)] - PUB_GAP[int(t)]) for t in tr), len(vg)))
print('  teeth at or above the %.0f criterion: %s ; below: %s'
      % (GAP_MIN, sorted([int(t) for t in tr if vg[int(t)] >= GAP_MIN], key=lambda x: -x),
         sorted([int(t) for t in tr if vg[int(t)] < GAP_MIN], key=lambda x: -x)))
print()

# ---- PRODUCTION ANCHOR: median of per-column gaps, self-consistency only ----
print('PRODUCTION ANCHOR, detector\'s own row. Quantity: MEDIAN OF PER-COLUMN GAPS. This is a')
print('self-consistency measure, NOT the separation above and NOT comparable with the published gaps.')
print('fdi  cols  scored  refused(rule)  gap p10   p50   p90   share<%.0f  med conf' % GAP_MIN)
tot_cols = tot_scored = tot_ref = 0
for t in sorted(tr, key=lambda k: -int(k)):
    d = tr[t]; curve = {int(k): v for k, v in d['curve'].items()}
    gaps = []; ref = 0; confs = []
    for x in range(int(d['X0']), int(d['X1']) + 1):
        r = margin(x, d['top'], d['bot'])
        if r[0] is None: ref += 1; continue
        g, e = band(x, r[0], *GUM_BAND), band(x, r[0], *ENAM_BAND)
        if g is None or e is None: ref += 1; continue
        gaps.append(g - e); confs.append(ROWS_PER_LEVEL * max(RG - rg(x, r[0]), 0))
    gaps.sort()
    q = lambda f: gaps[int(f * (len(gaps) - 1))] if gaps else float('nan')
    tot_cols += len(curve); tot_scored += len(gaps); tot_ref += ref
    print('%3s %5d %7d %14d %7.1f %5.1f %5.1f %10.1f%% %9.1f'
          % (t, len(curve), len(gaps), ref, q(0.1), statistics.median(gaps) if gaps else float('nan'),
             q(0.9), 100.0 * sum(1 for g in gaps if g < GAP_MIN) / max(1, len(gaps)),
             statistics.median(confs) if confs else float('nan')))
print('  totals: %d traced columns, %d scored, %d refused by the rule' % (tot_cols, tot_scored, tot_ref))
