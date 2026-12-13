from PIL import Image, ImageDraw, ImageFont
import numpy as np
def F(s,b=False): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
def catmull(pts,n=26):
    p=np.array(pts,float); P=np.vstack([p[-1],p,p[0],p[1]]); out=[]
    for i in range(len(p)):
        p0,p1,p2,p3=P[i],P[i+1],P[i+2],P[i+3]
        t=np.linspace(0,1,n)[:,None]
        out.append(0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t**2+(-p0+3*p1-3*p2+p3)*t**3))
    return np.vstack(out)
U=[(-0.93,0.00),(-1.00,0.12),(-1.00,0.36),(-0.97,0.60),(-0.90,0.80),(-0.79,0.94),
   (-0.40,1.00),(0.00,1.03),(0.40,1.00),(0.79,0.94),(0.90,0.80),(0.97,0.60),
   (1.00,0.36),(1.00,0.12),(0.93,0.00),(0.50,-0.035),(0.00,-0.05),(-0.50,-0.035)]
def tooth(cx,y_inc,w,h):
    o=catmull(U,26); return np.column_stack([cx+o[:,0]*w/2, y_inc-o[:,1]*h])
CWm,CHm=8.8,8.3; LWm,LHm=6.6,7.6; DROP=0.55
DES=[(-(CWm+LWm/2),LWm,LHm,DROP),(-CWm/2,CWm,CHm,0.0),(CWm/2,CWm,CHm,0.0),(CWm+LWm/2,LWm,LHm,DROP)]
FG=(240,242,246); DIM=(150,158,170); ACC=(90,215,255); BG=(16,18,22)
W=1400
im=Image.open('image-b79995f2.jpg').convert('RGB')
SC=15.9; XM=648.0; YINC=476.0
x0,x1,y0,y1=385,915,295,545; S=W/(x1-x0); pw,ph=W,int((y1-y0)*S)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
for cx,w,h,dr in DES:
    o=tooth(PX(XM)+cx*SC*S, PY(YINC)-dr*SC*S, w*SC*S, h*SC*S)
    pts=[tuple(p) for p in o]
    od.polygon(pts,fill=(140,230,255,58))
    od.line(pts+[pts[0]],fill=(90,215,255,255),width=4,joint='curve')
PA=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d=ImageDraw.Draw(PA)
mx=PX(XM)
for yy in range(0,ph,14): d.line([(mx,yy),(mx,min(yy+7,ph))],fill=(255,0,170),width=2)
HDR=150
canvas=Image.new('RGB',(W,HDR+ph+96),BG)
dc=ImageDraw.Draw(canvas)
dc.text((34,26),'THE DESIGN',font=F(42,True),fill=FG)
dc.text((34,84),'The cyan teeth are the proposal, laid on your own smile. Your scale, your proportions, mirrored for symmetry.',font=F(19),fill=DIM)
canvas.paste(PA,(0,HDR))
y=HDR+ph+16
items=[('CENTRAL','8.8 x 8.3 mm'),('LATERAL','6.6 x 7.6 mm'),('INCISAL PLANE','levelled'),('GUM ZENITHS','levelled')]
xw=W/4
for i,(a,b) in enumerate(items):
    cx=int(xw*i+xw/2)
    dc.text((cx,y),a,font=F(16,True),fill=DIM,anchor='ma')
    dc.text((cx,y+26),b,font=F(22,True),fill=ACC,anchor='ma')
canvas.save('design_plate.png'); print(canvas.size)
