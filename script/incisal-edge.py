"""The incisal edge: the gum margin's rule read downward, scored against a hand trace.

THE DEFINITION, taken from script/incisal-edge-character.py and not chosen here: on clinical-sample
the incisal edge is crown against the lower structures. Enamel above it (R-G 55-65), a redder
structure below (R-G 75-82, above the 72 the gum rule already uses), and a brightness step of 22 to
88 levels across it, median 53.

THE RULES, all three scanned downward from top + 0.30 * (bot - top) to bot + 25, the edge taken as
the last row before four consecutive rows fail the test. No new constant is introduced; the three
are the margin rule's two mechanisms and the conjunction of them:

    A  E(y) = (R - G <= 72) and (V >= 120)      the margin's enamel test, unchanged
    B  R - G <= 72                              colour only
    C  V >= 120                                 brightness only

All three are reported because the first one's score alone cannot say whether a residual is the
mechanism or the definition.

THE KNOWN ANSWER is docs/incisal-hand-trace.csv, 16 columns across tooth 11, traced by eye with no
algorithm involved. It is the whole of what exists, so the score below is the score on the data the
rule was first run against and is not a held-out figure. That is stated rather than implied.
"""
import csv
import statistics
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
TRACE = 'docs/incisal-hand-trace.csv'
MASK = '/downloads/gum-margin-trace-9541337b.json'
RG, VF = 72, 120

im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()
def rg(x, y):
    r, g, _ = px[x, y]; return r - g
def vm(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0

import json
mask = json.load(open(MASK))

def edge(x, top, bot, pred):
    y0 = max(1, int(top + 0.30 * (bot - top)))
    y1 = min(H - 5, int(bot) + 25)
    if y1 - y0 < 12: return None, 'short window'
    for y in range(y0, y1):
        if not pred(x, y) and not pred(x, y+1) and not pred(x, y+2) and not pred(x, y+3):
            if y - 1 < y0: return None, 'no enamel run above the first failure'
            return y - 1, 'ok'
    return None, 'no failure of the enamel test in the window'

rows = []
with open(TRACE) as fh:
    for line in fh:
        if line.startswith('#') or line.startswith('x,'): continue
        x, y, fdi = line.strip().split(',')
        rows.append((int(x), int(y), int(fdi)))

d = mask[str(rows[0][2])]
top, bot = d['top'], d['bot']
print('tooth %d, mask top %d, mask bottom %d, window %d..%d\n' % (rows[0][2], top, bot,
      int(top + 0.30 * (bot - top)), int(bot) + 25))

RULES = {
    'A enamel test (R-G<=72 and V>=120)': lambda x, y: rg(x, y) <= RG and vm(x, y) >= VF,
    'B colour crossing only (R-G<=72)': lambda x, y: rg(x, y) <= RG,
    'C brightness floor only (V>=120)': lambda x, y: vm(x, y) >= VF,
}
for name, pred in RULES.items():
    got = []; refused = []
    for x, y, _ in rows:
        r, _why = edge(x, top, bot, pred)
        (got.append((x, y, r)) if r is not None else refused.append((x, y)))
    n = len(got)
    if not n:
        print('%-36s no column returned a row' % name); continue
    ds = [abs(r - y) for _, y, r in got]
    print('%-36s scored %2d refused %2d  exact %2d  within 2 %2d  within 4 %2d  median |d| %.1f  max %d'
          % (name, n, len(refused), sum(1 for v in ds if v == 0), sum(1 for v in ds if v <= 2),
             sum(1 for v in ds if v <= 4), statistics.median(ds), max(ds)))
    print('   signed: ' + ', '.join('%+d' % (r - y) for _, y, r in got))
    if refused: print('   refused columns: ' + ', '.join(str(x) for x, _ in refused))
print()
print('READ THIS AS A DEFINITION DIFFERENCE, NOT A RESIDUAL. Every mechanism reports the BOTTOM of the')
print('transition band; the hand trace records the TOP of it, which is where the eye says the crown')
print('stops. The band is 3 to 5 rows wide on the flat part of the edge and narrows to 1 row at the')
print('embrasure. Which of the two is "the incisal edge" changes what an outline that stops short is')
print('short by, so it is not settled here.')
