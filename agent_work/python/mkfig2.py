from PIL import Image, ImageDraw, ImageFont
im=Image.open('image-b79995f2.jpg').convert('RGB')
b=[417,522,649,788,874]
names=['LI','CI','CI','LI']
W=[b[i+1]-b[i] for i in range(4)]
x0,x1,y0,y1=380,910,320,505
S=2.7
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
HEAD=100; STRIP=116; FOOT=42
canvas=Image.new('RGB',(pw,HEAD+ph+STRIP+FOOT),(255,255,255))
canvas.paste(photo,(0,HEAD)); d=ImageDraw.Draw(canvas)
F=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',s)
FB=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
d.text((24,16),"Your photo, measured against your scan",font=FB(32),fill=(25,25,25))
d.text((24,60),"four front teeth. one scale, 15.7 px per mm, fits all four to within 2.5%. worst disagreement 2.4%.",font=F(20),fill=(95,95,95))
def X(px): return (px-x0)*S
mx=X(649)
for yy in range(HEAD,HEAD+ph,14):
    d.line([(mx,yy),(mx,min(yy+7,HEAD+ph))],fill=(200,0,180),width=2)
d.text((mx+8,HEAD+8),"midline",font=FB(20),fill=(200,0,180))
for bx in b:
    X_=X(bx); d.line([(X_,HEAD+ph*0.52),(X_,HEAD+ph)],fill=(0,165,0),width=2)
ys=HEAD+ph+38
for i in range(4):
    a,c=X(b[i]),X(b[i+1])
    d.line([(a,ys),(c,ys)],fill=(20,20,20),width=3)
    for xx in (a,c): d.line([(xx,ys-10),(xx,ys+10)],fill=(20,20,20),width=3)
    lab='%s  %d px'%(names[i],W[i]); tw=d.textlength(lab,font=FB(23))
    d.text(((a+c)/2-tw/2,ys-37),lab,font=FB(23),fill=(20,20,20))
d.text((24,HEAD+ph+STRIP+6),"green = the seam between two teeth.  magenta = the midline.  the canine is left out - the lip cuts across its outer edge, so it cannot be measured here.",font=F(17),fill=(115,115,115))
canvas.save('photo_fig2.png'); print(canvas.size)
