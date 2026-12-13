from PIL import Image, ImageDraw, ImageFont
import numpy as np
W,H=1400,860
def F(s,b=False): return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
BG=(16,18,22); FG=(238,240,244); DIM=(142,150,162); ACC=(90,215,255); GRN=(120,230,160)
MM=33.0
img=Image.new('RGB',(W,H),BG); d=ImageDraw.Draw(img)
ox=W/2; OY=560
X=lambda mm: ox+mm*MM
Y=lambda mm: OY-mm*MM
CW,CH=8.8,8.3; LW,LH=6.6,7.6
def outline(cx_mm,w_mm,h_mm,drop_mm,N=70):
    w=w_mm*MM; h=h_mm*MM
    cx=X(cx_mm); yinc=OY-drop_mm*MM; T=yinc-h
    taper=0.055*w; bulge=0.012*w; pap=0.055*h
    s=np.linspace(0,1,N)
    xr=cx+w/2-taper*s+bulge*np.sin(np.pi*s); yr=yinc-h*s
    t=np.linspace(0,1,N)
    xg=(cx+w/2-taper)+t*((cx-w/2+taper)-(cx+w/2-taper)); yg=T+pap*(1-np.sin(np.pi*t))
    xl=cx-w/2+taper*s-bulge*np.sin(np.pi*s); yl=T+h*s
    tt=np.linspace(0,1,N)
    xi=(cx-w/2+taper)+tt*(w-2*taper); yi=yinc+0.028*h*np.sin(np.pi*tt)
    return np.column_stack([np.r_[xr,xg,xl,xi],np.r_[yr,yg,yl,yi]])
specs=[(-CW/2-LW/2,LW,LH,0.55),(-CW/2,CW,CH,0.0),(CW/2,CW,CH,0.0),(CW/2+LW/2,LW,LH,0.55)]
for i,(cx,w,h,drop) in enumerate(specs):
    o=outline(cx,w,h,drop); pts=[tuple(p) for p in o]
    d.polygon(pts,fill=(250,250,252)); d.line(pts+[pts[0]],fill=(30,30,36),width=3,joint='curve')
# guides
for yy in range(120,OY,13): d.line([(ox,yy),(ox,min(yy+6,OY))],fill=(205,85,135),width=1)
d.text((ox+9,126),'midline',font=F(16,True),fill=(255,80,200))
d.line([(X(-CW/2-LW-0.5),OY),(X(CW/2+LW+0.5),OY)],fill=ACC,width=2)
d.text((X(-CW/2-LW-0.5)+3,OY+9),'incisal plane, level by design',font=F(17),fill=ACC)
yz=OY-CH*MM
d.line([(X(-CW/2-0.3),yz),(X(CW/2+0.3),yz)],fill=GRN,width=2)
d.text((X(CW/2+0.35),yz-22),'gum zeniths, level',font=F(17),fill=GRN)
d.text((34,26),'THE DESIGN',font=F(34,True),fill=FG)
d.text((34,74),'Your four front teeth at your own scale, mirrored for symmetry. Nothing here is a textbook average.',font=F(18),fill=DIM)
# table
ty=628
cols=[300,560,760,1000]
for i,hd in enumerate(['TOOTH','WIDTH','HEIGHT','CHANGE FROM YOURS']):
    d.text((cols[i],ty),hd,font=F(16,True),fill=DIM)
ty+=32
rows=[('Upper left lateral','6.6 mm','7.6 mm','+0.2 wide, was 5.4 tall with lip covering it'),
      ('Upper left central','8.8 mm','8.3 mm','+0.3 wide, edge comes up 0.75 mm'),
      ('Upper right central','8.8 mm','8.3 mm','-0.3 wide, margin comes down 1.25 mm'),
      ('Upper right lateral','6.6 mm','7.6 mm','was not readable in your photo')]
for i,r in enumerate(rows):
    if i%2==0: d.rectangle([cols[0]-12,ty-7,W-34,ty+31],fill=(24,27,33))
    for j,t in enumerate(r):
        d.text((cols[j],ty),t,font=F(17,True if j==0 else False),fill=FG if j<3 else DIM)
    ty+=40
img.save('design_fig.png'); print(img.size)
