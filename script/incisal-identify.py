import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
print('cycles measured from the phase function: N = (ph[-1]-ph[0])/(2 pi), not span/p0')
print(f"{'frame':7s} {'span px':>7s} {'best p0':>7s} {'g':>5s} {'N':>5s} {'rms':>6s} | {'alt p0':>7s} {'g':>5s} {'N':>5s} {'rms':>6s} {'dN':>5s} {'margin':>6s} verdict")
for tag in ['new1','out1','p333','ob1','lab5','face2','face3b']:
    t=fr[tag]['teeth']
    X,Y,crown,cxs,V=seam(tag)
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; span=float(X[-1]-X[0])
    cands=[]
    for p0 in np.arange(0.6*span/5,1.15*span/5,0.01*span/5):
        for g in np.arange(0,0.61,0.05):
            ph=phase_of(X,p0,g,mid,W)
            A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
            coef=np.linalg.lstsq(A,Y,rcond=None)[0]
            rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
            N=(ph[-1]-ph[0])/(2*np.pi)
            cands.append((rms,float(p0),float(g),float(N),ph))
    best=min(cands,key=lambda a:a[0]); rms,p0,g,N,ph=best
    alt=[a for a in cands if abs(a[3]-N)>=1.0]
    if alt:
        a=min(alt,key=lambda z:z[0]); margin=a[0]/rms
        print(f'{tag:7s} {span:7.0f} {p0:7.1f} {g:5.2f} {N:5.2f} {rms:6.2f} | {a[1]:7.1f} {a[2]:5.2f} {a[3]:5.2f} {a[0]:6.2f} {a[3]-N:5.2f} {margin:6.3f} {"identified" if margin>=1.05 else "REFUSE"}')
    else:
        print(f'{tag:7s} {span:7.0f} {p0:7.1f} {g:5.2f} {N:5.2f} {rms:6.2f} | no candidate one cycle away in the search')
