from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
b=[308,417,522,649,788,874]
names=['C','LI','CI','CI','LI']
W=[b[i+1]-b[i] for i in range(5)]
x0,x1,y0,y1=290,950,325,505
S=2.2
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)

HEAD=96; STRIP=112; FOOT=44
canvas=Image.new('RGB',(pw,HEAD+ph+STRIP+FOOT),(255,255,255))
canvas.paste(photo,(0,HEAD))
d=ImageDraw.Draw(canvas)
F=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',s)
FB=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
d.text((22,16),"Your photo, measured against your scan",font=FB(30),fill=(25,25,25))
d.text((22,58),"one scale - 15.7 px per mm - fits all five widths to within 2.5%.  worst disagreement 2.4%",font=F(19),fill=(90,90,90))

def X(px): return (px-x0)*S
# midline
mx=X(649)
for yy in range(HEAD,HEAD+ph,14):
    d.line([(mx,yy),(mx,min(yy+7,HEAD+ph))],fill=(200,0,180),width=2)
d.text((mx+6,HEAD+6),"midline",font=FB(19),fill=(200,0,180))

# boundaries as short ticks in the incisal third
for i,bx in enumerate(b):
    X_=X(bx)
    d.line([(X_,HEAD+ph*0.55),(X_,HEAD+ph)],fill=(0,170,0),width=2)

# measurement strip
ys=HEAD+ph+34
for i in range(5):
    a,c=X(b[i]),X(b[i+1])
    d.line([(a,ys),(c,ys)],fill=(20,20,20),width=3)
    for xx in (a,c):
        d.line([(xx,ys-9),(xx,ys+9)],fill=(20,20,20),width=3)
    lab='%s  %d px'%(names[i],W[i])
    tw=d.textlength(lab,font=FB(21))
    d.text(((a+c)/2-tw/2,ys-34),lab,font=FB(21),fill=(20,20,20))
d.line([(X(x0),ys-46),(pw,ys-46)],fill=(230,230,230),width=1)

d.text((22,HEAD+ph+STRIP+8),"green = the seam between two teeth.  magenta = the midline.  bar = that tooth's width where it meets its neighbours.",font=F(17),fill=(110,110,110))
canvas.save('photo_fig.png')
print(canvas.size)
