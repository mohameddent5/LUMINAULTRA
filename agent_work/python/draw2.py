from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
X0,X1=380,930
G=np.load('gl.npy'); inc=np.load('inc2.npy')
xs=np.arange(X0,X1)
B=[417,522,649,788,874]; NAMES=['LI','CI','CI','LI']; W=[B[i+1]-B[i] for i in range(4)]
x0,x1,y0,y1=395,900,330,505; S=2.6
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
for i in range(4):
    L,R=B[i],B[i+1]
    sel=(xs>=L)&(xs<=R)
    top=[(PX(x),PY(G[x-X0])) for x in xs[sel]]
    bot=[(PX(x),PY(inc[x-X0])) for x in xs[sel]][::-1]
    od.polygon(top+bot,fill=(255,255,255,30))
    od.line(top+bot+[top[0]],fill=(255,255,255,240),width=3)
out=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d=ImageDraw.Draw(out)
FB=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
for i in range(4):
    cx=(PX(B[i])+PX(B[i+1]))/2
    cy=PY((G[B[i]-X0]+inc[B[i]-X0])/2)
    lab='%s\n%d px'%(NAMES[i],W[i]); tw=max(d.textlength(t,font=FB(19)) for t in lab.split('\n'))
    d.rectangle([cx-tw/2-7,cy-25,cx+tw/2+7,cy+25],fill=(0,0,0))
    d.multiline_text((cx,cy),lab,font=FB(19),fill=(255,255,255),anchor='mm',align='center',spacing=3)
mx=PX(649)
for yy in range(0,ph,16): d.line([(mx,yy),(mx,min(yy+8,ph))],fill=(255,0,200),width=2)
out.save('outline_photo.png'); print(out.size)
