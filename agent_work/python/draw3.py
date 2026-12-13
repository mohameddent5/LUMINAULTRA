from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
X0,X1=380,930
G=np.load('gl.npy').copy(); inc=np.load('inc2.npy').copy()
xs=np.arange(X0,X1)
B=[417,522,649,788,874]; NAMES=['LI','CI','CI','LI']; W=[B[i+1]-B[i] for i in range(4)]

def robust_fit(xx,yy,order=2,iters=3):
    xx=np.asarray(xx,float); yy=np.asarray(yy,float); m0=xx.mean()
    keep=np.ones(len(xx),bool)
    for _ in range(iters):
        if keep.sum()<order+2: break
        c=np.polyfit(xx[keep]-m0,yy[keep],order)
        r=yy-np.polyval(c,xx-m0)
        s=np.std(r[keep])+1e-6
        keep=np.abs(r)<1.6*s
    c=np.polyfit(xx[keep]-m0,yy[keep],order) if keep.sum()>=order+2 else np.polyfit(xx-m0,yy,order)
    return lambda t: np.polyval(c,np.asarray(t,float)-m0)

Gf={}; If={}
for i in range(4):
    L,R=B[i],B[i+1]
    sel=(xs>=L)&(xs<=R)
    Gf[i]=robust_fit(xs[sel],G[sel])
    If[i]=robust_fit(xs[sel],inc[sel])

x0,x1,y0,y1=395,900,325,505; S=2.6
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
for i in range(4):
    L,R=B[i],B[i+1]
    xx=np.linspace(L,R,90)
    top=[(PX(a),PY(b)) for a,b in zip(xx,Gf[i](xx))]
    bot=[(PX(a),PY(b)) for a,b in zip(xx,If[i](xx))][::-1]
    od.polygon(top+bot,fill=(255,255,255,32))
    od.line(top+bot+[top[0]],fill=(255,255,255,242),width=3)
out=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d=ImageDraw.Draw(out)
FB=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
for i in range(4):
    cx=(PX(B[i])+PX(B[i+1]))/2
    cy=PY((Gf[i]((B[i]+B[i+1])/2)+If[i]((B[i]+B[i+1])/2))/2)
    lab='%s\n%d px'%(NAMES[i],W[i]); tw=max(d.textlength(t,font=FB(19)) for t in lab.split('\n'))
    d.rectangle([cx-tw/2-7,cy-25,cx+tw/2+7,cy+25],fill=(0,0,0))
    d.multiline_text((cx,cy),lab,font=FB(19),fill=(255,255,255),anchor='mm',align='center',spacing=3)
mx=PX(649)
for yy in range(0,ph,16): d.line([(mx,yy),(mx,min(yy+8,ph))],fill=(255,0,200),width=2)
out.save('outline_photo2.png'); print(out.size)
