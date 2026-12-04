import json,re,sys,numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d
plates=['ex2','ex4','ex5','ex6','ex7','ex8','ex9','ex10','ex12']
man={e['name']:e['photo'] for e in json.load(open('/downloads/border-manifest.private.json'))}
L={}
for l in open('/tmp/tab-t5.log'):
    m=re.match(r'(ex\d+) ',l)
    if m: L[m.group(1)]=json.loads(l[l.index('{'):])
def run(n,thr=0.0,lo=0.5,hi=1.5,lam=0.0):
    j=L[n]; b=j['borders']; ts=[(b[i],b[i+1]) for i in range(0,len(b),2)]
    w=sorted(c-a for a,c in ts); med=w[len(w)//2]
    im=Image.open(man[n]).convert('L'); s=1280/im.width; im=im.resize((1280,round(im.height*s)))
    g=np.asarray(im,float); y0,y1=j['yband']; h=y1-y0
    y0b,y1b=int(y0+0.2*h),int(y1-0.2*h)
    band=g[y0b:y1b]
    col=band.mean(0); col=gaussian_filter1d(col,2)
    sm=gaussian_filter1d(col,8)
    valley=np.clip(sm-col,0,None)     # darker than local
    gr=np.abs(np.gradient(col)); grs=gaussian_filter1d(gr,2)
    sc=valley/ (valley.max()+1e-9)+0.5*grs/(grs.max()+1e-9)
    x0=max(0,int(min(a for a,c in ts)-0.7*med)); x1=min(1279,int(max(c for a,c in ts)+0.7*med))
    cand=[x for x in range(x0+1,x1) if sc[x]>=sc[x-1] and sc[x]>=sc[x+1] and sc[x]>thr]
    # DP: chain of contacts, tooth widths in [lo,hi]*med; reward sc, plus per-tooth bonus lam
    cand=sorted(cand); N=len(cand)
    best=[sc[c]+lam for c in cand]; prev=[-1]*N
    for i in range(N):
        for k in range(i):
            wd=cand[i]-cand[k]
            if lo*med<=wd<=hi*med:
                v=best[k]+sc[cand[i]]+lam
                if v>best[i]: best[i]=v; prev[i]=k
    i=int(np.argmax(best)); seq=[]
    while i>=0: seq.append(cand[i]); i=prev[i]
    return seq[::-1],ts,med
def score(xs,truth,tol): return sum(1 for m in truth if any(abs(m-x)<=tol for x in xs))
if __name__=='__main__':
    lam=float(sys.argv[1]) if len(sys.argv)>1 else 0.3
    P=[0,0,0]
    for n in plates:
        truth=json.load(open(f'/tmp/box/{n}.json'))['truth']
        seq,ts,med=run(n,lam=lam)
        e=[x for t in ts for x in t]
        a=(score(e,truth,12),score(e,truth,20)); c=(score(seq,truth,12),score(seq,truth,20))
        fa=sum(1 for x in seq if not any(abs(m-x)<=20 for m in truth))
        print(n,len(truth),'base',a,'dp',c,'teeth',len(ts),'->',len(seq)-1,'falseborders',fa)
        P[0]+=c[0];P[1]+=c[1]
    print('pooled dp',P)
