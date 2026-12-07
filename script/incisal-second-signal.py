import numpy as np
from scipy import ndimage as ndi
from PIL import Image, ImageOps
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])
import json,glob
_all={}
for _f in glob.glob('/tmp/spec-*.json'):
    for _fr in json.load(open(_f)).get('frames',[]):
        if _fr.get('teeth') and _fr['tag'] not in _all: _all[_fr['tag']]=_fr
fr.update(_all)
def phase_of(X,p0,g,mid,W):
    p=p0*(1.0+g*np.abs(X-mid)/W); d=1.0/p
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
            if best is None or rms<best[0]: best=(rms,p0,g,coef)
    return best
def noise_of(Y,w): return float(np.std(Y-ndi.median_filter(Y,size=max(3,int(round(w)))|1)))
print('second-signal re-run on the corrected anchor (mid = middle drawn contact); rule unchanged: window 0.25 pitch, adequacy at w/2, threshold 2.65, margin 3.18')
for tag in ['out1','face3b','face2','lab5']:
    X,Y,crown,cxs,V=seam(tag)
    im=ImageOps.exif_transpose(Image.open(fr[tag]['file'])).convert('RGB')
    rgb=np.asarray(im).astype(float); hsv=np.asarray(im.convert('HSV')).astype(float)
    Sv=hsv[...,1]; Vv=hsv[...,2]; RG=rgb[...,0]-rgb[...,1]
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=drawn[len(drawn)//2]; W=(X[-1]-X[0])/2; pitch=(X[-1]-X[0])/5; w=0.25*pitch
    bright=[];colour=[];wedge=[];sub=[]
    offs=np.linspace(0.02,0.06,5)*crown
    for x,y in zip(X,Y):
        xi=int(x); yi=int(round(y)); frac=0.06; got=np.nan
        while frac<=0.25:
            lo=max(0,int(yi-frac*crown)); hi=max(1,int(yi-0.02*crown))
            blk=Vv[lo:hi,xi-1:xi+2]; sb=Sv[lo:hi,xi-1:xi+2]; m=(blk>110)&(sb<110)
            if m.sum()>=3: got=float(np.median(blk[m])); break
            frac*=1.5
        bright.append(got)
        frac=0.06; gc=np.nan
        while frac<=0.25:
            lo=max(0,int(yi-frac*crown)); hi=max(1,int(yi-0.02*crown))
            blk=Vv[lo:hi,xi-1:xi+2]; sb=Sv[lo:hi,xi-1:xi+2]; m=(blk>110)&(sb<110)
            if m.sum()>=3: gc=float(np.median(RG[lo:hi,xi-1:xi+2][m])); break
            frac*=1.5
        colour.append(gc)
        lo2=max(0,int(yi-0.45*crown)); hi2=max(1,int(yi-0.01*crown))
        wedge.append(float((Vv[lo2:hi2,xi]<100).sum()))
        vals=[]
        for d in offs:
            for dx in (-0.5,0.0,0.5):
                v=ndi.map_coordinates(Vv,[[y-d],[x+dx]],order=1)[0]
                s=ndi.map_coordinates(Sv,[[y-d],[x+dx]],order=1)[0]
                if v>110 and s<110: vals.append(v)
        sub.append(float(np.median(vals)) if len(vals)>=3 else np.nan)
    print(f'\n{tag}  pitch {pitch:.0f} px  window {w:.1f} px')
    for name,arr in (('height',Y),('grey level',np.array(bright)),('colour R-G',np.array(colour)),('wedge width',np.array(wedge)),('sub-pixel grey',np.array(sub))):
        a=np.array(arr,dtype=float); ok=~np.isnan(a)
        if ok.sum()<50: print(f'  {name:14s} sparse ({ok.sum()} columns)'); continue
        Xs,Yv=X[ok],a[ok]
        rms,p0,g,coef=fit(Xs,Yv,mid,W); amp=abs(float(coef[3]))
        nw=noise_of(Yv,w); nh=noise_of(Yv,0.5*w); snr=amp/nw
        verdict='CERTIFIES' if (snr>=3.18 and nh>=0.7*nw) else ('at threshold' if snr>=2.65 else 'below 2.65')
        print(f'  {name:14s} amp {amp:7.3f}  noise {nw:6.3f}  w/2 {nh:6.3f} ({"pass" if nh>=0.7*nw else "FAIL"})  SNR {snr:5.2f}  {verdict}')
