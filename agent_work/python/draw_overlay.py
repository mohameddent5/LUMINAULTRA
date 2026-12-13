import json, re
from PIL import Image, ImageDraw, ImageFont

d = json.load(open('design.json'))
PXP = 15.9; OX = 648.0; OY = 476.0

def flatten(path, n=28):
    toks = re.findall(r'[MCZ]|-?\d+\.?\d*(?:e-?\d+)?', path)
    pts, i, cur, start = [], 0, None, None
    while i < len(toks):
        t = toks[i]
        if t == 'M':
            cur = (float(toks[i+1]), float(toks[i+2])); start = cur
            pts.append(cur); i += 3
        elif t == 'C':
            p1 = (float(toks[i+1]), float(toks[i+2]))
            p2 = (float(toks[i+3]), float(toks[i+4]))
            p3 = (float(toks[i+5]), float(toks[i+6]))
            for k in range(1, n+1):
                u = k/n; v = 1-u
                x = v**3*cur[0] + 3*v*v*u*p1[0] + 3*v*u*u*p2[0] + u**3*p3[0]
                y = v**3*cur[1] + 3*v*v*u*p1[1] + 3*v*u*u*p2[1] + u**3*p3[1]
                pts.append((x, y))
            cur = p3; i += 7
        elif t == 'Z':
            pts.append(start); i += 1
        else:
            i += 1
    return pts

def render(ysc, out, label):
    im = Image.open('image-b79995f2.jpg').convert('RGB')
    ov = Image.new('RGBA', im.size, (0,0,0,0))
    dr = ImageDraw.Draw(ov)
    for t in d['teeth']:
        ey = t['edgeY']
        pts = [(OX + x*PXP, OY + (ey + (y-ey)*ysc)*PXP) for x, y in flatten(t['path'])]
        dr.line(pts, fill=(0, 235, 255, 235), width=2, joint='curve')
    out_im = Image.alpha_composite(im.convert('RGBA'), ov).convert('RGB')
    dr2 = ImageDraw.Draw(out_im)
    try:
        f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
    except Exception:
        f = ImageFont.load_default()
    dr2.text((24, im.size[1]-34), label, font=f, fill=(0, 235, 255))
    out_im.save(out)
    print('wrote', out)

render(1.0,      'overlay_a.png', 'design at true length 11.0 mm')
render(8.3/11.0, 'overlay_b.png', 'design compressed to his 8.3 mm crown')
