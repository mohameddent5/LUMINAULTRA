"""Three candidate incisal-edge rules, scored against the hand trace, and why none of them ships yet.

THE KNOWN ANSWER is docs/incisal-hand-trace.csv: 16 columns across tooth 11, read by eye at 3x and 8x with
+-2 rows of precision, produced by no algorithm. Its header states the definition: the row is the TOP of the
transition, the last row that is still crown.

THREE RULES, each implementing a different reading of that definition:

  A  enamel test, bottom of the band     the gum rule's own test (R-G <= 72 and V >= 120) read downward, the
                                          row being the last one before four consecutive failures. This is
                                          what script/incisal-edge.py already reported.
  B  top of the transition                the dominant brightness step in the window, then the row where the
                                          value first leaves the plateau above it by more than 2 levels. This
                                          implements the hand trace's stated definition rather than the enamel
                                          test's, and it is the only one of the three that does.
  C  B plus a colour condition            B, accepted only where the material four rows below the row is at
                                          least dRG redder than four rows above, on the theory that the crown
                                          ends where the redder lower structure begins.

WHAT EACH ONE HAS TO DO, and both halves are reported for every rule:
  1  land on the hand trace, which is the only known answer for an incisal edge that exists
  2  refuse on the stretch of 23 where the photograph has no boundary, 1051 to 1123, where the renderer
     measured falls of 1 to 18 levels and the drawing shows nothing. A rule that reports a row there has
     invented one, and that is the failure this script exists to catch.

THE SELECTION IS NOT HELD OUT. Rule B's parameters (a 3-row step, a 2-level noise floor, a 4-row plateau)
were chosen while looking at these same 16 columns, so its score is a fit and not a validation. There is no
second hand-traced edge to validate against, and saying so is the honest alternative to implying one.
"""
import csv
import json
import statistics
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
TRACE = 'docs/incisal-hand-trace.csv'
MASK = 'script/data/gum-margin-trace.json'

im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
mask = json.load(open(MASK))

def V(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0

def RG(x, y):
    r, g, _ = px[x, y]; return r - g

def window(top, bot):
    return int(top + 0.30 * (bot - top)), min(H - 6, bot + 60)

def rule_a(x, top, bot):
    y0, y1 = window(top, bot)
    for y in range(y0, y1):
        if all(not (RG(x, y + k) <= 72 and V(x, y + k) >= 120) for k in range(4)):
            return (y - 1 if y - 1 >= y0 else None), 'ok'
    return None, 'no crossing'

def rule_b(x, top, bot, floor, noise=2.0):
    y0, y1 = window(top, bot)
    best, besty = -1e9, None
    for y in range(y0 + 4, y1 - 3):
        f = V(x, y) - V(x, y + 3)
        if f > best:
            best, besty = f, y
    if besty is None:
        return None, 'short window'
    if best < floor:
        return None, 'step under the floor'
    plat = statistics.median([V(x, k) for k in range(besty - 4, besty)])
    for k in range(besty - 4, besty + 1):
        if V(x, k) <= plat - noise:
            return k, 'ok'
    return None, 'no departure from the plateau'

def rule_c(x, top, bot, floor, drg, noise=2.0):
    y0, y1 = window(top, bot)
    cands = []
    for y in range(y0 + 4, y1 - 3):
        cands.append((V(x, y) - V(x, y + 3), y))
    cands.sort(reverse=True)
    for st, y in cands[:6]:
        if st < floor:
            return None, 'step under the floor'
        plat = statistics.median([V(x, k) for k in range(y - 4, y)])
        row = next((k for k in range(y - 4, y + 1) if V(x, k) <= plat - noise), None)
        if row is None:
            continue
        if RG(x, row + 4) - RG(x, row - 4) >= drg:
            return row, 'ok'
    return None, 'no qualifying step'

hand = []
for line in open(TRACE):
    if line.startswith('#') or line.startswith('x,'):
        continue
    x, y, fdi = line.strip().split(',')
    hand.append((int(x), int(y)))

# the floor for B and C: the weakest dominant step among the columns the hand trace confirms
steps = []
for x, _ in hand:
    y0, y1 = window(238, 420)
    steps.append(max(V(x, y) - V(x, y + 3) for y in range(y0 + 4, y1 - 3)))
floor = min(steps)

print('the floor: the weakest dominant step among the 16 hand-traced columns is %.1f levels' % floor)
print('  (the strongest is %.1f, the median %.1f)\n' % (max(steps), statistics.median(steps)))

def score(name, fn):
    ds, refused = [], []
    for x, y in hand:
        r, why = fn(x, 238, 420)
        (ds.append(abs(r - y)) if r is not None else refused.append((x, why)))
    print('%-28s hand: scored %2d of 16  exact %2d  within 2 %2d  within 4 %2d  median |d| %-4s  max %-4s  refused %d'
          % (name, len(ds), sum(1 for d in ds if d == 0), sum(1 for d in ds if d <= 2),
             sum(1 for d in ds if d <= 4), statistics.median(ds) if ds else '-', max(ds) if ds else '-', len(refused)))
    return ds

dA = score('A  enamel test, bottom', lambda x, t, b: rule_a(x, t, b))
dB = score('B  top of the transition', lambda x, t, b: rule_b(x, t, b, floor))
dC = score('C  B plus colour (dRG 5)', lambda x, t, b: rule_c(x, t, b, floor, 5.0))

print('\nSIGNED RESIDUALS, rule B, in hand-trace order (negative means the rule sits above the eye):')
resid = []
for x, y in hand:
    r, why = rule_b(x, 238, 420, floor)
    resid.append('%+d' % (r - y) if r is not None else 'refused')
print('  ' + ', '.join(resid))
worst = max(((abs(rule_b(x, 238, 420, floor)[0] - y), x) for x, y in hand if rule_b(x, 238, 420, floor)[0] is not None))
print('  worst column %d at %d rows' % (worst[1], worst[0]))

print('\nTHE SECOND HALF OF THE TEST: 23, capped 1051-1123 where the drawing shows nothing, against drawn 1124-1187')
print('rule                        capped accepted  median row   drawn accepted  median row')
for name, fn in (('A  enamel test, bottom', lambda x: rule_a(x, 183, 312)),
                 ('B  top of the transition', lambda x: rule_b(x, 183, 312, floor)),
                 ('C  B plus colour (dRG 5)', lambda x: rule_c(x, 183, 312, floor, 5.0))):
    capped = [r for x in range(1051, 1124) for r, why in [fn(x)] if r is not None]
    drawn = [r for x in range(1124, 1188) for r, why in [fn(x)] if r is not None]
    print('%-26s %2d of 73      %-12s %2d of 64      %s'
          % (name, len(capped), statistics.median(capped) if capped else '-', len(drawn),
             statistics.median(drawn) if drawn else '-'))

print('\nWHY NONE OF THEM SHIPS YET. B is the only rule that implements the hand trace\'s own definition and it')
print('lands within 2 rows on 9 of 16 columns, but on the stretch of 23 where there is no boundary it still')
print('returns rows, taken from the crown\'s own shading step well above the incisal edge: that is an invented')
print('edge, which is the failure this product may not commit. The colour condition that was meant to separate')
print('them, C, instead rejects 23\'s drawn stretch, so it is not the answer either.')
