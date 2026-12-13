from PIL import Image, ImageDraw, ImageFont
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
top=np.load('top.npy'); bot=np.load('bot.npy'); X0=380
B=[412,513,648,792,876]
def T(x): return top[int(x)-X0]
def Bo(x): return bot[int(x)-X0]
NAMES=['LATERAL','CENTRAL','CENTRAL','LATERAL']
x0,x1,y0,y1=385,915,295,545; S=2.45
pw,ph=int((x1-x0)*S),int((y1-y0)*S)
PX=lambda x:(x-x0)*S; PY=lambda y:(y-y0)*S
photo=im.crop((x0,y0,x1,y1)).resize((pw,ph),Image.LANCZOS)
ov=Image.new('RGBA',(pw,ph),(0,0,0,0)); od=ImageDraw.Draw(ov)
masks=[]
for i in range(4):
    xs=np.arange(B[i],B[i+1]+1)
    tp=np.array([T(x) for x in xs]); bt=np.array([Bo(x) for x in xs])
    # cap the right lateral where the trace collapses
    h=bt-tp
    ok=h>28
    xs=xs[ok]; tp=tp[ok]; bt=bt[ok]
    up=[(PX(x),PY(y)) for x,y in zip(xs,tp)]
    dn=[(PX(x),PY(y)) for x,y in zip(xs[::-1],bt[::-1])]
    od.polygon(up+dn,fill=(90,215,255,30))
    od.line(up+dn+[up[0]],fill=(255,255,255,248),width=3,joint='curve')
    print(i,'x %d-%d  w=%d  hmax=%.0f'%(xs.min(),xs.max(),xs.max()-xs.min(),h.max()))
A=Image.alpha_composite(photo.convert('RGBA'),ov).convert('RGB')
d=ImageDraw.Draw(A)
def F(s,b=True):
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'%('-Bold' if b else ''),s)
meas=[(101,86),(135,102),(144,133),(84,None)]
for i in range(4):
    cx=(B[i]+B[i+1])/2; cy=486
    w=meas[i][0]; h=meas[i][1]
    hs='%.1f mm'%(h/15.9) if h else 'lip covers'
    lab='%s %s\n%.1f wide\n%s tall'%('L' if i<2 else 'R',NAMES[i],w/15.9,hs)
    tw=max(d.textlength(t,font=F(16)) for t in lab.split('\n'))
    d.rectangle([PX(cx)-tw/2-8,PY(cy)-30,PX(cx)+tw/2+8,PY(cy)+30],fill=(10,10,10))
    d.multiline_text((PX(cx),PY(cy)),lab,font=F(16),fill=(255,255,255),anchor='mm',align='center',spacing=2)
mx=PX(648)
for yy in range(0,ph,13): d.line([(mx,yy),(mx,min(yy+6,ph))],fill=(255,0,170),width=2)
d.text((mx+7,4),'midline',font=F(15),fill=(255,60,190))
A.save('trace_final.png'); print('A',A.size)
