import numpy as np
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
print("""PRE-REGISTERED, before the run:
  synthetic = a0 + a1 X + a2 X^2 + A cos(ph(X; p0, g)) + white Gaussian noise, sigma matched to each real frame's residual
  rms (5.70 for out1's geometry, 4.58 for face3b's). Same pipeline, same fit, same window, same half-pitch lag rule.
  Outcome meanings, fixed now:
    synthetic AC at half-pitch >= 0.50 and real frame's <= 0.20  -> the real frame's half-pitch is NOT the fit's own
      flexibility, so out1's 38.6 per cent band is a real model failure and needs its own diagnosis
    synthetic AC <= 0.20 and real frame's also <= 0.20          -> the long-wavelength misfit is the fit's own flexibility
      and out1 is not evidence against the model
    synthetic between 0.20 and 0.50                              -> the control cannot separate the two, reported as such
  Hypothesis under test in the same run: the half-pitch component may be the chirp's own second harmonic, i.e. produced by
  the growth term rather than by the tooth. Run with the growth term ON (g = 0.30) and OFF (g = 0) and compare.
  Five noise realisations per condition; report mean and spread, not one draw.
""")
import json,glob
_all={}
for _f in glob.glob('/tmp/spec-*.json'):
    for _fr in json.load(open(_f)).get('frames',[]):
        if _fr.get('teeth') and _fr['tag'] not in _all: _all[_fr['tag']]=_fr
fr.update(_all)
def ac(x,k):
    x=x-x.mean()
    if len(x)<=k+5: return float('nan')
    return float(np.corrcoef(x[:-k],x[k:])[0,1])
for tag,sigma in (('out1',5.70),('face3b',4.58)):
    X,Y,crown,cxs,V=seam(tag)
    t=fr[tag]['teeth']
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5; h=int(round(pitch/2))
    rms,p0,g,coef,ph0=fit(X,Y,mid,W)
    A0=abs(float(coef[3]))
    for ggen,label in ((0.30,'growth ON  g=0.30'),(0.0,'growth OFF g=0.00')):
        acs=[];bands=[]
        for seed in range(5):
            rng=np.random.default_rng(seed)
            ph=phase_of(X,p0,ggen,mid,W)
            Ys=coef[0]+coef[1]*X+coef[2]*X**2+A0*np.cos(ph)+rng.normal(0,sigma,len(X))
            r2,p02,g2,c2,ph2=fit(X,Ys,mid,W)
            phf=phase_of(X,p02,g2,mid,W)
            Af=np.column_stack([np.ones_like(X),X,X**2,np.cos(phf)])
            r=Ys-Af@c2
            acs.append(ac(r,h))
            F=np.abs(np.fft.rfft(r-r.mean()))**2; fr_=np.fft.rfftfreq(len(r))
            per=np.where(fr_>0,1/np.maximum(fr_,1e-9),1e9)
            bands.append(F[(per>pitch*0.35)&(per<pitch*0.7)].sum()/F.sum()*100)
        print(f'{tag:7s} {label:16s} half-pitch lag {h:2d}  AC {np.mean(acs):+.3f} (spread {min(acs):+.2f} to {max(acs):+.2f})  band power {np.mean(bands):5.1f}% (spread {min(bands):.1f} to {max(bands):.1f})')
    print()
