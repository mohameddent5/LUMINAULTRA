"""Where in the dark line each instrument puts the boundary, and what that does to the width.

WHY. Two implementations disagree on the width of the same three teeth on the same frame: build has 11 at 215,
12 at 123, 13 at 127 from the app's own contact rows; the renderer has 11 at 233 as a maximum over the 52 rows
where both sides are contact minima, with a median of 224 across all readable rows. 18 px on 11 is too big for
rounding, and the suspicion is a convention difference: a dark interproximal line is about ten columns wide and
"the boundary" can be its left edge, its centre or its right edge, on each side.

WHAT THIS PRINTS. For each interior contact, the row the app's contact detector chose, the brightness profile
across the line, the line's extent by a stated rule, and then the width of each tooth under four conventions:

  right edge to right edge     what the app's own width uses: contactBetweenPolys reports the rightmost set
                               column of the left polygon at the contact row, so a tooth's width is the
                               distance between the right edge of its distal neighbour and the right edge of
                               itself, both at their own contact rows
  left to left                 the same convention mirrored
  centre to centre             the middle of each dark line
  bright to bright             the inner edges, i.e. the bright crown between the two lines

THE LINE'S EXTENT is found by a stated rule and not by eye: the minimum of V across the window, then the run
around it whose V stays below the midpoint between that minimum and the larger of the two bright plateaus on
either side. The midpoint is the only threshold here and it is a property of the profile, not a tuning knob.
"""
import json
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
im = Image.open(FRAME).convert('RGB'); W, H = im.size; px = im.load()

def V(x, y):
    r, g, b = px[x, y]; return (r + g + b) / 3.0

# the app's own contact rows and columns, from script/test-tooth-width.ts on the same frame
CONTACTS = {
    '14|13': (282, 270),
    '13|12': (409, 306),
    '12|11': (532, 287),
    '11|21': (747, 300),
}

def line_extent(x0, y, half=9):
    prof = [(x, V(x, y)) for x in range(x0 - half, x0 + half + 1)]
    lo = min(prof, key=lambda p: p[1])
    left_plateau = max(v for x, v in prof if x < lo[0] - 3) if any(x < lo[0] - 3 for x, _ in prof) else lo[1]
    right_plateau = max(v for x, v in prof if x > lo[0] + 3) if any(x > lo[0] + 3 for x, _ in prof) else lo[1]
    mid = (lo[1] + max(left_plateau, right_plateau)) / 2.0
    x = lo[0]
    while x - 1 >= prof[0][0] and V(x - 1, y) < mid:
        x -= 1
    a = x
    x = lo[0]
    while x + 1 <= prof[-1][0] and V(x + 1, y) < mid:
        x += 1
    b = x
    return a, b, lo[0], lo[1], mid, prof

print('THE DARK LINE AT EACH INTERIOR CONTACT, clinical-sample')
print('pair    row  min col  Vmin  line cols  width  midpoint   profile V across the line')
edges = {}
for pair, (x0, y) in CONTACTS.items():
    a, b, mn, vmin, mid, prof = line_extent(x0, y)
    edges[pair] = (a, b)
    print('%s %5d %7d %5.0f %6d-%-4d %5d %8.1f   %s' % (
        pair, y, mn, vmin, a, b, b - a + 1, mid,
        ' '.join('%.0f' % v for _, v in prof)))

print('\nWIDTHS UNDER FOUR CONVENTIONS (px), and the renderer\'s figures for comparison')
print('tooth  right-right  left-left  centre-centre  bright-bright   renderer max  renderer median')
renderer = {'11': (233, 224), '12': (133, 128), '13': (134, 127)}
def width(pair_distal, pair_mesial, which):
    """the tooth between two contacts; which picks the convention"""
    d, m = edges[pair_distal], edges[pair_mesial]
    if which == 'rr': return m[1] - d[1]
    if which == 'll': return m[0] - d[0]
    if which == 'cc': return (m[0] + m[1]) / 2 - (d[0] + d[1]) / 2
    if which == 'bb': return m[0] - d[1]
for tooth, distal, mesial in (('13', '14|13', '13|12'), ('12', '13|12', '12|11'), ('11', '12|11', '11|21')):
    rmax, rmed = renderer[tooth]
    print('%5s %12d %10d %14.1f %14d %13d %15d' % (
        tooth, width(distal, mesial, 'rr'), width(distal, mesial, 'll'),
        width(distal, mesial, 'cc'), width(distal, mesial, 'bb'), rmax, rmed))

print('\nRATIOS UNDER EACH CONVENTION, denominator named every time')
for which, name in (('rr', 'right-right'), ('ll', 'left-left'), ('cc', 'centre-centre'), ('bb', 'bright-bright')):
    w11 = width('12|11', '11|21', which); w12 = width('13|12', '12|11', which); w13 = width('14|13', '13|12', which)
    print('  %-14s 12/11 = %d/%d = %.3f   13/11 = %d/%d = %.3f' % (name, w12, w11, w12 / w11, w13, w11, w13 / w11))
print('  %-14s 12/11 = %d/%d = %.3f   13/11 = %d/%d = %.3f' % ('renderer max', 133, 233, 133 / 233, 134, 233, 134 / 233))
print('  %-14s 12/11 = %d/%d = %.3f   13/11 = %d/%d = %.3f' % ('renderer median', 128, 224, 128 / 224, 127, 224, 127 / 224))
