import json,sys,numpy as np
sys.path.insert(0,'/tmp')
import dpsim as d
from PIL import Image
from scipy.ndimage import gaussian_filter1d
def scores(n):
    j=d.L[n]; im=Image.open(d.man[n]).convert('L'); s=1280/im.width; im=im.resize((1280,round(im.height*s)))
    g=np.asarray(im,float); y0,y1=j['yband']; h=y1-y0
    band=g[int(y0+0.2*h):int(y1-0.2*h)]
    col=gaussian_filter1d(band.mean(0),2); sm=gaussian_filter1d(col,8)
    v=np.clip(sm-col,0,None); gr=gaussian_filter1d(np.abs(np.gradient(col)),2)
    return v/(v.max()+1e-9)+0.5*gr/(gr.max()+1e-9)
def stretch_dp(sc,a,b,med,lo,hi,lam):
    c=[a]+[x for x in range(int(a)+1,int(b)) if sc[x]>=sc[x-1] and sc[x]>=sc[x+1] and sc[x]>0.05]+[b]
    N=len(c); best=[-1e9]*N; prev=[-1]*N; best[0]=0
    for i in range(1,N):
        for k in range(i):
            if best[k]<-1e8: continue
            wd=c[i]-c[k]
            if lo*med<=wd<=hi*med:
                v=best[k]+(sc[int(c[i])] if i<N-1 else 0)+lam
                if v>best[i]: best[i]=v; prev[i]=k
    if best[N-1]<-1e8: return None
    i=N-1; out=[]
    while i>0: i=prev[i]; out.append(c[i])
    return sorted(out)[1:]
def fit(n,thr=1.4,lo=0.6,hi=1.4,lam=0.3):
    j=d.L[n]; b=j['borders']; ts=[(b[i],b[i+1]) for i in range(0,len(b),2)]
    w=sorted(c-a for a,c in ts); med=w[len(w)//2]; sc=scores(n)
    ts=sorted(ts); out=[]
    for k,(a,c) in enumerate(ts):
        if k>0:
            pa,pc=ts[k-1]
            if a-pc>thr*med:   # hole
                r=stretch_dp(sc,pc,a,med,lo,hi,lam)
                if r is not None: out+= [('n',x) for x in r]
        if c-a>thr*med:
            r=stretch_dp(sc,a,c,med,lo,hi,lam)
            out+= [('f',a)]+([('n',x) for x in r] if r is not None else [])+[('f',c)]
        else: out+=[('f',a),('f',c)]
    return out,ts,med
if __name__=='__main__':
    thr=float(sys.argv[1]); lo=float(sys.argv[2]); hi=float(sys.argv[3]); lam=float(sys.argv[4])
    P=[0,0]; B=[0,0]; newf=0
    for n in d.plates:
        truth=json.load(open(f'/tmp/box/{n}.json'))['truth']
        out,ts,med=fit(n,thr,lo,hi,lam)
        xs=[x for _,x in out]; e=[x for t in ts for x in t]
        a=(d.score(e,truth,12),d.score(e,truth,20)); c=(d.score(xs,truth,12),d.score(xs,truth,20))
        nn=[x for t,x in out if t=='n']; fb=sum(1 for x in nn if not any(abs(m-x)<=20 for m in truth)); newf+=fb
        print(n,'base',a,'anch',c,'new contacts',len(nn),'false new',fb)
        P[0]+=c[0];P[1]+=c[1]
    print('pooled',P,'false new',newf)
