import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
def contacts(tag):
    t=fr[tag]['teeth']
    X,Y,crown,cxs,V=seam(tag)
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5
    rms,p0,g,coef,ph=fit(X,Y,mid,W)
    return np.array(contacts5(X,ph)), pitch
print('machine half: contacts re-derived with the crown boxes moved, all parameters frozen, corrected anchor')
print(f"{'frame':7s} {'pitch':>5s}  {'perturbation':>16s} {'max contact move px':>20s} {'% of pitch':>10s} {'n contacts':>10s}")
for tag in ['out1']:
    t0=[dict(k) for k in fr[tag]['teeth']]
    c0,pitch=contacts(tag); worst=(0,None)
    for dx in (-5,-3,-2,-1,1,2,3,5):
        fr[tag]['teeth']=[dict(k) for k in t0]
        for k in fr[tag]['teeth']: k['cx']=k['cx']+dx
        c1,_=contacts(tag); n=min(len(c0),len(c1))
        d=float(np.abs(c1[:n]-c0[:n]).max()) if n else 0
        if d>worst[0]: worst=(d,f'shift {dx:+d} px')
        print(f'{tag:7s} {pitch:5.0f}  {("shift %+d px"%dx):>16s} {d:20.1f} {d/pitch*100:10.1f} {len(c1):10d}')
    for dw in (0.90,0.95,1.05,1.10):
        fr[tag]['teeth']=[dict(k) for k in t0]
        for k in fr[tag]['teeth']: k['w']=k['w']*dw
        c1,_=contacts(tag); n=min(len(c0),len(c1))
        d=float(np.abs(c1[:n]-c0[:n]).max()) if n else 0
        if d>worst[0]: worst=(d,f'width x{dw:.2f}')
        print(f'{tag:7s} {pitch:5.0f}  {("width x%.2f"%dw):>16s} {d:20.1f} {d/pitch*100:10.1f} {len(c1):10d}')
    print(f'  -> {tag} worst {worst[0]:.1f} px ({worst[0]/pitch*100:.1f}% of pitch) at {worst[1]}')
    fr[tag]['teeth']=t0
