from PIL import Image, ImageDraw, ImageFont
import numpy as np

def F(s, b=False):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if b else ''), s)

A = Image.open('image-b79995f2.jpg').convert('RGB')
B = Image.open('warped3.png').convert('RGB')

BOX = (272, 252, 942, 548)
a = A.crop(BOX); b = B.crop(BOX)
S = 1.60
a = a.resize((int(a.width*S), int(a.height*S)), Image.LANCZOS)
b = b.resize((int(b.width*S), int(b.height*S)), Image.LANCZOS)
PW, PH = a.size

PAD = 26
W = PW + PAD*2
HDR = 118
TAG = 54
CAP = 132
H = HDR + TAG + PH + 22 + TAG + PH + CAP

BG = (12, 13, 16)
d = Image.new('RGB', (W, H), BG)
dr = ImageDraw.Draw(d)

dr.text((PAD, 34), 'YOUR SMILE, CORRECTED', font=F(38, True), fill=(255, 255, 255))
dr.text((PAD, 80), 'Both panels are your own teeth. The lower one is the same photo with the four front teeth evened out.',
        font=F(17), fill=(140, 146, 156))

yA = HDR + TAG
d.paste(a, (PAD, yA))
yB = yA + PH + 22 + TAG
d.paste(b, (PAD, yB))

def tag(x, y, txt, col):
    w = dr.textlength(txt, font=F(22, True))
    dr.rectangle([x, y, x + w + 26, y + 40], fill=(8, 9, 11))
    dr.text((x + 13, y + 9), txt, font=F(22, True), fill=col)

tag(PAD, yA - TAG + 10, 'NOW', (205, 211, 219))
tag(PAD, yB - TAG + 10, 'DESIGN', (60, 214, 232))

cy = yB + PH + 34
items = [('CENTRAL', '8.8 x 8.3 mm'), ('LATERAL', '6.6 x 7.6 mm'),
         ('INCISAL PLANE', 'levelled'), ('GUM LINE', 'levelled')]
colw = W / len(items)
for i, (k, v) in enumerate(items):
    cx = colw * i + colw / 2
    kw = dr.textlength(k, font=F(15))
    dr.text((cx - kw/2, cy), k, font=F(15), fill=(120, 126, 136))
    vw = dr.textlength(v, font=F(21, True))
    dr.text((cx - vw/2, cy + 26), v, font=F(21, True), fill=(60, 214, 232))

d.save('before_after2.png')
print(d.size)
