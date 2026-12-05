import json,glob,os,sys
# Same-harness vote: finder edges (reg_find) against detector edges (reg_detK), both from the app eval harness.
def load(tag):
    d={}
    for f in glob.glob(f'/tmp/reg_{tag}/*.json'):
        n=os.path.basename(f)[:-5]; d[n]=sorted(json.load(open(f)).get('borders') or [])
    return d
F=load('find'); D=load('detK')
TR={n:json.load(open(f'/tmp/box/{n}.json'))['truth'] for n in D}
def per(xs,n):
    T=TR[n]; return (sum(1 for m in T if any(abs(m-x)<=12 for x in xs)), sum(1 for m in T if any(abs(m-x)<=20 for x in xs)), sum(1 for x in xs if not any(abs(m-x)<=20 for m in T)))
def tot(E):
    a=b=c=0
    for n,xs in E.items():
        p=per(xs,n); a+=p[0]; b+=p[1]; c+=p[2]
    return f"{a}/{b}/{c}"
def merge(a,b,W):
    out=list(a)
    for x in b:
        if not any(abs(x-y)<=W for y in out): out.append(x)
    return sorted(out)
print('finder only  ',tot(F)); print('detector only',tot(D))
Wgrid=(2,4,6,8,12)
for W in Wgrid: print(f'union W={W}',tot({n:merge(D[n],F[n],W) for n in D}))
lopo=0
for n in D:
    others=[m for m in D if m!=n]
    bw=max(Wgrid,key=lambda w: sum(per(merge(D[m],F[m],w),m)[0] for m in others))
    lopo+=per(merge(D[n],F[n],bw),n)[0]
print('LOPO hits over W',lopo)
for S in (8,12,16,20):
    E={n:sorted(set([x for x in D[n] if any(abs(x-y)<=S for y in F[n])]+[x for x in F[n] if any(abs(x-y)<=S for y in D[n])])) for n in D}
    print(f'support S={S}',tot(E))
