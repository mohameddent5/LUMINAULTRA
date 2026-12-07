import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
def allfits(X,Y,mid,W):
    out=[]
    for p0 in np.arange(0.6*(X[-1]-X[0])/5,1.15*(X[-1]-X[0])/5,0.01*(X[-1]-X[0])/5):
        for g in np.arange(0,0.61,0.05):
            ph=phase_of(X,p0,g,mid,W)
            A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
            coef=np.linalg.lstsq(A,Y,rcond=None)[0]
            rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
            out.append((rms,float(p0),float(g),ph))
    return out
print('period identifiability, margin 5 per cent fixed before application')
print(f"{'frame':7s} {'pitch':>5s} {'best p0':>7s} {'rms':>6s} {'ncyc':>4s} {'alt p0':>7s} {'alt rms':>7s} {'alt ncyc':>8s} {'margin':>7s} verdict")
for tag in ['new1','out1','p333','ob1','lab5','face2','face3b']:
    t=fr[tag]['teeth']
    X,Y,crown,cxs,V=seam(tag)
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; span=X[-1]-X[0]
    al=allfits(X,Y,mid,W)
    best=min(al,key=lambda a:a[0]); rms,p0,g,ph=best
    ncyc=int(span/p0)
    dis=[a for a in al if (abs(a[1]-p0)/p0>=0.15) or (int(span/a[1])!=ncyc)]
    alt=min(dis,key=lambda a:a[0])
    margin=alt[0]/rms
    ok=margin>=1.05
    print(f'{tag:7s} {span/5:5.0f} {p0:7.1f} {rms:6.2f} {ncyc:4d} {alt[1]:7.1f} {alt[0]:7.2f} {int(span/alt[1]):8d} {margin:7.2f} {"identified" if ok else "REFUSE: period not identifiable"}')
