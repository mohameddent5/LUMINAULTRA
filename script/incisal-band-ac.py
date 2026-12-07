import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
def ac(x,k):
    x=x-x.mean()
    if len(x)<=k+5: return float('nan')
    return float(np.corrcoef(x[:-k],x[k:])[0,1])
print('residual autocorrelation across +-10 columns around the half-pitch lag')
for tag in ['out1','face3b','lab5','face2']:
    t=fr[tag]['teeth']
    X,Y,crown,cxs,V=seam(tag)
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5
    rms,p0,g,coef,ph0=fit(X,Y,mid,W)
    ph=phase_of(X,p0,g,mid,W); A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)]); r=Y-A@coef
    h=int(round(pitch/2)); ks=list(range(h-10,h+11))
    vals=[ac(r,k) for k in ks]
    print(f'{tag:7s} half-pitch lag {h:2d}  min {min(vals):+.3f}  max {max(vals):+.3f}  at lags {ks[0]}-{ks[-1]}  '
          f'{"band entirely under 0.20 -> verdict FIRM" if max(vals)<=0.20 else ("band crosses 0.50 -> INCONCLUSIVE" if max(vals)>=0.50 else "band in 0.20-0.50 -> INCONCLUSIVE by the rule")}')
    print('        ' + ' '.join(f'{k}:{v:+.2f}' for k,v in zip(ks,vals)))
