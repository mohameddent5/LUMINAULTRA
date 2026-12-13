from PIL import Image, ImageDraw, ImageFont
def F(s,b=False): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
BG=(14,16,20); FG=(240,242,246); DIM=(150,158,170); ACC=(90,215,255)
x0,x1,y0,y1=395,905,300,545
W=1400; S=W/(x1-x0); ph=int((y1-y0)*S)
a=Image.open('image-b79995f2.jpg').convert('RGB').crop((x0,y0,x1,y1)).resize((W,ph),Image.LANCZOS)
b=Image.open('warped2.png').convert('RGB').crop((x0,y0,x1,y1)).resize((W,ph),Image.LANCZOS)
HDR=132; TAG=46; CAP=104
canvas=Image.new('RGB',(W,HDR+ph+TAG+ph+CAP),BG)
d=ImageDraw.Draw(canvas)
d.text((34,26),'YOUR SMILE, CORRECTED',font=F(40,True),fill=FG)
d.text((34,80),'Both panels are your own teeth. The lower one is the same photo with the four front teeth evened out to the design.',font=F(18),fill=DIM)
canvas.paste(a,(0,HDR))
d.rectangle([0,HDR,W,HDR+TAG],fill=(30,34,42))
d.text((34,HDR+13),'NOW',font=F(20,True),fill=DIM)
canvas.paste(b,(0,HDR+TAG))
d.rectangle([0,HDR+TAG+ph,W,HDR+TAG+ph+TAG],fill=(24,52,64))
d.text((34,HDR+TAG+ph+13),'DESIGN',font=F(20,True),fill=ACC)
y=HDR+TAG+ph+TAG+ph+18
items=[('CENTRAL','8.8 x 8.3 mm'),('LATERAL','6.6 x 7.6 mm'),('INCISAL PLANE','levelled'),('GUM LINE','levelled')]
xw=W/4
for i,(k,v) in enumerate(items):
    cx=int(xw*i+xw/2)
    d.text((cx,y),k,font=F(15,True),fill=DIM,anchor='ma')
    d.text((cx,y+24),v,font=F(21,True),fill=ACC,anchor='ma')
canvas.save('before_after.png'); print(canvas.size)
