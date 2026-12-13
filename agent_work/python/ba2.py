from PIL import Image, ImageDraw, ImageFont
def F(s,b=False): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
BG=(14,16,20); FG=(240,242,246); DIM=(150,158,170); ACC=(90,215,255)
cx0,cx1,cy0,cy1=395,905,300,545
W=1400; S=W/(cx1-cx0); ph=int((cy1-cy0)*S)
pa=Image.open('image-b79995f2.jpg').convert('RGB').crop((cx0,cy0,cx1,cy1)).resize((W,ph),Image.LANCZOS)
pb=Image.open('warped2.png').convert('RGB').crop((cx0,cy0,cx1,cy1)).resize((W,ph),Image.LANCZOS)
HDR=132; TAG=0; CAP=110
yA=HDR; yTagA=yA+ph; yB=yTagA+TAG; yTagB=yB+ph; yCap=yTagB+TAG
canvas=Image.new('RGB',(W,yCap+CAP),BG)
canvas.paste(pa,(0,yA))
canvas.paste(pb,(0,yB))
d=ImageDraw.Draw(canvas)
d.rectangle([26,yA+20,26+120,yA+58],fill=(10,10,12))
d.rectangle([26,yB+20,26+150,yB+58],fill=(10,10,12))
d.text((34,26),'YOUR SMILE, CORRECTED',font=F(40,True),fill=FG)
d.text((34,80),'Both panels are your own teeth. The lower one is the same photo with the four front teeth evened out to the design.',font=F(18),fill=DIM)
d.text((44,yA+30),'NOW',font=F(21,True),fill=(210,216,224))
d.text((44,yB+30),'DESIGN',font=F(21,True),fill=ACC)
items=[('CENTRAL','8.8 x 8.3 mm'),('LATERAL','6.6 x 7.6 mm'),('INCISAL PLANE','levelled'),('GUM LINE','levelled')]
xw=W/4
for i,(k,v) in enumerate(items):
    cx=int(xw*i+xw/2)
    d.text((cx,yCap+16),k,font=F(15,True),fill=DIM,anchor='ma')
    d.text((cx,yCap+40),v,font=F(21,True),fill=ACC,anchor='ma')
canvas.save('before_after.png'); print(canvas.size, yA,yTagA,yB,yTagB,yCap)
