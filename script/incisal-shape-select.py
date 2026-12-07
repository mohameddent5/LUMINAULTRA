#!/usr/bin/env python3
"""PROTOTYPE: contact selection under the broad-peak interval shape, with the per-side dip ratio.

Constraints: every interval is a tooth width (0.55 to 1.15 of the median crown); the two middle intervals within 30 per
cent of each other; the middle pair not smaller than the outer pair; symmetry about the anchored midline. The two middle
intervals are the central pair and the outer two are the lateral intervals, because with five contacts on six teeth the
canine's width never appears as an interval.

  frame  contacts chosen              intervals           dip left / right   dist to drawn contacts
  new1   751 920 1170 1371 1522       169 250 201 151     0.75 / 0.67         41 23 51 123 28 px
  p333   288 337 395 453 494           49  58  58  41     0.84 / 0.71         36  2 56  1 37 px
  out1   no admissible five at these bounds

THE CAUTION THIS FILE EXISTS TO RECORD: on new1 the dip ratio sits inside the published 0.72 +- 0.06 while the contacts are
wrong by 23 to 51 px. The ratio is shape and scale insensitive, so it can land in the band on a contact set in the wrong
place. It is a necessary check, not a gate; the gate is agreement of contact positions between the two signals, with the
drawn contacts as truth where they exist.

Also measured here: on the seam trace the notch prominence is shallow - at a 2 px floor no frame yields five candidates, so
the incisal notches are 1 to 2 px deep in the trace and the brightness signal carries most of the discriminative
information where the height signal is nearly flat.
"""
import numpy as np, itertools
from scipy import ndimage as ndi
from scipy.signal import find_peaks
exec(open('/tmp/seam3.py').read().split("for tag in ['new1'")[0])

def run(tag,prom,frac):
    X,Y,crown,cxs,V=seam(tag)
    drawn=[(cxs[i]+cxs[i+1])/2 for i in range(len(cxs)-1)]
    mid=(drawn[1]+drawn[2])/2
    ys=ndi.uniform_filter1d(Y,7)
    peaks,props=find_peaks(-ys,prominence=prom,distance=max(6,int(frac*crown)))
    cands=[(float(X[p]),float(props['prominences'][i])) for i,p in enumerate(peaks)]
    if len(cands)<5: return tag,len(cands),None,None,drawn
    dep=np.array([c[1] for c in cands]); dn=(dep-dep.min())/(np.ptp(dep)+1e-9)
    xs=[c[0] for c in cands]; scored=[]
    for comb in itertools.combinations(range(len(cands)),5):
        x=[xs[i] for i in comb]; dd=[x[1]-x[0],x[2]-x[1],x[3]-x[2],x[4]-x[3]]
        # every interval is a tooth width: between a lateral and a central, i.e. 0.6 to 1.1 of the median crown
        if min(dd)<0.55*crown or max(dd)>1.15*crown: continue
        if abs(dd[1]-dd[2])>0.30*max(dd[1],dd[2]): continue
        # broad peak over the two middle intervals, falling at both ends
        if not (min(dd[1],dd[2])>=max(dd[0],dd[3])*0.95): continue
        asym=abs((x[0]+x[4])/2-mid)/crown+abs((x[1]+x[3])/2-mid)/crown
        scored.append((dn[list(comb)].mean()-0.5*asym,comb,x,dd))
    if not scored: return tag,len(cands),None,None,drawn
    scored.sort(key=lambda r:-r[0])
    top=scored[0]; second=next((b for b in scored[1:] if set(b[1])!=set(top[1])),None)
    return tag,len(cands),top,second,drawn

for prom in (1.0,1.5):
    print(f'--- prominence {prom}')
    for tag in ['new1','p333','out1']:
        tag,n,top,second,drawn=run(tag,prom,0.18)
        if not top: print(f'  {tag:5s} {n} candidates, no admissible five'); continue
        s,comb,x,dd=top; mid=(dd[1]+dd[2])/2
        print(f'  {tag:5s} {n} cand  contacts {[round(v) for v in x]} intervals {[round(v) for v in dd]}')
        print(f'        dip left {dd[0]/mid:.2f} right {dd[3]/mid:.2f}  (0.72+-0.06)  dist-to-drawn {[round(min(abs(v-q) for q in drawn)) for v in x]}')
        if second: print(f'        margin {(s-second[0])/abs(s)*100:.1f}%')
