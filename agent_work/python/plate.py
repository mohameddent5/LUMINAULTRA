from PIL import Image, ImageDraw, ImageFont
import numpy as np
def F(s,b=False): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
def catmull(pts,n=26,closed=True):
    p=np.array(pts,float)
    P=np.vstack([p[-1],p,p[0],p[1]]) if closed else np.vstack([p[0],p,p[-1]])
    out=[]
    for i in range(len(p) if closed else len(p)-1):
        p0,p1,p2,p3=P[i],P[i+1],P[i+2],P[i+3]
        t=np.linspace(0,1,n)[:,None]
        out.append(0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t**2+(-p0+3*p1-3*p2+p3)*t**3))
    return np.vstack(out)
U=[(-0.93,0.00),(-1.00,0.12),(-1.00,0.36),(-0.97,0.60),(-0.90,0.80),(-0.79,0.94),
   (-0.40,1.00),(0.00,1.03),(0.40,1.00),(0.79,0.94),(0.90,0.80),(0.97,0.60),
   (1.00,0.36),(1.00,0.12),(0.93,0.00),(0.50,-0.035),(0.00,-0.05),(-0.50,-0.035)]
def outline(cx,y_inc,w,h):
    o=catmull(U,26); return np.column_stack([cx+o[:,0]*w/2, y_inc-o[:,1]*h])
BG=(16,18,22); FG=(240,242,246); DIM=(140,148,160); ACC=(90,215,255); GUM=(206,128,138)
W=1400
im=Image.open('image-b79995f2.jpg').convert('RGB')
OL=np.load('ol2.npy',allow_pickle=True)
SC=15.9; CW,CH=8.8*SC,8.3*SC; LW,LH=6.6*SC,7.6*SC
XM=648.0; YINC=476.0; DROP=0.55*SC
tg=[(XM-CW/2-LW/2,LW,LH,YINC-DROP),(XM-CW/2,CW,CH,YINC),(XM+CW/2,CW,CH,YINC),(XM+CW/2+LW/2,LW,LH,YINC-DROP)]
# --- panel A: photo with current (grey) and design (cyan)
x0,x1,y0,y1=385,915,300,540; S=W/(x1-x0); pw,ph=W,int((y1-y0)*S)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
for o in OL:
    od.line([(PX(a),PY(b)) for a,b in o],fill=(255,255,255,120),width=2,joint='curve')
for cx,w,h,yi in tg:
    o=outline(PX(cx),PY(yi),w*S,h*S)
    pts=[tuple(p) for p in o]
    od.line(pts+[pts[0]],fill=(90,215,255,255),width=3,joint='curve')
PA=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
da=ImageDraw.Draw(PA)
mx=PX(XM)
for yy in range(0,ph,14): da.line([(mx,yy),(mx,min(yy+7,ph))],fill=(255,0,170),width=2)
da.text((PX(tg[0][0])+6,8),'white: what you have now',font=F(17,True),fill=(255,255,255))
da.text((PX(tg[0][0])+6,32),'cyan: the design',font=F(17,True),fill=ACC)
# --- panel B: design plate
PBh=560
PB=Image.new('RGB',(W,PBh),BG); db=ImageDraw.Draw(PB)
MM=27.0; ox=W/2; OY=400
Xb=lambda mm: ox+mm*MM; Yb=lambda mm: OY-mm*MM
# gum band
gum=Image.new('RGBA',(W,PBh),(0,0,0,0)); gd=ImageDraw.Draw(gum)
for cx,w,h,yi in tg:
    o=outline(Xb(cx),Yb(yi/SC),w/SC*MM,h/SC*MM)
    top=o[:,1].min()
    gd.rectangle([Xb(cx)-w/SC*MM/2-2,top-70,Xb(cx)+w/SC*MM/2+2,top+4],fill=(206,128,138,60))
for cx,w,h,yi in tg:
    o=outline(Xb(cx),Yb(yi/SC),w/SC*MM,h/SC*MM); pts=[tuple(p) for p in o]
    db.polygon(pts,fill=(250,250,252)); db.line(pts+[pts[0]],fill=(28,28,34),width=3,joint='curve')
PB=Image.alpha_composite(PB.convert('RGBA'),gum).convert('RGB')
db=ImageDraw.Draw(PB)
for cx,w,h,yi in tg:
    o=outline(Xb(cx),Yb(yi/SC),w/SC*MM,h/SC*MM); pts=[tuple(p) for p in o]
    db.polygon(pts,fill=(250,250,252)); db.line(pts+[pts[0]],fill=(28,28,34),width=3,joint='curve')
for yy in range(60,OY,13): db.line([(ox,yy),(ox,min(yy+6,OY))],fill=(205,85,135),width=1)
db.line([(Xb(-CW/SC-LW/SC-0.4),OY),(Xb(CW/SC+LW/SC+0.4),OY)],fill=ACC,width=2)
db.text((Xb(-CW/SC-LW/SC-0.4)+3,OY+9),'incisal plane, level',font=F(17),fill=ACC)
yz=Yb(CH/SC)
db.line([(Xb(-CW/SC-0.25),yz),(Xb(CW/SC+0.25),yz)],fill=(120,230,160),width=2)
db.text((Xb(CW/SC+0.3),yz-9),'gum zeniths, level',font=F(17),fill=(120,230,160))
for i,(cx,w,h,yi) in enumerate(tg):
    nm=['LATERAL L','CENTRAL L','CENTRAL R','LATERAL R'][i]
    db.text((Xb(cx/SC),OY+34),nm,font=F(17,True),fill=FG,anchor='ma')
    db.text((Xb(cx/SC),OY+58),'%.1f x %.1f mm'%(w/SC,h/SC),font=F(17),fill=ACC,anchor='ma')
# assemble
HDR=120; CAP=44
canvas=Image.new('RGB',(W,HDR+ph+CAP+PBh+60),BG)
dc=ImageDraw.Draw(canvas)
dc.text((34,24),'THE DESIGN',font=F(40,True),fill=FG)
dc.text((34,76),'Your four front teeth, your own scale, mirrored for symmetry. No textbook average anywhere.',font=F(19),fill=DIM)
canvas.paste(PA,(0,HDR))
dc.text((34,HDR+ph+12),'Where it lands on your face',font=F(17,True),fill=DIM)
canvas.paste(PB,(0,HDR+ph+CAP))
canvas.save('design_plate.png'); print(canvas.size)
