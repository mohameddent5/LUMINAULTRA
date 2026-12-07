import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
def ac(x,k):
    x=x-x.mean()
    if len(x)<=k+5: return float('nan')
    return float(np.corrcoef(x[:-k],x[k:])[0,1])
for tag in ['out1','face3b']:
    t=fr[tag]['teeth']
    X,Y,crown,cxs,V=seam(tag)
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5
    rms,p0,g,coef,ph0=fit(X,Y,mid,W)
    ph=phase_of(X,p0,g,mid,W)
    A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
    r=Y-A@coef
    d=np.diff(Y)
    print(f'\n{tag}  pitch {pitch:.0f}  rms residual {rms:.2f}  residual std {r.std():.2f}')
    print(f"  lag   residual AC   displacement AC")
    for k in (1,2,5,10,15,20,30,40,50,60):
        print(f'  {k:3d}   {ac(r,k):+8.3f}     {ac(d,k):+8.3f}')
    F=np.abs(np.fft.rfft(r-r.mean()))**2; fr_=np.fft.rfftfreq(len(r))
    per=np.where(fr_>0,1/np.maximum(fr_,1e-9),1e9)
    band=(per>pitch*0.35)&(per<pitch*0.7)
    print(f'  residual power in the 0.35-0.7 pitch band: {F[band].sum()/F.sum()*100:.1f}% of residual power')
