from PIL import Image
import numpy as np
im=Image.open('image-b79995f2.jpg').convert('RGB')
a=np.asarray(im).astype(float)/255.
def hue(r,g,b):
    mx=max(r,g,b);mn=min(r,g,b);C=mx-mn
    if C<1e-6: return 0
    if mx==r: h=((g-b)/C)%6
    elif mx==g: h=(b-r)/C+2
    else: h=(r-g)/C+4
    return h*60
for x in (580,720):
    print('=== column x=%d ==='%x)
    for y in range(330,500,4):
        r,g,b=a[y,x]
        print(' y=%3d  R%3d G%3d B%3d  hue=%5.1f  val=%.2f'%(y,r*255,g*255,b*255,hue(r,g,b),max(r,g,b)))
