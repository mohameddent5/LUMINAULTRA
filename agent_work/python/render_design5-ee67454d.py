"""DESIGN RENDER v4, 3ec59bb9, CENTRALS ONLY. The footer is produced by dsdRender.ts, not by this file.

This script is allowed to do exactly three things: read the frame's traced geometry, hand the Observation
to the rule engine through plan.js, and draw what comes back. It writes no sentence. Every number on the
face, every comparison and every label comes from footerLines() in /tmp/dsd_run/rules/dsdRender.ts, so the
drawing and the module cannot disagree.

Crop, colours, fonts and line breaks are presentation and live here. The crop is derived from the traced
tooth extents rather than hand-tuned.
"""
import json, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FR = '3ec59bb9'
RULES = '/tmp/dsd_run/rules'
CROWN = {'3ec59bb9': 'crown-3ec59bb9-b717dac7.json'}[FR]

z = np.load('/tmp/chk/geom2_%s.npz' % FR, allow_pickle=True)
geom = {t['tooth']: t for t in list(z['teeth']) if t['crown_top'] is not None}
js = {str(s['tooth']): s for s in json.load(open('/downloads/' + CROWN))['summary']}

LABELS = ['13', '12', '11', '21', '22', '23']
W11 = geom['11']['Wt']
MAD = 0.0655 * W11                      # mean absolute difference between the margin estimates
NOISE = MAD / (np.sqrt(2) * 0.7979)     # sigma per estimator, dsdEyes.sigmaFromMeanAbsDifference

teeth = {}
for lab in LABELS:
    g, e = geom.get(lab), js.get(lab)
    if not g or not e:
        continue
    teeth['t' + lab] = dict(
        id='t' + lab, visible=bool(e['measurable']), widthPx=float(g['Wt']),
        lengthPx=float(e['incisal_row_colour_rule']) - float(g['crown_top']),
        incisalY=float(e['incisal_row_colour_rule']), zenithY=float(g['crown_top']),
        centerX=float(g['xl'] + g['xr']) / 2.0,
        incisalYProvenance='INFERRED', zenithYProvenance='INFERRED',
        provenanceNote='margin traced blind then the mask top; edge from the crown trace colour rule',
        incisalYSecondSource=float(g['yb']))

# Capture compliance, computed from the frame: is the lower lip over the incisal edges of the centrals?
centrals = [teeth['t11'], teeth['t21']]
# The sign is stated, not implied: lip row minus incisal row, positive = the lip sits below the edge.
over = [(lab, float(geom[lab]['lip_top']) - teeth['t' + lab]['incisalY']) for lab in ('11', '21')]
cover = [(lab, d) for lab, d in over if d > 2 * NOISE]
if cover:
    compliance = dict(verdict='LIP_OVER_INCISAL', provenance='INFERRED',
                      note='the lip row sits %.1f frame rows above the incisal edge of %s, against 2 sigma = %.1f frame rows'
                           % (-cover[0][1], cover[0][0], 2 * NOISE))
else:
    compliance = dict(verdict='PASS', provenance='INFERRED',
                      note='the lip row is %.1f and %.1f frame rows below the incisal edge of the two centrals '
                           '(lip row minus incisal row), against 2 sigma = %.1f frame rows'
                           % (over[0][1], over[1][1], 2 * NOISE))

obs = dict(teeth=teeth, face={}, scale=dict(mmPerPx=8.5 / W11, provenance='ASSUMED',
           anchorNote='central width ASSUMED 8.5 mm; sets units only'),
           landmarkNoisePx=float(NOISE), frameCompliance=compliance)

# ── the drawing's own map, computed BEFORE the plan is requested ──
# The footer must state the factor between frame pixels and render pixels, and it cannot state a factor
# it was not given. So the crop and zoom are decided first, declared to the engine, and asserted back.
im = Image.open('/downloads/image-%s.jpg' % FR).convert('RGB')
xs = [t['centerX'] - t['widthPx'] / 2 for t in teeth.values()] + [t['centerX'] + t['widthPx'] / 2 for t in teeth.values()]
ys0 = [t['zenithY'] for t in teeth.values()]; ys1 = [t['incisalY'] for t in teeth.values()]
x0, x1 = int(min(xs) - 18), int(max(xs) + 18)
y0, y1 = int(min(ys0) - 30), int(max(ys1) + 22)
Z = 2.5
drawing = dict(zoom=float(Z), originX=float(x0), originY=float(y0),
               frameWidthPx=int(im.size[0]), frameHeightPx=int(im.size[1]))
obs['drawing'] = drawing

plan = json.loads(subprocess.run(['node', RULES + '/out/plan.js'], input=json.dumps(obs),
                                 capture_output=True, text=True, check=True).stdout)
assert plan['drawing'] == drawing, ('plan echoed a different drawing map than the one drawn: %r vs %r'
                                    % (plan['drawing'], drawing))

crop = im.crop((x0, y0, x1, y1))
by = {t['tooth']: t for t in plan['teeth']}
print('rows/mm %.2f  sigma %.2f rows  edge threshold %.2f' % (1 / obs['scale']['mmPerPx'], NOISE, 2 * NOISE * np.sqrt(2)))
for t in plan['teeth']:
    print(' ', t['tooth'], t['status'], t.get('targetIncisalY'), t.get('resultingWL'), '|', t['reason'])
print('edge label:', repr(plan['edgeLabel']))

W, H = int(crop.size[0] * Z), int(crop.size[1] * Z)
crop = crop.resize((W, H), Image.LANCZOS)
ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(ov)
Y = lambda row: int(round((row - y0) * Z))
X = lambda col: int(round((col - x0) * Z))
f_tag = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)

def dashed(dr, xa, xb, yy, col, dash=9, gap=7, w=2):
    x = xa
    while x < xb:
        dr.line([(x, yy), (min(x + dash, xb), yy)], fill=col, width=w)
        x += dash + gap

CYAN = (0, 240, 255, 255); ORANGE = (255, 140, 0, 255)

# Proposed edges first: adjacent teeth the engine put on the SAME row are drawn as one segment, so a
# shared plane has no seam at the contact. The row is the engine's; only the joining is ours.
groups = {}
for lab in LABELS:
    t, p = teeth.get('t' + lab), by.get('t' + lab)
    if t and p and p['status'] == 'PROPOSED' and p.get('targetIncisalY') is not None:
        groups.setdefault(round(p['targetIncisalY'], 3), []).append((t, p))
for row, items in groups.items():
    xa = min(X(t['centerX'] - t['widthPx'] / 2) for t, _ in items)
    xb = max(X(t['centerX'] + t['widthPx'] / 2) for t, _ in items)
    d.line([(xa, Y(row)), (xb, Y(row))], fill=CYAN, width=4)

for lab in LABELS:
    t, p = teeth.get('t' + lab), by.get('t' + lab)
    if not t or not p:
        continue
    xa, xb = X(t['centerX'] - t['widthPx'] / 2), X(t['centerX'] + t['widthPx'] / 2)
    if p['status'] == 'PROPOSED' and p.get('targetIncisalY') is not None:
        dashed(d, xa, xb, Y(t['incisalY']), (255, 255, 255, 90))
    else:
        txt = 'not\nproposed' if p['status'] == 'NOT_PROPOSED' else 'insufficient\nevidence'
        cx = (xa + xb) // 2
        yy = Y(t['zenithY'] + 0.30 * (t['incisalY'] - t['zenithY']))
        bb = d.multiline_textbbox((0, 0), txt, font=f_tag, align='center')
        d.rectangle([cx - (bb[2] - bb[0]) // 2 - 3, yy - 2, cx + (bb[2] - bb[0]) // 2 + 3, yy + (bb[3] - bb[1]) + 4],
                    fill=(0, 0, 0, 130))
        d.multiline_text((cx - (bb[2] - bb[0]) // 2, yy), txt, font=f_tag, fill=ORANGE, align='center')

if plan['edgeLabel']:
    t11 = teeth['t11']
    lx, ly = X(t11['centerX'] - t11['widthPx'] / 2) + 6, Y(by['t11']['targetIncisalY']) - 30
    bb = d.textbbox((0, 0), plan['edgeLabel'], font=f_tag)
    d.rectangle([lx - 4, ly - 3, lx + (bb[2] - bb[0]) + 4, ly + (bb[3] - bb[1]) + 5], fill=(0, 0, 0, 165))
    d.text((lx, ly), plan['edgeLabel'], font=f_tag, fill=CYAN)

out = Image.alpha_composite(crop.convert('RGBA'), ov).convert('RGB')

# ── footer: verbatim from dsdRender.ts, wrapped here only ──
def colour(css):
    """dsdRender colours are CSS strings; this only converts them, it never chooses one."""
    if css.startswith('#'):
        return tuple(int(css[i:i + 2], 16) for i in (1, 3, 5))
    inner = css[css.index('(') + 1:css.rindex(')')].split(',')
    r, g, b = (int(float(v)) for v in inner[:3])
    a = float(inner[3]) if len(inner) > 3 else 1.0
    return (r, g, b) if a >= 0.999 else (r, g, b, int(round(a * 255)))

fs = {True: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 19),
      False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)}
pad, lh = 18, 24
maxw = W - 2 * pad - 2
rows = []
for i, line in enumerate(plan['footer']):
    font = fs[i == 0]
    cur = ''
    for word in line['text'].split(' '):
        nxt = (cur + ' ' + word) if cur else word
        if font.getlength(nxt) > maxw and cur:
            rows.append((cur, colour(line['color']), i == 0)); cur = word
        else:
            cur = nxt
    if cur:
        rows.append((cur, colour(line['color']), i == 0))
panel_h = pad * 2 + lh * len(rows) + 8
panel = Image.new('RGB', (W, panel_h), (18, 18, 20))
dp = ImageDraw.Draw(panel)
yy = pad
for txt, col, big in rows:
    dp.text((pad, yy), txt, font=fs[big], fill=col)
    yy += lh
final = Image.new('RGB', (W, H + panel_h), (18, 18, 20))
final.paste(out, (0, 0)); final.paste(panel, (0, H))
OUT = '/downloads/design-3ec59bb9-centrals-levelled-v5.png'
final.save(OUT)

# ── measure what was actually drawn, in both spaces, and say which is which ──
import numpy as np
a = np.array(final.convert('RGB'))
band = (a[:, :, 0] < 90) & (a[:, :, 1] > 200) & (a[:, :, 2] > 220)   # the cyan of the proposed edge
band[H:, :] = False                                                  # footer text is cyan too; the drawing is above it
runs = {}
for r in range(H):
    cols = np.where(band[r])[0]
    if len(cols) == 0:
        continue
    # longest unbroken run of cyan on this row: the drawn line is one long run, the label is short glyphs
    best = cur = 1
    for i in range(1, len(cols)):
        cur = cur + 1 if cols[i] == cols[i - 1] + 1 else 1
        best = max(best, cur)
    if best >= 60:
        runs[r] = (best, int(cols.min()), int(cols.max()))
print('wrote', OUT, final.size)
if runs:
    rr = sorted(runs)
    r0, r1 = rr[0], rr[-1]
    c0 = min(v[1] for v in runs.values()); c1 = max(v[2] for v in runs.values())
    print('drawn edge, RENDER space: rows %d-%d, cols %d-%d' % (r0, r1, c0, c1))
    print('the same edge, FRAME space: rows %.1f-%.1f, cols %.1f-%.1f  (zoom %.2f, origin col %d row %d)'
          % (r0 / Z + y0, r1 / Z + y0, c0 / Z + x0, c1 / Z + x0, Z, x0, y0))
    print('engine target row, FRAME space: %s' % sorted({round(t['targetIncisalY'], 2)
          for t in plan['teeth'] if t.get('targetIncisalY') is not None}))
    print('the drawn band is %d render rows thick (line width), centre %.1f render = %.1f frame'
          % (r1 - r0 + 1, (r0 + r1) / 2, (r0 + r1) / 2 / Z + y0))
else:
    print('NO drawn edge found')
