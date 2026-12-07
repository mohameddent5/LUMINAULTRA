import numpy as np, json, glob, copy
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
def fitall(X,Y,mid,W):
    best=None; alls=[]
    for p0 in np.arange(0.6*(X[-1]-X[0])/5,1.15*(X[-1]-X[0])/5,0.01*(X[-1]-X[0])/5):
        for g in np.arange(0,0.61,0.05):
            ph=phase_of(X,p0,g,mid,W)
            A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
            coef=np.linalg.lstsq(A,Y,rcond=None)[0]
            rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
            alls.append((rms,p0,g,ph,coef))
            if best is None or rms<best[0]: best=(rms,p0,g,ph,coef)
    return best,alls
for tag in ['face3b','p333','out1']:
    t0=[dict(k) for k in fr[tag]['teeth']]
    print(f'\n== {tag}')
    for lab,dx,dw in [('base',0,1.0),('shift -3',-3,1.0),('width 0.95',0,0.95)]:
        fr[tag]['teeth']=[dict(k) for k in t0]
        for k in fr[tag]['teeth']:
            k['cx']=k['cx']+dx; k['w']=k['w']*dw
        t=fr[tag]['teeth']
        X,Y,crown,cxs,V=seam(tag)
        drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
        mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2
        best,alls=fitall(X,Y,mid,W)
        rms,p0,g,ph,coef=best
        cs=contacts5(X,ph)
        # how flat is the minimum: rms at the second-best distinct period (>10% away)
        alts=sorted([a for a in alls if abs(a[1]-p0)>0.1*p0])[:1]
        print(f'  {lab:11s} span {X[-1]-X[0]:.0f}  p0 {p0:6.1f}  g {g:+.2f}  rms {rms:5.2f}  contacts {len(cs)} at {[round(v) for v in cs]}  best alt p0 {alts[0][1]:.1f} rms {alts[0][0]:.2f}')
    fr[tag]['teeth']=t0
