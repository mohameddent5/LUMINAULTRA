from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
X0=380
G=np.load('gl.npy'); inc=np.load('inc2.npy')
def gx(x): return G[int(round(x))-X0]
def ix(x): return inc[int(round(x))-X0]

B=[417,522,649,788,874]; NAMES=['LI','CI','CI','LI']; W=[B[i+1]-B[i] for i in range(4)]

def bez(p0,p1,p2,p3,n=60):
    t=np.linspace(0,1,n)[:,None]
    p0,p1,p2,p3=[np.array(p,float) for p in (p0,p1,p2,p3)]
    return (1-t)**3*p0+3*(1-t)**2*t*p1+3*(1-t)*t**2*p2+t**3*p3

def tooth_outline(L,R):
    ycL,ycR=ix(L),ix(R)
    ygL,ygR=gx(L),gx(R)
    ygm=gx((L+R)/2); yim=ix((L+R)/2)
    # left side: contact -> gum corner (slight outward bow)
    left=bez((L,ycL),(L-2,ycL-(ycL-ygL)*0.5),(L+1,ygL-(ycL-ygL)*0.15),(L,ygL))
    # gingival margin: gum corner L -> gum corner R, bulging up to ygm
    top=bez((L,ygL),(L+(R-L)*0.28,ygm),(L+(R-L)*0.72,ygm),(R,ygR))
    right=bez((R,ygR),(R-1,ygR+(ycR-ygR)*0.15),(R+2,ycR+(ycR-ygR)*0.5),(R,ycR))
    # incisal edge: R contact -> L contact, bulging down to yim
    bot=bez((R,ycR),(L+(R-L)*0.72,yim),(L+(R-L)*0.28,yim),(L,ycL))
    return np.vstack([left,top,right,bot])

x0,x1,y0,y1=395,900,320,510; S=2.6
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
for i in range(4):
    o=tooth_outline(B[i],B[i+1])
    pts=[(PX(a),PY(b)) for a,b in o]
    od.polygon(pts,fill=(255,255,255,30))
    od.line(pts+[pts[0]],fill=(255,255,255,245),width=3,joint='curve')
out=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d=ImageDraw.Draw(out)
FB=lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',s)
for i in range(4):
    cxm=(B[i]+B[i+1])/2; cy=(gx(cxm)+ix(cxm))/2
    lab='%s\n%d px'%(NAMES[i],W[i]); tw=max(d.textlength(t,font=FB(19)) for t in lab.split('\n'))
    d.rectangle([PX(cxm)-tw/2-7,PY(cy)-25,PX(cxm)+tw/2+7,PY(cy)+25],fill=(0,0,0))
    d.multiline_text((PX(cxm),PY(cy)),lab,font=FB(19),fill=(255,255,255),anchor='mm',align='center',spacing=3)
mx=PX(649)
for yy in range(0,ph,16): d.line([(mx,yy),(mx,min(yy+8,ph))],fill=(255,0,200),width=2)
out.save('outline_photo3.png'); print(out.size)
