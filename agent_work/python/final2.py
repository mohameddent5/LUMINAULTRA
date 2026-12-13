from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
OL=np.load('ol2.npy',allow_pickle=True)
W=1400
def F(s,b=False):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
BG=(16,18,22); FG=(238,240,244); DIM=(142,150,162); ACC=(90,215,255); ACC2=(255,0,170)
x0,x1,y0,y1=385,915,300,540; S=W/(x1-x0)
pw,ph=W,int((y1-y0)*S)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
for o in OL:
    pts=[(PX(a),PY(b)) for a,b in o]
    od.polygon(pts,fill=(90,215,255,26))
    od.line(pts,fill=(255,255,255,250),width=3,joint='curve')
P1=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d1=ImageDraw.Draw(P1)
mx=PX(648)
for yy in range(0,ph,14): d1.line([(mx,yy),(mx,min(yy+7,ph))],fill=ACC2,width=2)
d1.text((mx+8,8),'midline',font=F(17,True),fill=(255,80,200))
for nm,w,cx in [('LATERAL L','6.4 mm',430),('CENTRAL L','8.5 mm',560),('CENTRAL R','9.1 mm',700),('LATERAL R','5.3 mm',830)]:
    tw=max(d1.textlength(t,font=F(18,True)) for t in (nm,w))
    d1.rectangle([PX(cx)-tw/2-9,PY(500)-27,PX(cx)+tw/2+9,PY(500)+27],fill=(8,8,10))
    d1.multiline_text((PX(cx),PY(500)),nm+'\n'+w,font=F(18,True),fill=(255,255,255),anchor='mm',align='center',spacing=3)
HDR=158; TBL=400; DES=348; PAD=34
canvas=Image.new('RGB',(W,HDR+ph+TBL+DES),BG)
canvas.paste(P1,(0,HDR))
dc=ImageDraw.Draw(canvas)
dc.text((PAD,26),'LUMINAULTRA',font=F(42,True),fill=FG)
dc.text((PAD,78),'one-case DSD demo, checked against your scan',font=F(23),fill=ACC)
dc.text((PAD,114),'Edges detected automatically on your photo, then hand-verified for this case. No textbook averages anywhere.',font=F(17),fill=DIM)
y=HDR+ph
dc.line([(0,y),(W,y)],fill=(40,44,52),width=2)
y+=26
dc.text((PAD,y),'MEASURED, TOOTH BY TOOTH',font=F(21,True),fill=ACC); y+=46
cols=[PAD,PAD+340,PAD+540,PAD+730]
for i,h in enumerate(['TOOTH','WIDTH','VISIBLE HEIGHT','NOTE']):
    dc.text((cols[i],y),h,font=F(17,True),fill=DIM)
y+=36
rows=[('Upper left lateral','6.4 mm','5.4 mm','lower lip covers the incisal edge'),
      ('Upper left central','8.5 mm','6.7 mm','lower lip covers the incisal edge'),
      ('Upper right central','9.1 mm','8.3 mm','full crown visible, this is the reference'),
      ('Upper right lateral','5.3 mm','not readable','shadow and lip, excluded from the ratios')]
for i,r in enumerate(rows):
    if i%2==0: dc.rectangle([PAD-12,y-8,W-PAD,y+34],fill=(24,27,33))
    for j,t in enumerate(r):
        dc.text((cols[j],y),t,font=F(18,True if j==0 else False),fill=FG if j<3 else DIM)
    y+=42
y+=14
dc.text((PAD,y),'Scale 15.9 px = 1 mm, fixed by your own central incisor, then checked against your scan:',font=F(18),fill=DIM)
y+=30
dc.text((PAD,y),'central width ratio, left over right:  photo 0.94  |  your scan 0.94  |  0.1% apart',font=F(19,True),fill=ACC)
y+=28
dc.text((PAD,y),'lateral over central ratio:  photo 0.75  |  your scan 0.77  |  3% apart',font=F(19,True),fill=ACC)
y+=44
dc.line([(0,y),(W,y)],fill=(40,44,52),width=2); y+=24
dc.text((PAD,y),'WHAT THE DESIGN CHANGES',font=F(21,True),fill=ACC); y+=46
items=[('Central incisors','8.8 x 8.3 mm each','yours differ 7% in width and the right one is 1.6 mm taller'),
       ('Lateral incisors','6.6 x 7.6 mm each','kept at your own 0.75 ratio, not the golden 0.62'),
       ('Incisal plane','levelled','right central edge sits 0.75 mm lower than the left'),
       ('Gum zeniths','levelled','right central margin sits 1.25 mm higher than the left')]
for i,(a,b,c) in enumerate(items):
    if i%2==0: dc.rectangle([PAD-12,y-8,W-PAD,y+46],fill=(24,27,33))
    dc.text((PAD,y),a,font=F(18,True),fill=FG)
    dc.text((PAD+340,y),b,font=F(18,True),fill=ACC)
    dc.text((PAD+620,y),c,font=F(17),fill=DIM)
    y+=54
canvas.save('LUMINAULTRA_DSD.png'); print(canvas.size)
