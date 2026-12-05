import sys,json; sys.path.insert(0,'/tmp')
import ysel as y, dpsim as d
from ultralytics import YOLO
m=YOLO('/home/sandbox/models/tfv3/epoch3.pt')
confs=[0.4,0.45,0.5,0.55,0.6,0.65,0.7]
tab={}
for n in d.plates:
    T=json.load(open(f'/tmp/box/{n}.json'))['truth']
    for c in confs:
        D=y.f_dup(y.dets(m,n,512,conf=c)); D=y.f_row(D)
        if D:
            ws=sorted(t['b'][2]-t['b'][0] for t in D); mw=ws[len(ws)//2]
            D=[t for t in D if t['b'][2]-t['b'][0]>=0.5*mw]
        xs=y.edges_raw(D); tab[(n,c)]=(y.score(xs,T,12),y.score(xs,T,20),y.false(xs,T),len(T))
pl=d.plates
tot=[0,0,0,0]; picks=[]
for n in pl:
    others=[p for p in pl if p!=n]
    best=max(confs,key=lambda c: sum(tab[(p,c)][0] for p in others))
    a,b,f,t=tab[(n,best)]; tot[0]+=a;tot[1]+=b;tot[2]+=f;tot[3]+=t; picks.append(f"{n}@{best}:{a}/{b}/{f}")
print('LOPO conf:',f"{tot[0]}/{tot[1]}/{tot[2]} of {tot[3]}"); print(' '.join(picks))
best_all=max(confs,key=lambda c: sum(tab[(p,c)][0] for p in pl))
print('tuned conf',best_all,f"{sum(tab[(p,best_all)][0] for p in pl)}/{sum(tab[(p,best_all)][1] for p in pl)}/{sum(tab[(p,best_all)][2] for p in pl)}")
