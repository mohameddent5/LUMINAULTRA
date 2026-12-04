import json,re,sys
plates=['ex2','ex4','ex5','ex6','ex7','ex8','ex9','ex10','ex12']
def teeth(l):
    j=json.loads(l[l.index('{'):]); b=j['borders']; return [(b[i],b[i+1]) for i in range(0,len(b),2)]
T={}
for l in open('/tmp/tab-t5.log'):
    m=re.match(r'(ex\d+) ',l)
    if m: T[m.group(1)]=teeth(l)
def fit(ts,hole=0.8,over=1.5):
    ts=sorted(ts); out=list(ts)
    for it in range(3):
        w=[b-a for a,b in out]
        res=[]
        for i,(a,b) in enumerate(out):
            nb=[w[j] for j in (i-2,i-1,i+1,i+2) if 0<=j<len(w)]
            nb=sorted(nb); med=nb[len(nb)//2] if nb else w[i]
            k=round((b-a)/med) if (b-a)>over*med else 1
            k=max(1,min(k,3))
            for q in range(k): res.append((a+(b-a)*q/k,a+(b-a)*(q+1)/k))
        out=res
    w=sorted(b-a for a,b in out); med=w[len(w)//2]
    res=[out[0]]
    for a,b in out[1:]:
        g=a-res[-1][1]
        if g>hole*med:
            k=max(1,round(g/med)); p=res[-1][1]
            for q in range(k): res.append((p+g*q/k,p+g*(q+1)/k))
        res.append((a,b))
    return res
def score(ts,truth,tol):
    e=[x for t in ts for x in t]
    return sum(1 for m in truth if any(abs(m-x)<=tol for x in e))
P=[0,0,0];F=[0,0,0]
for n in plates:
    sc=json.load(open(f'/tmp/box/{n}.json'))['truth']
    # truth marks are in 1280 frame; teeth borders too
    r=fit(T[n])
    a=(score(T[n],sc,12),score(T[n],sc,20)); b=(score(r,sc,12),score(r,sc,20))
    print(n,len(sc),'base',a,'fit',b,len(T[n]),'->',len(r))
    P[0]+=a[0];P[1]+=a[1];F[0]+=b[0];F[1]+=b[1]
print('pooled base',P,'fit',F)
