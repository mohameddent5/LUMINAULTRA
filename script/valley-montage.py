import sys, json, glob
from PIL import Image, ImageDraw
# args: out, y0-json {file:y0}, files...
out=sys.argv[1]; meta=json.loads(sys.argv[2]); files=sys.argv[3:]
ims=[]
for f in files:
    im=Image.open(f).convert('RGB'); y0=meta[f]
    rul=Image.new('RGB',(34,im.height),'white'); d=ImageDraw.Draw(rul)
    r0=int(y0)
    for r in range(r0,r0+im.height//6+1):
        py=(r-y0)*6
        if r%5==0:
            d.line([(24,py),(34,py)],fill='black'); d.text((0,py-5),str(r)[-3:] if r%10==0 else '',fill='black')
    c=Image.new('RGB',(34+im.width,im.height+16),'white'); c.paste(rul,(0,16)); c.paste(im,(34,16))
    ImageDraw.Draw(c).text((36,2),f.split('-')[-2]+'-'+f.split('-')[-1].replace('.png',''),fill='black')
    ims.append(c)
W=sum(i.width+6 for i in ims); H=max(i.height for i in ims)
m=Image.new('RGB',(W,H),'white'); x=0
for i in ims: m.paste(i,(x,0)); x+=i.width+6
m.save(out); print(out,m.size)
