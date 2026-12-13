from PIL import Image, ImageDraw
import numpy as np
def catmull(pts,n=24,closed=True):
    p=np.array(pts,float)
    if closed: P=np.vstack([p[-1],p,p[0],p[1]])
    else: P=np.vstack([p[0],p,p[-1]])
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
    o=catmull(U,26)
    return np.column_stack([cx+o[:,0]*w/2, y_inc-o[:,1]*h])
img=Image.new('RGB',(900,520),(16,18,22)); d=ImageDraw.Draw(img)
o=outline(240,420,300,300); pts=[tuple(p) for p in o]
d.polygon(pts,fill=(245,245,248)); d.line(pts+[pts[0]],fill=(40,40,46),width=2)
o2=outline(640,420,220,300); pts2=[tuple(p) for p in o2]
d.polygon(pts2,fill=(245,245,248)); d.line(pts2+[pts2[0]],fill=(40,40,46),width=2)
img.save('shape.png'); print('ok')
