import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
print("""PRE-REGISTERED INTERPRETATION, written before the run:
  test statistic: autocorrelation of the residual after the chirp fit at the lag nearest half a pitch
                  (half-pitch lag = round(pitch/2) columns; out1 53, face3b 67, lab5 35, face2 14)
  residual AC at that lag >= 0.50  -> the half-pitch variation SURVIVES the fit: the model is wrong, the trace is fine
  residual AC at that lag <= 0.20  -> the half-pitch variation is EXPLAINED: the filter was removing signal, the adequacy
                                      rule was mislabelling structure as noise
  between 0.20 and 0.50            -> inconclusive, and reported as inconclusive rather than rounded to a side
  long-lag caveat, fixed now: any lag beyond 40 per cent of the frame's span is reported but marked unreliable; face2's span
  is 139 columns, so its lags past 56 are unreliable and its half-pitch lag of 14 is not affected.
  Nothing is smoothed and no rule moves on this result.
""")
def ac(x,k):
    x=x-x.mean()
    if len(x)<=k+5: return float('nan')
    return float(np.corrcoef(x[:-k],x[k:])[0,1])
for tag in ['out1','face3b','lab5','face2']:
    t=fr[tag]['teeth']
    X,Y,crown,cxs,V=seam(tag)
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2]); W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5
    rms,p0,g,coef,ph0=fit(X,Y,mid,W)
    ph=phase_of(X,p0,g,mid,W)
    A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
    r=Y-A@coef
    h=int(round(pitch/2)); span=len(Y)
    v=ac(r,h)
    if v>=0.50: verdict='MODEL WRONG (half-pitch survives)'
    elif v<=0.20: verdict='RULE MISLABELLING (half-pitch explained)'
    else: verdict='INCONCLUSIVE'
    lags=[1,5,10,15,20,30,40,50,60]
    row=' '.join(f'{k}:{ac(r,k):+.2f}' for k in lags if k<span-5)
    print(f'{tag:7s} span {span:4d} cols  pitch {pitch:5.1f}  half-pitch lag {h:2d}  AC there {v:+.3f}  -> {verdict}')
    print(f'        residual AC at lags {row}')
    print(f'        unreliable beyond lag {int(0.4*span)} (40 per cent of span)')
