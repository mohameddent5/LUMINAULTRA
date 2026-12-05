import json,glob,os,statistics
# Cap rule: detector teeth capped at span/median-width, ranked by detector conf, then finder edges fill only inside the kept span.
def load(tag):
    d={}
    for f in glob.glob(f'/tmp/reg_{tag}/*.json'):
        n=os.path.basename(f)[:-5]; d[n]=json.load(open(f))
    return d
F=load('find'); D=load('detM')
def rule(n,slack=1.0,dedupe=4.0):
    boxes=sorted(D[n]['boxes'],key=lambda b:b['x0'])
    if not boxes: return sorted(F[n]['borders'])
    med=statistics.median([b['x1']-b['x0'] for b in boxes])
    span=boxes[-1]['x1']-boxes[0]['x0']; expected=max(1,int(round(span/max(med,1)*slack)))
    if len(boxes)>expected:
        boxes=sorted(boxes,key=lambda b:-b.get('conf',1.0))[:expected]; boxes=sorted(boxes,key=lambda b:b['x0'])
    edges=[]
    for b in boxes: edges+=[b['x0'],b['x1']]
    lo,hi=min(edges),max(edges)
    for y in F[n]['borders']:
        if lo<=y<=hi and min(abs(y-e) for e in edges)>dedupe: edges.append(y)
    return sorted(edges)
a=b=c=0
for n in sorted(D):
    xs=rule(n); T=json.load(open(f'/tmp/box/{n}.json'))['truth']
    x=sum(1 for m in T if any(abs(m-v)<=12 for v in xs)); y=sum(1 for m in T if any(abs(m-v)<=20 for v in xs)); z=sum(1 for v in xs if not any(abs(m-v)<=20 for m in T))
    a+=x;b+=y;c+=z; print(n,f'{x}/{y}/{z}','edges',len(xs))
print('TOTAL',f'{a}/{b}/{c} of 94')
for s in (1.0,1.25,1.5):
    aa=bb=cc=0
    for n in D:
        xs=rule(n,s); T=json.load(open(f'/tmp/box/{n}.json'))['truth']
        aa+=sum(1 for m in T if any(abs(m-v)<=12 for v in xs)); bb+=sum(1 for m in T if any(abs(m-v)<=20 for v in xs)); cc+=sum(1 for v in xs if not any(abs(m-v)<=20 for m in T))
    print(f'slack {s}: {aa}/{bb}/{cc}')
