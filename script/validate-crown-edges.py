import json, numpy as np
from PIL import Image
from scipy import ndimage
from enamel_band import enamel_mask
truth=json.load(open('/tmp/plate-truth.json')); rep=json.load(open('/tmp/ten_plate_report.json'))
v5=json.load(open('/tmp/edges_v5.json')); eo=json.load(open('/tmp/edge_offsets.json'))

def red_excess_top(im,x0,x1,paper_top,h):
    a=np.asarray(im.convert('RGB')).astype(float)
    R,G,B=a[...,0],a[...,1],a[...,2]
    E=R-(G+B)/2.0; V=a.max(axis=2)
    y0=max(0,int(paper_top-0.25*h)); y1=min(E.shape[0],int(paper_top+0.6*h))
    cols=[]
    for cx in range(int(x0+0.15*(x1-x0)), int(x1-0.15*(x1-x0))):
        col=E[y0:y1,cx]; vv=V[y0:y1,cx]; run=0; found=None
        for i,v in enumerate(col):
            if v<25 and vv[i]>110:
                run+=1
                if run>=5: found=y0+i-run+1; break
            else: run=0
        if found is not None: cols.append(found)
    return (float(np.median(cols)) if len(cols)>=6 else None), len(cols)

# --- table 1: component bottom vs his red centreline on the three control plates
print('BOTTOM: component bottom vs his red incisal ink (positive = our edge below his red)')
for p in ['c4278a6f','ex5x','ex6x','36e79a73','ec39b78c']:
    im=Image.open('/downloads/'+truth[p]['photo']).convert('RGB')
    rows=sorted(rep[p]['rows'],key=lambda r:r['x0'])
    per=v5[p]['per']; mmpp=v5[p]['mmpp']
    red={t['x0']:t.get('red_y') for t in eo[p]['per']}
    d_old=[]; d_new=[]
    for r,t in zip(rows,per):
        ry=red.get(r['x0'])
        if ry is None or t['comp_bottom'] is None: continue
        d_old.append((t['old_bottom']-ry)*mmpp); d_new.append((t['comp_bottom']-ry)*mmpp)
    f=lambda a: 'n/a' if not a else 'n=%d med %+.2f mm (range %+.2f..%+.2f)'%(len(a),np.median(a),min(a),max(a))
    print(f'  {p:9} old {f(d_old)}   component {f(d_new)}')

# --- table 2: red-excess top vs his pink scalloped stroke on 23d3965c
p='23d3965c'; _cg=json.load(open('/tmp/cyan_gate.json'))[p]; im=Image.open('/downloads/'+_cg['photo']).convert('RGB')
a=np.asarray(im).astype(int); R,G,B=a[...,0],a[...,1],a[...,2]
pink=(R>140)&(B>90)&(G<130)&((R-G)>50)&((B-G)>10)
print('\nTOP: red-excess top vs his pink free-gingival-margin stroke on',p,' pink px',int(pink.sum()))
cg=_cg
spans=[(t['x0'],t['x1']) for t in cg['teeth']]
gaps=[]
for (x0,x1) in spans:
    ys,xs=np.where(pink[:,x0:x1])
    pink_y=float(np.median(ys)) if len(ys)>20 else None
    # paper-anchored top is unknown here; use the span's own height from cyan_gate
    t=[q for q in cg['teeth'] if q['x0']==x0][0]
    top=red_excess_top(im,x0,x1,t['band_top'],max(20,t['band_h']))[0]
    mmpp=cg['mm_per_px_from_central']
    gap=None if (top is None or pink_y is None) else top-pink_y
    print(f'  span {x0}-{x1}: pink_y {pink_y}  red_excess_top {top}  gap {"n/a" if gap is None else "%+.0f px / %+.2f mm"%(gap,gap*mmpp)}')
    if gap is not None: gaps.append(gap*mmpp)
print('  summary:', 'n/a' if not gaps else 'n=%d med %+.2f mm range %+.2f..%+.2f'%(len(gaps),np.median(gaps),min(gaps),max(gaps)))
