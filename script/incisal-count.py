import numpy as np, json, glob
from PIL import Image, ImageOps
from scipy import ndimage as ndi
src=open('/tmp/count2.py').read()
exec(src[:src.index("fr.update(frames)")])
fr.update(frames)
TH=2.65; MARGIN=1.2; MINP=50.0
rows=[]
print(f"{'frame':7s} {'pitch':>5s} {'ridge':>5s} {'sign':>4s} {'SNR':>5s} {'adeq':>5s} {'n':>2s}  {'err px':26s} {'err %':20s} verdict")
for tag in ['new1','out1','p333','ob1','lab5','face2','face3b']:
    f=fr[tag]; t=f['teeth']
    im=ImageOps.exif_transpose(Image.open(f['file'])).convert('HSV'); W,H=im.size
    a=np.asarray(im).astype(float); V=a[...,2]
    gy=ndi.sobel(V,axis=0)/8.0; ag=np.abs(gy)
    crown=float(np.median([k['w'] for k in t]))
    cys=[k['cy'] for k in t if k.get('cy')]; yc=float(np.median(cys)) if cys else H/2
    y0=max(2,int(yc-0.55*crown)); y1=min(H-8,int(yc+0.75*crown))
    X,Y,crown,cxs,Vt=seam(tag)
    ridge=0; signs=[]
    for j,x in enumerate(X):
        y=int(Y[j]); x=int(x); col=ag[y0:y1,x]; mx=col.max()
        if mx<=0: continue
        if ag[y,x]>=0.5*mx: ridge+=1; signs.append(np.sign(gy[y,x]))
    n=len(X); rf=ridge/n; sg=np.array(signs)
    sf=max((sg>0).mean(),(sg<0).mean()) if len(sg) else 0
    drawn=np.array([(t[i]['cx']+t[i]['w']/2+t[i+1]['cx']-t[i+1]['w']/2)/2 for i in range(len(t)-1)])
    mid=float(drawn[len(drawn)//2])
    Wd=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5; w=0.25*pitch
    rms,p0,g,coef,ph=fit(X,Y,mid,Wd); amp=abs(float(coef[3]))
    nw=noise_of(Y,w); nh=noise_of(Y,0.5*w); snr=amp/nw; adeq=nh>=0.7*nw
    cs=np.array(contacts5(X,ph)); k=min(len(cs),len(drawn))
    epx=np.abs(cs[:k]-drawn[:k]); epc=epx/pitch*100
    reason=[]
    if pitch<MINP: reason.append(f'pitch {pitch:.0f} below 50 px')
    if rf<0.90: reason.append(f'trace not on a ridge ({rf:.2f} of columns)')
    if sf<0.90: reason.append(f'gradient sign inconsistent ({sf:.2f})')
    if not adeq: reason.append('adequacy fails at half width')
    if snr<TH: reason.append(f'SNR {snr:.2f} below 2.65')
    elif snr<TH*MARGIN: reason.append(f'SNR {snr:.2f} inside the margin band')
    if len(cs)<5: reason.append(f'only {len(cs)} contacts inside the row')
    verdict='CERTIFIES' if not reason else 'refuse: '+'; '.join(reason)
    rows.append((tag,verdict))
    print(f'{tag:7s} {pitch:5.0f} {rf:5.2f} {sf:4.2f} {snr:5.2f} {("pass" if adeq else "FAIL"):>5s} {len(cs):2d}  {str([round(v) for v in epx]):26s} {str([round(v) for v in epc]):20s} {verdict}')
print()
print('single-signal count:', sum(1 for r in rows if r[1]=='CERTIFIES'), 'of', len(rows))
print('two-signal count: 0 of', len(rows))
