from PIL import Image, ImageDraw, ImageFont
import numpy as np

im=Image.open('image-b79995f2.jpg').convert('RGB')
XM=648.0
WC=139.5; WL=104.3
B=[XM-WC/2-WL, XM-WC/2, XM, XM+WC/2, XM+WC/2+WL]
print('boundaries',[round(b,1) for b in B])
# design heights (px, photo scale)
HC=133.0; HL=121.0
Y_INC_C=476.0; Y_INC_L=466.0
Y_ZEN_C=Y_INC_C-HC; Y_ZEN_L=Y_INC_L-HL
Y_PAP_MID=389.0; Y_PAP_OUT=392.0
print('zenith CI %.0f  LI %.0f'%(Y_ZEN_C,Y_ZEN_L))

def bez(p0,p1,p2,p3,n=80):
    t=np.linspace(0,1,n)[:,None]
    p0,p1,p2,p3=[np.array(p,float) for p in (p0,p1,p2,p3)]
    return (1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t**2*p2+t**3*p3

def tooth(L,R,y_inc,y_zen,y_papL,y_papR):
    h=y_inc-y_zen
    left=bez((L,y_inc),(L-1.5,y_inc-h*0.42),(L+1.5,y_papL-h*0.28),(L,y_papL))
    top =bez((L,y_papL),(L+(R-L)*0.30,y_zen),(L+(R-L)*0.70,y_zen),(R,y_papR))
    right=bez((R,y_papR),(R-1.5,y_papR+h*0.28),(R+1.5,y_inc-h*0.42),(R,y_inc))
    bot =bez((R,y_inc),(L+(R-L)*0.70,y_inc+2),(L+(R-L)*0.30,y_inc+2),(L,y_inc))
    return np.vstack([left,top,right,bot])

SHAPES=[
    tooth(B[0],B[1],Y_INC_L,Y_ZEN_L,Y_PAP_OUT,Y_PAP_OUT-1),
    tooth(B[1],B[2],Y_INC_C,Y_ZEN_C,Y_PAP_OUT-1,Y_PAP_MID),
    tooth(B[2],B[3],Y_INC_C,Y_ZEN_C,Y_PAP_MID,Y_PAP_OUT-1),
    tooth(B[3],B[4],Y_INC_L,Y_ZEN_L,Y_PAP_OUT-1,Y_PAP_OUT),
]
NAMES=['LATERAL L','CENTRAL L','CENTRAL R','LATERAL R']
WS=[WL,WC,WC,WL]; HS=[HL,HC,HC,HL]

# ---------- PANEL A : on the photo ----------
x0,x1,y0,y1=400,905,300,530; S=2.5
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
for s in SHAPES:
    pts=[(PX(a),PY(b)) for a,b in s]
    od.polygon(pts,fill=(255,255,255,34))
    od.line(pts+[pts[0]],fill=(255,255,255,250),width=3,joint='curve')
A=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d=ImageDraw.Draw(A)
def F(s,b=True):
    p='/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else '')
    return ImageFont.truetype(p,s)
for i in range(4):
    cx=(B[i]+B[i+1])/2; cy=(Y_INC_C+Y_ZEN_C)/2+4
    lab='%s\n%.1f mm wide\n%.1f mm tall'%(NAMES[i],WS[i]/15.9,HS[i]/15.9)
    tw=max(d.textlength(t,font=F(16)) for t in lab.split('\n'))
    d.rectangle([PX(cx)-tw/2-8,PY(cy)-30,PX(cx)+tw/2+8,PY(cy)+30],fill=(15,15,15))
    d.multiline_text((PX(cx),PY(cy)),lab,font=F(16),fill=(255,255,255),anchor='mm',align='center',spacing=2)
# midline
mx=PX(XM)
for yy in range(0,ph,14): d.line([(mx,yy),(mx,min(yy+7,ph))],fill=(255,0,170),width=2)
d.text((mx+6,6),'midline',font=F(15),fill=(255,0,170))
# incisal plane
d.line([(PX(B[0]),PY(Y_INC_L)),(PX(B[4]),PY(Y_INC_L))],fill=(0,230,255),width=2)
d.text((PX(B[0])+4,PY(Y_INC_L)+4),'design incisal plane',font=F(14),fill=(0,230,255))
A.save('panelA.png'); print('A',A.size)

# ---------- PANEL B : clean design schematic ----------
pw2,ph2=1180,620
Bp=Image.new('RGB',(pw2,ph2),(245,244,241)); dd=ImageDraw.Draw(Bp)
sc=3.1; ox,oy=pw2/2-0, 520
def PX2(x): return ox+(x-XM)*sc
def PY2(y): return oy-(y-Y_INC_C)*sc
dd.line([(ox,40),(ox,560)],fill=(210,90,140),width=1)
for yy in range(40,560,12): dd.line([(ox,yy),(ox,yy+6)],fill=(210,90,140),width=1)
for i,s in enumerate(SHAPES):
    pts=[(PX2(a),PY2(b)) for a,b in s]
    dd.polygon(pts,fill=(255,255,255),outline=(40,40,40))
    dd.line(pts+[pts[0]],fill=(30,30,30),width=3,joint='curve')
    cx=(B[i]+B[i+1])/2
    lab='%s\n%.1f x %.1f mm'%(NAMES[i].replace(' L',' left').replace(' R',' right'),WS[i]/15.9,HS[i]/15.9)
    dd.multiline_text((PX2(cx),PY2((Y_INC_C+Y_ZEN_C)/2)+14),lab,font=F(19),fill=(25,25,25),anchor='mm',align='center',spacing=4)
dd.line([(PX2(B[0]),PY2(Y_INC_L)),(PX2(B[4]),PY2(Y_INC_L))],fill=(0,150,190),width=2)
dd.text((PX2(B[0])+6,PY2(Y_INC_L)+10),'incisal plane: level by design',font=F(16,False),fill=(0,130,170))
dd.text((24,20),'LUMINAULTRA  /  DSD design from your smile photo',font=F(22),fill=(20,20,20))
dd.text((24,52),'Scale 15.9 px per mm, set by your own central incisor. Proportions are yours, mirrored for symmetry.',font=F(15,False),fill=(90,90,90))
Bp.save('panelB.png'); print('B',Bp.size)
