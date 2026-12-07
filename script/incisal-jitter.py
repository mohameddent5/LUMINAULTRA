import numpy as np, json, glob
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
for tag in ['out1','face3b','lab5']:
    X,Y,crown,cxs,V=seam(tag)
    d=np.diff(Y)
    n=len(d)
    frac_move=float((d!=0).mean())
    ac1=float(np.corrcoef(d[:-1],d[1:])[0,1])
    acs=[float(np.corrcoef(d[:-k],d[k:])[0,1]) for k in (1,2,3,4,5,8,10,15,20) if n>k+5]
    # zero-crossing rate of the displacement sign
    s=np.sign(d); s=s[s!=0]
    zc=float((np.diff(s)!=0).mean()) if len(s)>2 else float('nan')
    # FFT peak on the detrended displacement
    dd=d-d.mean(); F=np.abs(np.fft.rfft(dd)); freqs=np.fft.rfftfreq(len(dd))
    k=int(np.argmax(F[1:])+1); per=1/freqs[k] if freqs[k]>0 else float('inf')
    # run-length distribution of constant displacement
    runs=[]; cur=1
    for i in range(1,len(d)):
        if d[i]==d[i-1]: cur+=1
        else: runs.append(cur); cur=1
    runs.append(cur)
    print(f'{tag:7s} cols {len(Y)}  |dY| max {int(np.abs(d).max())}  mean|dY| {np.abs(d).mean():.2f}  frac nonzero {frac_move:.2f}')
    print(f'        lag-1 autocorr {ac1:+.3f}   autocorr at lags 2,3,4,5,8,10,15,20: {[round(a,2) for a in acs]}')
    print(f'        sign-change rate {zc:.2f}   FFT peak period {per:.1f} cols   median run of constant step {int(np.median(runs))} (max {max(runs)})')
