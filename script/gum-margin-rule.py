"""Gum margin: the renderer's definition, transcribed, with its refusals.

    V(y) = (R + G + B) / 3            eight-bit channel units, the arithmetic MEAN
    E(y) = (R - G <= 72) and (V >= 120)
    scan y from the contour top - 6 down to top + 0.8 * height:
        the row is the first y where E(y) E(y+1) E(y+2) E(y+3) and NOT E(y-1)

THE V COMMENT, because one constant was read four ways in two days. Tested on the
21 published points of clinical-sample, same rule and image:
    V = (R+G+B)/3    exact 17/21  median |d| 0.0  max  2     <- the stated rule
    V = 0.299R+0.587G+0.114B  exact 11/21  median 0.0  max  8
    V = max(R,G,B)   exact 10/21  median 1.0  max 36
On 23 alone, all 145 traced columns: mean 145/145 exact, luma 3/145, max 0/145.
23 sits closest to the R-G threshold (gum 77-80 against 72) so its V floor binds,
which is why the V definition shows up there and nowhere else.

WHAT AGREEMENT WITH THE TRACE PROVES: transcription, not anatomy. The same rule on
the same image must reproduce the same rows. It is frame-specific too: 72 is inside
clinical-sample's own R-G distribution and above the 95th percentile on the img
frames, so there it admits everything and discriminates nothing. Hence the
frame-level check below, which refuses a frame the rule cannot serve.

Returned per column: row, binding test (which condition decided the row), local R-G
slope, levels to the threshold, confidence in rows at 1.5 per level. A column is
REFUSED and named, never moved, when its local slope is under 0.35 levels per row,
or when either test is satisfied on more than 90 per cent of its scan window.
Photo px throughout.
"""
import json, statistics
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
TRACE = '/downloads/gum-margin-trace-9541337b.json'
PUB = {13:(237,237,256),12:(238,236,257),11:(247,256,259),21:(255,250,243),22:(339,315,329),23:(240,224,223),14:(248,250,261)}
RG, VF = 72, 120
# SLOPE_MIN is DERIVED, not inherited from a percentile. At 0.35 levels per row a 2-level
# uncertainty in colour balance moves the row by 2/0.35 = 5.7 rows, and on the smallest crown
# in the set, 14 at 97 px, 5.7 rows is 5.9 per cent of crown height, which is the 6 per cent
# tolerance almost exactly. So 0.35 is the slope at which the margin just holds the target on
# the smallest tooth. With the mean-difference estimator it sits at the tenth percentile of
# the 21 published points and refuses 4 of them, which is where a refusal threshold belongs.
ROWS_PER_LEVEL, SLOPE_MIN, SAT_MAX = 1.5, 0.35, 0.90
SLOPE_WINDOW = 5   # rows either side
SLOPE_EST = 'mean of successive differences'   # the estimator, printed beside every slope
FRAME_SPAN = (0.05, 0.95)   # the threshold must sit inside this quantile span of the frame's R-G

im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
def rg(x, y):
    r, g, _ = px[x, y]; return r - g
def vm(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0

def scan_bounds(top, bot):
    return max(1, int(top) - 6), min(H - 4, int(top + 0.8 * (bot - top)))

def frame_check(windows):
    """Refuse the frame if the R-G threshold is outside its own distribution."""
    vals = [rg(x, y) for x, y0, y1 in windows for y in range(y0, y1)]
    vals.sort()
    q = lambda f: vals[int(f * (len(vals) - 1))]
    lo, hi = q(FRAME_SPAN[0]), q(FRAME_SPAN[1])
    return q(0.5), lo, hi, (lo <= RG <= hi)

def margin(x, top, bot):
    """(row, binding, slope, levels, conf) or (None, reason)."""
    if not (0 <= x < W): raise AssertionError(f'column {x} outside frame 0-{W}')
    y0, y1 = scan_bounds(top, bot)
    if y1 - y0 < 8: return None, 'short window'
    def c(y): return rg(x, y) <= RG
    def f(y): return vm(x, y) >= VF
    n = y1 - y0
    # Saturation anchor, and why it is the gum side. Counting the colour test over the
    # whole scan window refuses 8 of the 21 published points, because the window is
    # mostly enamel below the margin by construction. Counting it over the first 12 rows,
    # which is the gum the margin has to be found against, refuses 2 of 21 and both are 22,
    # the tooth that is refused for having no incisal line. The floor test is a brightness
    # floor and is counted over the whole window.
    gum_n = min(12, n)
    if sum(1 for y in range(y0, y0+gum_n) if c(y)) / gum_n > SAT_MAX: return None, 'colour test saturated'
    if sum(1 for y in range(y0, y1) if f(y)) / n > SAT_MAX: return None, 'floor test saturated'
    for y in range(y0, y1):
        if c(y) and f(y) and c(y+1) and f(y+1) and c(y+2) and f(y+2) and c(y+3) and f(y+3) and not (c(y-1) and f(y-1)):
            # Slope = MEAN of successive differences over an 11-row window (+-5), resolution
            # 0.1. A median of whole-level differences is quantised by construction: it returns
            # integers however wide the window, which is why an earlier version produced six
            # exact zeros and then a jump to 1.00. That "hole" was the estimator, not the image.
            # This estimator reproduces the renderer's published distribution on the 21 points:
            # median 1.60, p10 0.30, max 2.80, 4 of 21 below 0.35.
            #
            # RECORD OF A WITHDRAWN CLAIM. Commit 7188c2c states that the colour test does not
            # determine the row on 29 per cent of reference columns. That figure came from a
            # four-row window, which on an eight-bit channel quantises at 0.25 levels per row,
            # so anything under one level of change read as exactly 0.00 and six columns piled
            # up at zero. Being local does not fix resolution: the two defects are unrelated.
            # With this ten-row estimator the figures are 4 of 21 reference points and 14 per
            # cent of the 991 traced columns, per tooth 23 at 46, 14 at 40, 22 at 10, 12 at 7,
            # 11 at 7, 13 at 6, 21 at 2. The 29 per cent figure is SUPERSEDED, not reconciled.
            #
            # THE HEADLINE IS THE BINDING TEST, not a slope. It is a direct count with no window
            # and no threshold in it: on 11, 53 columns bind on the colour crossing, 8 on the
            # floor alone, 26 on both; on 23, 24 of 27 scored columns bind on the floor. So the
            # colour test does not determine the row on a minority of columns overall, but the
            # columns it does not determine are concentrated on two teeth, and on 23 the
            # brightness floor decides the row.
            vals = [(rg(x, k+1) - rg(x, k)) for k in range(max(y0, y-SLOPE_WINDOW), min(y1, y+SLOPE_WINDOW+1))]
            slope = statistics.fmean(vals) if vals else 0.0
            # Not a slow ramp: a flat R-G across the crossing means the colour test does not
            # determine the row there at all, which is the same population the binding-test
            # column reports from the other side. Naming it a slope invites someone to move
            # the threshold; it is a fact about the landmark.
            if abs(slope) < SLOPE_MIN: return None, 'colour test does not determine the row'
            bind = 'colour' if not c(y-1) and f(y-1) else ('floor' if c(y-1) and not f(y-1) else 'both')
            levels = RG - rg(x, y)
            return y, bind, slope, levels, ROWS_PER_LEVEL * max(levels, 0)
    return None, 'no crossing'

tr = json.load(open(TRACE))

# ---- transcription gate: 21 published points ----
exact = 0; ds = []; gate_ref = []
for t, pubs in sorted(PUB.items()):
    d = tr[str(t)]; x0, x1, top, bot = d['X0'], d['X1'], d['top'], d['bot']
    for frac, p in zip((0.2, 0.5, 0.8), pubs):
        x = int(round(x0 + frac*(x1-x0)))
        r = margin(x, top, bot)
        if r[0] is None: gate_ref.append((t, frac, r[1])); continue
        ds.append(abs(r[0]-p)); exact += (r[0] == p)
print(f'TRANSCRIPTION GATE 21 published points: exact {exact}/{21-len(gate_ref)} scored  median |d| {statistics.median(ds):.1f}  max {max(ds)}')
if gate_ref: print('  refused at the gate:', ', '.join(f'{t}@{int(f*100)}% ({why})' for t, f, why in gate_ref))

# ---- frame-level check ----
wins = [(x, *scan_bounds(tr[t]['top'], tr[t]['bot'])) for t in tr for x in range(int(tr[t]['X0']), int(tr[t]['X1'])+1)]
med, lo, hi, ok = frame_check(wins)
print(f'FRAME CHECK {FRAME}: tooth-band R-G median {med}, 5th {lo}, 95th {hi}, threshold {RG} -> '
      f'{"INSIDE the frame distribution, frame accepted" if ok else "OUTSIDE, frame REFUSED"}')

# ---- per-tooth, held-out columns, with binding test and refusals ----
SPENT = {t: {int(round(tr[t]['X0'] + f*(tr[t]['X1']-tr[t]['X0']))) for f in (0.2,0.5,0.8)} for t in tr}
print('\nHELD-OUT COLUMNS ONLY (outside the 21 spent points and their 12-column guard bands)')
print(f'fdi  held  exact  med|d|  bind:colour floor both  undetermined sat  med conf  p90 conf')
print(f'  (undetermined = |slope| < {SLOPE_MIN}, slope = {SLOPE_EST} over +-{SLOPE_WINDOW} rows)')
tot = 0
for t in sorted(tr, key=lambda k: -int(k)):
    d = tr[t]; curve = {int(k): v for k, v in d['curve'].items()}
    x0, x1, top, bot = d['X0'], d['X1'], d['top'], d['bot']
    guard = set()
    for s in SPENT[t]: guard |= set(range(s-12, s+13))
    got, confs, bind, ref = {}, [], {'colour':0,'floor':0,'both':0}, {'colour test does not determine the row':0,'colour test saturated':0,'floor test saturated':0,'no crossing':0,'short window':0}
    for x in range(int(x0), int(x1)+1):
        if x not in curve or x in guard: continue
        r = margin(x, top, bot)
        if r[0] is None: ref[r[1]] += 1; continue
        row, b, sl, lv, cf = r
        got[x] = row; confs.append(cf); bind[b] += 1
    held = sorted(set(got) & set(curve)); tot += len(held)
    dd = [abs(got[x]-curve[x]) for x in held]
    q = lambda v, f: sorted(v)[int(f*(len(v)-1))] if v else float('nan')
    print(f'{t:>3} {len(held):5d}  {sum(1 for v in dd if v==0):5d}  {statistics.median(dd) if dd else float("nan"):5.1f}  '
          f'{bind["colour"]:11d} {bind["floor"]:5d} {bind["both"]:4d}  {ref["colour test does not determine the row"]:11d} {ref["colour test saturated"]+ref["floor test saturated"]:3d}  '
          f'{statistics.median(confs) if confs else float("nan"):8.1f}  {q(confs,0.9):9.1f}')
print(f'total held-out columns scored: {tot}   (columns are never pooled across binding tests in the scoring above)')
