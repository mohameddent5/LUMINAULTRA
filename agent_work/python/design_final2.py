from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
XM=648.0; WC=139.5; WL=104.3
B=[XM-WC-WL, XM-WC, XM, XM+WC, XM+WC+WL]
print('B',[round(b,1) for b in B])
HC=133.0; HL=121.0
Y_INC_C=476.0; Y_INC_L=466.0
Y_ZEN_C=Y_INC_C-HC; Y_ZEN_L=Y_INC_L-HL
PAP=10.0
def bez(p0,p1,p2,p3,n=90):
    t=np.linspace(0,1,n)[:,None]
    p0,p1,p2,p3=[np.array(p,float) for p in (p0,p1,p2,p3)]
    return (1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t**2*p2+t**3*p3
def tooth(L,R,y_inc,y_zen,ypL,ypR):
    h=y_inc-y_zen; i=5.0   # cervical taper
    left =bez((L,y_inc),(L-1,y_inc-h*0.35),(L+i,y_pL:=ypL-(ypL-y_zen)*0.0),(L+i,ypL))
    top  =bez((L+i,ypL),(L+(R-L)*0.28,y_zen),(L+(R-L)*0.72,y_zen),(R-i,ypR))
    right=bez((R-i,ypR),(R-i,y_inc-h*0.35),(R+1,y_inc-h*0.35),(R,y_inc))
    bot  =bez((R,y_inc),(L+(R-L)*0.72,y_inc+2.5),(L+(R-L)*0.28,y_inc+2.5),(L,y_inc))
    return np.vstack([left,top,right,bot])
SHAPES=[
 tooth(B[0],B[1],Y_INC_L,Y_ZEN_L,Y_ZEN_L+PAP+2,Y_ZEN_L+PAP),
 tooth(B[1],B[2],Y_INC_C,Y_ZEN_C,Y_ZEN_L+PAP,Y_ZEN_C+PAP),
 tooth(B[2],B[3],Y_INC_C,Y_ZEN_C,Y_ZEN_C+PAP,Y_ZEN_L+PAP),
 tooth(B[3],B[4],Y_INC_L,Y_ZEN_L,Y_ZEN_L+PAP,Y_ZEN_L+PAP+2),
]
NAMES=['LATERAL L','CENTRAL L','CENTRAL R','LATERAL R']
WS=[WL,WC,WC,WL]; HS=[HL,HC,HC,HL]
x0,x1,y0,y1=385,915,295,535; S=2.45
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
for s in SHAPES:
    pts=[(PX(a),PY(b)) for a,b in s]
    od.polygon(pts,fill=(120,220,255,26))
    od.line(pts+[pts[0]],fill=(255,255,255,252),width=3,joint='curve')
A=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d=ImageDraw.Draw(A)
def F(s,b=True):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
for i in range(4):
    cx=(B[i]+B[i+1])/2; cy=Y_INC_C-52
    lab='%s\n%.1f x %.1f mm'%(NAMES[i],WS[i]/15.9,HS[i]/15.9)
    tw=max(d.textlength(t,font=F(17)) for t in lab.split('\n'))
    d.rectangle([PX(cx)-tw/2-8,PY(cy)-27,PX(cx)+tw/2+8,PY(cy)+27],fill=(12,12,12))
    d.multiline_text((PX(cx),PY(cy)),lab,font=F(17),fill=(255,255,255),anchor='mm',align='center',spacing=3)
mx=PX(XM)
for yy in range(0,ph,13): d.line([(mx,yy),(mx,min(yy+6,ph))],fill=(255,0,170),width=2)
d.text((mx+7,4),'midline',font=F(15),fill=(255,60,190))
d.line([(PX(B[0])-4,PY(Y_INC_L)),(PX(B[4])+4,PY(Y_INC_L))],fill=(0,235,255),width=2)
d.text((PX(B[0])-2,PY(Y_INC_L)+5),'design incisal plane',font=F(14),fill=(0,235,255))
A.save('panelA.png'); print('A',A.size)
# panel B
pw2,ph2=1200,640
Bp=Image.new('RGB',(pw2,ph2),(246,245,242)); dd=ImageDraw.Draw(Bp)
sc=3.0; ox=pw2/2; oy=520
PX2=lambda x: ox+(x-XM)*sc
PY2=lambda y: oy-(y-Y_INC_C)*sc
dd.line([(ox,44),(ox,566)],fill=(205,85,135),width=1)
for yy in range(44,566,12): dd.line([(ox,yy),(ox,yy+6)],fill=(205,85,135),width=1)
for i,s in enumerate(SHAPES):
    pts=[(PX2(a),PY2(b)) for a,b in s]
    dd.polygon(pts,fill=(255,255,255),outline=(35,35,35))
    dd.line(pts+[pts[0]],fill=(28,28,28),width=3,joint='curve')
    cx=(B[i]+B[i+1])/2
    lab='%s\n%.1f x %.1f mm'%(NAMES[i].replace(' L',' LEFT').replace(' R',' RIGHT'),WS[i]/15.9,HS[i]/15.9)
    dd.multiline_text((PX2(cx),PY2(Y_INC_C-50)),lab,font=F(18),fill=(20,20,20),anchor='mm',align='center',spacing=4)
dd.line([(PX2(B[0]),PY2(Y_INC_L)),(PX2(B[4]),PY2(Y_INC_L))],fill=(0,150,190),width=2)
dd.text((PX2(B[0])+6,PY2(Y_INC_L)+10),'incisal plane, level by design',font=F(16,False),fill=(0,125,165))
dd.text((26,22),'LUMINAULTRA   DSD design built from your smile photo',font=F(23),fill=(18,18,18))
dd.text((26,56),'Scale 15.9 px = 1 mm, fixed by your own central incisor. Your proportions, mirrored for symmetry.',font=F(15,False),fill=(95,95,95))
Bp.save('panelB.png'); print('B',Bp.size)
