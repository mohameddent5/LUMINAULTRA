"""The observed band fraction for the proposal in docs/open-items.md: residual after the chirp fit, power in 0.35 to 0.7 of a
pitch as a fraction of total residual power, plus the residual autocorrelation at half a pitch for context.

This is the PROPOSAL'S FIRST RUN. The rule it feeds (admissible if the observed fraction exceeds the synthetic mean by three
synthetic spreads) has never been applied to a frame and is not an accepted rule.
"""
import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
_all={}
for _f in glob.glob('/tmp/spec-*.json'):
    for _fr in json.load(open(_f)).get('frames',[]):
        if _fr.get('teeth') and _fr['tag'] not in _all: _all[_fr['tag']]=_fr
fr.update(_all)
def ac(x,k):
    x=x-x.mean()
    if len(x)<=k+5: return float('nan')
    return float(np.corrcoef(x[:-k],x[k:])[0,1])
print(f"{'frame':8s} {'pitch':>6s} {'cols':>5s} {'band 0.35-0.7 pitch':>20s} {'AC at half pitch':>17s}")
for tag in ('out1','face3b'):
    X,Y,crown,cxs,V=seam(tag)
    t=fr[tag]['teeth']
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5; h=int(round(pitch/2))
    rms,p0,g,coef,ph0=fit(X,Y,mid,W)
    phf=phase_of(X,p0,g,mid,W)
    Af=np.column_stack([np.ones_like(X),X,X**2,np.cos(phf)])
    r=Y-Af@coef
    F=np.abs(np.fft.rfft(r-r.mean()))**2; f_=np.fft.rfftfreq(len(r))
    per=np.where(f_>0,1/np.maximum(f_,1e-9),1e9)
    band=F[(per>pitch*0.35)&(per<pitch*0.7)].sum()/F.sum()*100
    print(f'{tag:8s} {pitch:6.1f} {len(X):5d} {band:19.1f}% {ac(r,h):+17.3f}')
