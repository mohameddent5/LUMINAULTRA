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
def tooth_mm(cx,y_inc,w,h):
    o=catmull(U,26); return np.column_stack([cx+o[:,0]*w/2, y_inc-o[:,1]*h])
CWm,CHm=8.8,8.3; LWm,LHm=6.6,7.6; DROP=0.55
DES=[(-(CWm+LWm/2),LWm,LHm,DROP),(-CWm/2,CWm,CHm,0.0),(CWm/2,CWm,CHm,0.0),(CWm+LWm/2,LWm,LHm,DROP)]
BG=(16,18,22); FG=(240,242,246); DIM=(140,148,160); ACC=(90,215,255); GRN=(120,230,160)
W=1400
im=Image.open('image-b79995f2.jpg').convert('RGB')
OL=np.load('ol2.npy',allow_pickle=True)
SC=15.9; XM=648.0; YINC=476.0
x0,x1,y0,y1=385,915,300,540; S=W/(x1-x0); pw,ph=W,int((y1-y0)*S)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
for o in OL: od.line([(PX(a),PY(b)) for a,b in o],fill=(255,255,255,110),width=2,joint='curve')
for cx,w,h,dr in DES:
    o=tooth_mm(PX(XM)+cx*SC*S, PY(YINC)-dr*SC*S, w*SC*S, h*SC*S)
    pts=[tuple(p) for p in o]
    od.line(pts+[pts[0]],fill=(90,215,255,255),width=3,joint='curve')
print('A design bbox',od._image.size)
PA=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
da=ImageDraw.Draw(PA)
mx=PX(XM)
for yy in range(0,ph,14): da.line([(mx,yy),(mx,min(yy+7,ph))],fill=(255,0,170),width=2)
da.rectangle([0,0,340,58],fill=(0,0,0))
da.text((10,6),'white: what you have now',font=F(17,True),fill=(255,255,255))
da.text((10,30),'cyan: the design',font=F(17,True),fill=ACC)
# plate
MM=27.0; PBh=520; ox=W/2; OY=390
Xb=lambda mm: ox+mm*MM; Yb=lambda mm: OY-mm*MM
PB=Image.new('RGB',(W,PBh),BG); db=ImageDraw.Draw(PB)
shp=[tooth_mm(Xb(cx),Yb(dr),w*MM,h*MM) for cx,w,h,dr in DES]
for o in shp: print('plate tooth bbox x %.0f-%.0f y %.0f-%.0f'%(o[:,0].min(),o[:,0].max(),o[:,1].min(),o[:,1].max()))
# gum band
gum=Image.new('RGBA',(W,PBh),(0,0,0,0)); gd=ImageDraw.Draw(gum)
for o in shp:
    for dy in range(46,0,-1):
        gd.polygon([(x,y-dy) for x,y in o],fill=(206,128,138,4+ (46-dy)//8))
for o in shp:
    pts=[tuple(p) for p in o]; gd.polygon(pts,fill=(206,128,138,0))
PB=Image.alpha_composite(PB.convert('RGBA'),gum).convert('RGB'); db=ImageDraw.Draw(PB)
for o in shp:
    pts=[tuple(p) for p in o]; db.polygon(pts,fill=(250,250,252))
for yy in range(40,OY,13): db.line([(ox,yy),(ox,min(yy+6,OY))],fill=(205,85,135),width=1)
for o in shp:
    pts=[tuple(p) for p in o]; db.line(pts+[pts[0]],fill=(28,28,34),width=3,joint='curve')
db.line([(Xb(-(CWm+LWm)/2-0.4),OY),(Xb((CWm+LWm)/2+0.4),OY)],fill=ACC,width=2)
db.text((Xb(-(CWm+LWm)/2-0.4)+3,OY+9),'incisal plane, level',font=F(17),fill=ACC)
yz=Yb(CHm)
db.line([(Xb(-(CWm+LWm)/2-0.4),yz),(Xb((CWm+LWm)/2+0.4),yz)],fill=GRN,width=2)
db.text((Xb((CWm+LWm)/2+0.45),yz-9),'gum zeniths, level',font=F(17),fill=GRN)
for i,(cx,w,h,dr) in enumerate(DES):
    nm=['LATERAL L','CENTRAL L','CENTRAL R','LATERAL R'][i]
    db.text((Xb(cx),OY+34),nm,font=F(17,True),fill=FG,anchor='ma')
    db.text((Xb(cx),OY+58),'%.1f x %.1f mm'%(w,h),font=F(17),fill=ACC,anchor='ma')
HDR=120; CAP=40
canvas=Image.new('RGB',(W,HDR+ph+CAP+PBh+30),BG)
dc=ImageDraw.Draw(canvas)
dc.text((34,22),'THE DESIGN',font=F(40,True),fill=FG)
dc.text((34,74),'Your four front teeth, your own scale, mirrored for symmetry. No textbook average anywhere.',font=F(19),fill=DIM)
canvas.paste(PA,(0,HDR))
dc.text((34,HDR+ph+10),'Where it lands on your face',font=F(17,True),fill=DIM)
canvas.paste(PB,(0,HDR+ph+CAP))
canvas.save('design_plate.png'); print(canvas.size)
