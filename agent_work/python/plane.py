import numpy as np
top=np.load('top.npy'); bot=np.load('bot.npy'); X0=380
xs=np.arange(X0,X0+len(top)).astype(float)
B=[412,513,648,792,878]
# incisal plane from the four teeth centres
cs=[(B[i]+B[i+1])/2 for i in range(4)]
ys=[bot[int(c)-X0] for c in cs]
A=np.polyfit(cs,ys,1); print('incisal plane slope %.4f (%.2f deg)'%(A[0],np.degrees(np.arctan(A[0]))))
gx=[(B[i]+B[i+1])/2 for i in range(4)]; gy=[top[int(c)-X0] for c in gx]
Ag=np.polyfit(gx,gy,1); print('gum plane slope %.4f (%.2f deg)'%(Ag[0],np.degrees(np.arctan(Ag[0]))))
th=np.arctan(A[0])
def rot(x,y):
    x=x-xs.mean(); y=y-np.polyval(A,xs.mean())
    return x*np.cos(-th)-y*np.sin(-th), x*np.sin(-th)+y*np.cos(-th)
print()
print('tooth  width_px  height_px(perp)  ratio_w  ratio_h')
W=[];Hh=[]
for i in range(4):
    c=(B[i]+B[i+1])/2; j=int(c)-X0
    w=(B[i+1]-B[i])*np.cos(th)
    h=(bot[j]-top[j])*np.cos(th)
    W.append(w);Hh.append(h)
for i in range(4):
    print(' %d    %6.1f     %6.1f'%(i+1,W[i],Hh[i]))
print()
print('w / own-side central:')
print(' left  LI/CI = %.3f'%(W[0]/W[1]))
print(' right LI/CI = %.3f'%(W[3]/W[2]))
print(' CI symmetry = %.3f'%(W[1]/W[2]))
print(' h/w per tooth:',['%.2f'%(Hh[i]/W[i]) for i in range(4)])
np.save('W.npy',np.array(W)); np.save('Hh.npy',np.array(Hh))
