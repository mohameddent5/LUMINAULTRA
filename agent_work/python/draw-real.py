from PIL import Image, ImageDraw, ImageFont
import json
d = json.load(open('/tmp/real-proposal.json')); obs=d['obs']; p=d['proposal']
im = Image.open('image-9cd530f5.jpg').convert('RGB')
W,H = im.size
FOOT = 300
out = Image.new('RGB',(W,H+FOOT),(255,255,255))
out.paste(im,(0,0)); dr = ImageDraw.Draw(out,'RGBA')
try: F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 17)
except: F = ImageFont.load_default()
CY=(0,229,255,255); OR=(255,159,26,255)
for t in p['teeth']:
    o = obs['teeth'].get(t['tooth'])
    if not o: continue
    half = (t.get('targetWidthPx') or o['widthPx'])/2
    x0,x1 = o['centerX']-half, o['centerX']+half
    # current edge, dashed
    for x in range(int(x0),int(x1),16): dr.line([(x,o['incisalY']),(min(x+8,x1),o['incisalY'])],fill=(255,255,255,150),width=2)
    if t.get('targetIncisalY') is not None:
        dr.line([(x0,t['targetIncisalY']),(x1,t['targetIncisalY'])],fill=OR,width=4)
        dr.line([(x0,t['targetIncisalY']-14),(x0,t['targetIncisalY']+14)],fill=CY,width=2)
        dr.line([(x1,t['targetIncisalY']-14),(x1,t['targetIncisalY']+14)],fill=CY,width=2)
y = H+14
lines = [
 ("PROPOSAL - NOT A TREATMENT PLAN",(220,0,0,255)),
 ("Target proportion 0.80 width/length: DECLARED, not measured.",(0,0,0,255)),
 ("Apparent W/L on this photo: t11 1.01, t21 0.88.  As drawn: t11 0.81, t21 0.79.",(0,0,0,255)),
 ("Length change (scale ASSUMED): t11 +2.1 mm, t21 +1.2 mm.",(0,0,0,255)),
 ("Eye line NOT measured on this photo - no landmarks for it. Scale anchored on t11 mask width.",(200,0,0,255)),
 ("UNSIGNED. Requires clinician sign-off.",(0,0,0,255)),
]
for txt,c in lines:
    dr.text((14,y),txt,font=F,fill=c); y += 26
out.save('real-try-9cd530f5.png')
print('saved', out.size)
