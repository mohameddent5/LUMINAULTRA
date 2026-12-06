"""WIP. His own per-tooth contour on 23d3965c, closed from two of his four strokes.

cervical = his cyan arc (one per tooth), incisal = his red stroke (one per tooth).
The sides are straight lines from the cervical arc ends out to the incisal stroke ends,
which is the flare his reference shows (wider at the contact, narrower at the cervix).
His blue/black wall curvature is NOT used yet, and no measurement is made here: this is
his drawing reproduced, and it becomes the reference the measured route is scored against.
"""
import numpy as np, json, sys
from PIL import Image, ImageDraw
from scipy import ndimage

PLATE=sys.argv[1] if len(sys.argv)>1 else '23d3965c'
G=json.load(open('/tmp/cyan_gate.json'))[PLATE]
MMPX=float(G['mm_per_px_from_central']); photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
red =(R>150)&(Gc<60)&(B<60)&(sat>0.55)

def comps(m,minpx,dil=5):
    lab,_=ndimage.label(ndimage.binary_dilation(m,np.ones((dil,dil))))
    out=[]
    for i,sl in enumerate(ndimage.find_objects(lab),1):
        n=int((lab[sl]==i).sum())
        if n<minpx: continue
        out.append(dict(sl=sl,n=n,w=sl[1].stop-sl[1].start,h=sl[0].stop-sl[0].start))
    return lab,out

labc,arcs=comps(cyan,150)
arcs=[c for c in arcs if c['w']>=35]
for c in arcs:
    sl=c['sl']; ids=np.unique(labc[sl]); ids=ids[ids>0]
    m=np.isin(labc[sl],ids)&cyan[sl]
    ys,xs=np.where(m)
    c['px']=(xs+sl[1].start, ys+sl[0].start); c['yc']=float(np.median(ys)+sl[0].start)
_,reds=comps(red,90)
reds=[r for r in reds if r['w']>=20 and r['h']<=45 and r['w']>=1.8*r['h']]
canvas=im.copy(); d=ImageDraw.Draw(canvas)
rows=[]; bad=[]
for c in sorted(arcs,key=lambda c:(c['yc']>480, c['px'][0].min())):
    arch='upper' if c['yc']<480 else 'lower'
    x0,x1=int(c['px'][0].min()), int(c['px'][0].max())
    cols=np.arange(x0,x1+1)
    cerv=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        sel=c['px'][1][c['px'][0]==x]
        if len(sel): cerv[j]=np.median(sel)
    ok=~np.isnan(cerv)
    if ok.sum()<0.5*len(cols): bad.append((arch,x0,x1,'cyan arc sparse')); continue
    cerv=np.interp(cols,cols[ok],cerv[ok])
    k=7;pad=3
    cerv=np.array([np.median(np.pad(cerv,(pad,pad),mode='edge')[j:j+k]) for j in range(len(cerv))])
    cymed=float(np.median(cerv))
    # his red incisal stroke for this tooth: the one overlapping this span
    cand=[r for r in reds if r['sl'][1].stop> x0+5 and r['sl'][1].start< x1-5
          and (((r['sl'][0].start+r['sl'][0].stop)/2-cymed>5) if arch=='upper'
               else (cymed-(r['sl'][0].start+r['sl'][0].stop)/2>5))
          and abs((r['sl'][0].start+r['sl'][0].stop)//2-cymed)<200]
    if not cand: bad.append((arch,x0,x1,'no red incisal stroke')); continue
    r=min(cand,key=lambda r:-min(r['sl'][1].stop,x1)+max(r['sl'][1].start,x0))
    ys,xs=np.where(red[r['sl']]); ys=ys+r['sl'][0].start; xs=xs+r['sl'][1].start
    m=(xs>=x0)&(xs<=x1)
    if m.sum()<10: bad.append((arch,x0,x1,'red stroke outside span')); continue
    inc=np.full(len(cols),np.nan)
    for x in np.unique(xs[m]):
        v=ys[m][xs[m]==x]
        inc[x-x0]=float(v.max() if arch=='upper' else v.min())
    oki=~np.isnan(inc)
    if oki.sum()<0.3*len(cols): bad.append((arch,x0,x1,'incisal stroke sparse')); continue
    inc=np.interp(cols,cols[oki],inc[oki])
    inc=np.array([np.median(np.pad(inc,(pad,pad),mode='edge')[j:j+k]) for j in range(len(inc))])
    top=[(int(cols[j]),int(round(cerv[j]))) for j in range(len(cols))]
    bot=[(int(cols[j]),int(round(inc[j]))) for j in range(len(cols))]
    poly=top+bot[::-1]
    d.line(poly+[poly[0]],fill=(255,255,255),width=2)
    d.ellipse([top[0][0]-3,top[0][1]-3,top[0][0]+3,top[0][1]+3],fill=(0,255,120))
    d.ellipse([top[-1][0]-3,top[-1][1]-3,top[-1][0]+3,top[-1][1]+3],fill=(0,255,120))
    rows.append(dict(arch=arch,x0=x0,x1=x1,w_mm=round((x1-x0)*MMPX,1),
                     h_mm=round(abs(float(np.median(inc))-cymed)*MMPX,1),
                     cerv_cols=int(ok.sum()),inc_cols=int(oki.sum()),cols=len(cols)))
print(f'{PLATE}: {len(rows)} closed ink contours ({sum(1 for r in rows if r["arch"]=="upper")} upper, '
      f'{sum(1 for r in rows if r["arch"]=="lower")} lower); {len(bad)} arcs not closed')
for r in sorted(rows,key=lambda r:(r['arch'],r['x0'])):
    print(f"  {r['arch']:5s} x{r['x0']:4d}-{r['x1']:4d}  w {r['w_mm']:4.1f}  h {r['h_mm']:4.1f} mm  "
          f"cervical {r['cerv_cols']}/{r['cols']} incisal {r['inc_cols']}/{r['cols']}")
for b in bad: print('  not closed',b)
json.dump(dict(plate=PLATE,rows=rows,bad=bad),open(f'/tmp/ink-{PLATE}.json','w'),indent=1)
canvas.save(f'/downloads/ink-{PLATE}.png')
print('wrote /downloads/ink-%s.png'%PLATE)
