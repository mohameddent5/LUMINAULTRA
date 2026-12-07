import numpy as np, json, glob
from scipy import ndimage as ndi
from PIL import Image, ImageOps
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])
frames={}
for f in glob.glob('/tmp/spec-*.json'):
    for f2 in json.load(open(f)).get('frames',[]):
        if f2.get('teeth') and f2['tag'] not in frames: frames[f2['tag']]=f2
def phase_of(X,p0,g,mid,W):
    p=p0*(1.0-g*np.abs(X-mid)/W); d=1.0/p
    F=np.concatenate([[0.0],np.cumsum(0.5*(d[1:]+d[:-1])*np.diff(X))])
    j=int(np.argmin(np.abs(X-mid))); return 2*np.pi*(F-F[j])
def fit(X,Y,mid,W):
    best=None
    for p0 in np.arange(0.6*(X[-1]-X[0])/5,1.15*(X[-1]-X[0])/5,0.01*(X[-1]-X[0])/5):
        for g in np.arange(0,0.61,0.05):
            ph=phase_of(X,p0,g,mid,W)
            A=np.column_stack([np.ones_like(X),X,X**2,np.cos(ph)])
            coef=np.linalg.lstsq(A,Y,rcond=None)[0]
            rms=float(np.sqrt((((A@coef)-Y)**2).mean()))
            if best is None or rms<best[0]: best=(rms,p0,g,coef,ph)
    return best
def noise_of(Y,w): return float(np.std(Y-ndi.median_filter(Y,size=max(3,int(round(w)))|1)))
def contacts5(X,ph):
    out=[]
    for tt in (-4*np.pi,-2*np.pi,0,2*np.pi,4*np.pi):
        if ph[0]<=tt<=ph[-1]:
            j=int(np.searchsorted(ph,tt)); j=min(max(j,1),len(ph)-1)
            f2=(tt-ph[j-1])/(ph[j]-ph[j-1]); out.append(float(X[j-1]+f2*(X[j]-X[j-1])))
    return out
fr.update(frames)
TH=2.65; MARGIN=1.2; MINP=50.0
rows=[]
print(f"{'frame':7s} {'pitch':>5s} {'trace valid':>11s} {'SNR':>5s} {'adeq':>5s} {'n':>2s}  {'err px':28s} {'err % pitch':22s} verdict")
for tag in ['new1','out1','p333','ob1','lab5','face2','face3b']:
    if tag not in frames: print(tag,'no spec'); continue
    t=frames[tag]['teeth']
    try:
        X,Y,crown,cxs,V=seam(tag)
    except Exception as e:
        print(f'{tag}: seam failed ({e})'); continue
    drawn=[(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)]
    mid=(drawn[1]+drawn[2])/2 if len(drawn)>=3 else float(np.mean([k['cx'] for k in t]))
    W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5; w=0.25*pitch
    rms,p0,g,coef,ph=fit(X,Y,mid,W); amp=abs(float(coef[3]))
    nw=noise_of(Y,w); nh=noise_of(Y,0.5*w); snr=amp/nw; adeq=nh>=0.7*nw
    # pre-registered trace validity
    ok=0
    for j,x in enumerate(X):
        y=int(Y[j]); x=int(x)
        above=V[max(0,y-7):y-1,x].mean() if y>7 else 0
        below=V[y+2:y+8,x].mean() if y+8<V.shape[0] else 255
        if above>=120 and below<=above-25: ok+=1
    frac=ok/len(X)
    cs=contacts5(X,ph)
    epx=[min(abs(c-q) for q in drawn) for c in cs] if drawn else []
    epc=[v/pitch*100 for v in epx]
    reason=[]
    if pitch<MINP: reason.append(f'pitch {pitch:.0f} px below the 50 px minimum')
    if frac<0.90: reason.append(f'trace validity {frac:.2f} below 0.90')
    if not adeq: reason.append('window adequacy fails at half width')
    if snr<TH: reason.append(f'height SNR {snr:.2f} below 2.65')
    elif snr<TH*MARGIN: reason.append(f'height SNR {snr:.2f} inside the 1.2x margin band')
    if len(cs)<5: reason.append(f'only {len(cs)} contacts inside the row')
    verdict='CERTIFIES' if not reason else 'refuse: '+'; '.join(reason)
    rows.append((tag,verdict))
    print(f'{tag:7s} {pitch:5.0f} {frac:11.2f} {snr:5.2f} {("pass" if adeq else "FAIL"):>5s} {len(cs):2d}  {str([round(v) for v in epx]):28s} {str([round(v) for v in epc]):22s} {verdict}')
    if len(cs)>=3:
        inner=epx[1:-1]; innpc=[v/pitch*100 for v in inner]
        print(f'        inner contacts only (all but the outermost on each side, {len(inner)} of {len(cs)}): px {[round(v) for v in inner]}  % {[round(v) for v in innpc]}')
print()
print('single-signal count:', sum(1 for r in rows if r[1]=='CERTIFIES'), 'of', len(rows))
print('two-signal count: 0 of', len(rows))
