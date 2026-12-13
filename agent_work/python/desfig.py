from PIL import Image, ImageDraw, ImageFont
import numpy as np
W=1400
def F(s,b=False): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
BG=(16,18,22); FG=(238,240,244); DIM=(142,150,162); ACC=(90,215,255)

def catmull(pts,n=26):
    p=np.array(pts,float); out=[]
    P=np.vstack([p[0],p,p[-1]])
    for i in range(len(p)-1):
        p0,p1,p2,p3=P[i],P[i+1],P[i+2],P[i+3]
        t=np.linspace(0,1,n)[:,None]
        out.append(0.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t**2+(-p0+3*p1-3*p2+p3)*t**3))
    return np.vstack(out)

def tooth(cx,y_inc,w,h,taper=0.085,gin=0.055):
    L,R=cx-w/2,cx+w/2; T=y_inc-h
    pts=[(L, y_inc),
         (L+w*0.02, y_inc-h*0.32),
         (L+w*taper, T+h*0.12),
         (L+w*taper, T),
         (cx-w*0.22, T-h*gin),
         (cx+w*0.22, T-h*gin),
         (R-w*taper, T),
         (R-w*taper, T+h*0.12),
         (R-w*0.02, y_inc-h*0.32),
         (R, y_inc-h*0.03)]
    return catmull(pts)

# design in mm, 1 mm = 30 px
MM=30.0
CW,CH=8.8,8.3; LW,LH=6.6,7.6
pw2,ph2=W,700
img=Image.new('RGB',(pw2,ph2),BG); d=ImageDraw.Draw(img)
ox=W/2; oy=560
X=lambda mm: ox+mm*MM
Y=lambda mm: oy-mm*MM
# midline
for yy in range(60,ph2-40,13): d.line([(ox,yy),(ox,min(yy+6,ph2))],fill=(205,85,135),width=1)
d.text((ox+8,64),'midline',font=F(16,True),fill=(255,80,200))
specs=[(-CW/2-LW/2,LH,0.6,'LATERAL L'),(-CW/2,CH,0.0,'CENTRAL L'),(CW/2,CH,0.0,'CENTRAL R'),(CW/2+LW/2,LH,0.6,'LATERAL R')]
for i,(cxm,h,drop,nm) in enumerate(specs):
    w=LW if i in (0,3) else CW
    yinc=oy-drop*MM
    o=tooth(X(cxm),yinc,w*MM,h*MM)
    pts=[tuple(p) for p in o]
    d.polygon(pts,fill=(255,255,255))
    d.line(pts+[pts[0]],fill=(26,26,30),width=3,joint='curve')
    lab='%s\n%.1f x %.1f mm'%(nm,w,h)
    d.multiline_text((X(cxm),Y(3.2)),lab,font=F(19,True),fill=(20,20,24),anchor='mm',align='center',spacing=4)
# incisal plane
d.line([(X(-CW/2-LW-0.3),oy),(X(CW/2+LW+0.3),oy)],fill=ACC,width=2)
d.text((X(-CW/2-LW-0.3)+4,oy+10),'incisal plane, level by design',font=F(17,False),fill=ACC)
# zenith line
yz=oy-CH*MM
d.line([(X(-CW/2-0.2),yz),(X(CW/2+0.2),yz)],fill=(120,230,160),width=2)
d.text((X(CW/2+0.25),yz-8),'gum zeniths, level',font=F(17,False),fill=(120,230,160))
d.text((34,28),'THE DESIGN',font=F(34,True),fill=FG)
d.text((34,74),'Four front teeth at your own scale, mirrored. Centrals 8.8 x 8.3 mm, laterals kept at your 0.75 ratio.',font=F(18),fill=DIM)
d.text((34,102),'Incisal plane levelled and gum zeniths levelled. Nothing here is a textbook average.',font=F(18),fill=DIM)
img.save('design_fig.png'); print(img.size)
