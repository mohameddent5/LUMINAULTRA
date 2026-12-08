"""Dark-line boundary finder with a KNOWN-ANSWER GATE.

No width prints unless the finder first reproduces a contact column the
renderer published on this frame (x279 on the 14|13 contact).
Coordinate space is named at every boundary: PHOTO px throughout this file.
"""
import sys
from PIL import Image

FRAME = 'client/public/samples/clinical-sample.png'
REGION_TO_PHOTO = 1.2281          # printed from __sizes on this frame
KNOWN_CONTACT_X = 279             # renderer's published 14|13 contact column
GATE_TOL_PX = 2

def _chk_photo_px(col, W, who):
    """Coordinate-space assertion: a column must be a finite PHOTO-px index in frame."""
    if not isinstance(col, float) and not isinstance(col, int):
        raise TypeError(f'{who}: column is {type(col).__name__}, not a number')
    if not (-0.5 <= col <= W + 0.5):
        raise AssertionError(f'{who}: column {col} outside frame 0-{W} photo px')

def darkest_column(px, W, cx, sy, half):
    """Return (column_float, luma). cx, sy, column all PHOTO px."""
    _chk_photo_px(cx, W, 'darkest_column(in cx)')
    lo, hi = max(1, int(cx) - half), min(W - 1, int(cx) + half + 1)
    if hi - lo < 5:
        raise ValueError(f'window degenerate in photo px: {lo}-{hi}')
    c = min(range(lo, hi), key=lambda x: px[x, sy])
    l, m, r = px[c - 1, sy], px[c, sy], px[c + 1, sy]
    den = l - 2 * m + r
    off = 0.0 if den == 0 else max(-0.5, min(0.5, 0.5 * (l - r) / den))
    _chk_photo_px(c + off, W, 'darkest_column(out)')
    return c + off, m

def gate(px, W):
    probes = [(sy,) + darkest_column(px, W, KNOWN_CONTACT_X, sy, 30) for sy in (270, 280, 290, 300)]
    line = 'GATE rows ' + ', '.join(f'y{sy}->x{c:.1f}' for sy, c, _ in probes)
    if any(abs(c - KNOWN_CONTACT_X) > GATE_TOL_PX for _, c, _ in probes):
        raise AssertionError(f'{line}  FAILED: finder does not reproduce known contact x{KNOWN_CONTACT_X}')
    return line + f'  PASS (tol +-{GATE_TOL_PX} px)'

if '--selftest' in sys.argv:
    # prove the gate bites: feed it a known answer that is wrong for these rows
    im0 = Image.open(FRAME).convert('L'); W0, H0 = im0.size
    globals()['KNOWN_CONTACT_X'] = 525
    try:
        print(gate(im0.load(), W0)); raise SystemExit('SELFTEST FAILED: gate passed a wrong known answer')
    except AssertionError as e:
        print('SELFTEST PASS: gate refused the wrong known answer ->', str(e)[:110])
    try:
        darkest_column(im0.load(), W0, 9e5, 300, 10); print('SELFTEST FAILED: no coordinate assertion')
    except AssertionError as e:
        print('SELFTEST PASS: coordinate assertion bit ->', str(e)[:80])
    raise SystemExit(0)

im = Image.open(FRAME).convert('L'); W, H = im.size; px = im.load()
print(f'frame {FRAME} {W}x{H} photo px, region->photo {REGION_TO_PHOTO}')
print(gate(px, W))

MASKS = {  # tooth: (x0, x1, y0, y1) REGION units
    14: (173, 229, 190, 287), 13: (228, 332, 185, 289), 12: (330, 432, 188, 317),
    11: (435, 609, 195, 342), 21: (608, 787, 185, 332), 22: (828, 909, 255, 332),
    23: (855, 974, 150, 254), 24: (968, 1022, 245, 317)}
RENDERER = {14: 74, 13: 127, 12: 128, 11: 224, 21: 222, 22: 109, 23: 165}

print('\nper-tooth traced width: darkest column within +-10 photo px of each mask edge')
print('tooth  left_x  right_x  width  renderer  delta  delta%')
out = []
for t, (x0, x1, y0, y1) in sorted(MASKS.items()):
    if t == 24:
        continue
    L, R = x0 * REGION_TO_PHOTO, x1 * REGION_TO_PHOTO
    ya, yb = int(y0 * REGION_TO_PHOTO), int(y1 * REGION_TO_PHOTO)
    lefts, rights = [], []
    for sy in range(ya + 2, min(yb, H - 1) - 1):
        lefts.append(darkest_column(px, W, L, sy, 10)[0])
        rights.append(darkest_column(px, W, R, sy, 10)[0])
    lefts.sort(); rights.sort()
    lx, rx = lefts[len(lefts) // 2], rights[len(rights) // 2]
    w = rx - lx; r = RENDERER[t]
    out.append((t, w - r, 100 * (w - r) / r))
    print(f'{t:5d}  {lx:6.1f}  {rx:7.1f}  {w:5.1f}  {r:8d}  {w-r:+5.1f}  {100*(w-r)/r:+6.1f}%')
n = len(out)
print(f'\nn={n}  within 3%: {sum(1 for _,_,p in out if abs(p)<=3)}  max |delta| {max(abs(p) for _,_,p in out):.1f}%')
