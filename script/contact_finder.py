"""Interproximal contact finder on a clean photograph. No ink input of any kind.

Signal: inside the crown band, an interproximal contact is a narrow vertical crease, so the
column brightness dips below its own wide neighbourhood and the enamel is thin there. Both
are measured against the plate's own photometry; nothing is absolute.

Truth for validation: his blue (mesial) and black (distal) wall strokes clustered into one
contact per pair. His strokes are incomplete by nature, so a contact the finder reports with
no stroke beside it is recorded as unconfirmed, never as an error.
"""
import numpy as np, json, os, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
import cv2

rep=json.load(open('/tmp/ten_plate_report.json')); truth=json.load(open('/tmp/plate-truth.json'))
G=json.load(open('/tmp/cyan_gate.json'))
def photo_for(p):
    tr=truth.get(p) or {}
    return tr.get('photo') or ('image-%s.jpg'%p)
def ink_masks(a):
    R,Gc,B=a[...,0],a[...,1],a[...,2]
    mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
    cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
    blue=(B>110)&(B-R>55)&(B-Gc>35)&(R<130)
    red=(R>150)&(Gc<60)&(B<60)&(sat>0.55)
    dt=ndimage.distance_transform_edt(mx<95); lab,_=ndimage.label(mx<95)
    pen=np.zeros_like(mx<95)
    for i,sl in enumerate(ndimage.find_objects(lab),1):
        part=(lab[sl]==i); ar=int(part.sum())
        if ar<120: continue
        h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
        thick=2*float(dt[sl][part].max())
        if thick<=9 and max(h,w)/max(1,thick)>=4 and h>=1.2*w: pen[sl]|=part
    return cyan,blue,red,pen
def clean_image(im):
    a=np.asarray(im).astype(float)
    cyan,blue,red,pen=ink_masks(a); ink=(cyan|blue|red|pen).astype(np.uint8)
    inkd=cv2.dilate(ink,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
    return Image.fromarray(cv2.inpaint(np.ascontiguousarray(np.asarray(im)[:,:,::-1]),inkd,6,cv2.INPAINT_TELEA)[:,:,::-1]),a
def wall_contacts(a):
    cyan,blue,red,pen=ink_masks(a)
    wall=blue|pen
    l,_=ndimage.label(ndimage.binary_dilation(wall,np.ones((5,5))))
    out=[]
    for i,sl in enumerate(ndimage.find_objects(l),1):
        m=wall[sl]&(l[sl]==i); n=int(m.sum())
        if n<250: continue
        h=sl[0].stop-sl[0].start; w=sl[1].stop-sl[1].start
        if h<35 or w>60: continue
        if m.sum()/max(1,h)>8: continue
        ys,xs=np.where(m)
        out.append(dict(x=float(np.median(xs+sl[1].start)),y0=int(sl[0].start),y1=int(sl[0].stop)))
    out.sort(key=lambda c:c['x'])
    cl=[]
    for c in out:
        if cl and c['x']-cl[-1][-1]['x']<12: cl[-1].append(c)
        else: cl.append([c])
    return [dict(x=float(np.mean([c['x'] for c in g])),y0=int(np.median([c['y0'] for c in g])),
                 y1=int(np.median([c['y1'] for c in g]))) for g in cl]
def medf(v,k):
    p=k//2
    return np.array([np.median(np.pad(v,(p,p),mode='edge')[j:j+k]) for j in range(len(v))])
def find_contacts(im):
    W,H=im.size
    em=enamel_mask(im); gray=np.asarray(im.convert('L')).astype(float)
    frac=em.sum(axis=1)/float(W)
    rows=np.where(frac>=0.45)[0]
    if len(rows)<40: return dict(band=None,arches=[])
    top,bot=int(rows.min()),int(rows.max())
    # arches: a horizontal band with almost no enamel inside the crown band separates them
    inner=frac[top:bot+1]
    split=None
    if len(inner)>60:
        lo=top+int(0.30*len(inner)); hi=top+int(0.70*len(inner))
        y=int(np.argmin(frac[lo:hi]))+lo
        if frac[y]<0.25: split=y
    arches=[(top,split-4),(split+4,bot)] if split else [(top,bot)]
    res=[]
    for (r0,r1) in arches:
        if r1-r0<40: continue
        g=medf(gray[r0:r1+1].mean(axis=0),9)
        e=medf(em[r0:r1+1].sum(axis=0).astype(float),9)
        h=r1-r0
        bg=medf(g,61)
        dip=bg-g                                   # crease depth against its own neighbourhood
        cand=[]
        for x in range(10,len(g)-10):
            if dip[x]>=12 and dip[x]==dip[x-6:x+7].max():
                col=em[r0:r1+1,x]
                crease=float((~col).sum())/h
                if crease>=0.30: cand.append((x,float(dip[x]),crease,float(g[x])))
        cand.sort(key=lambda c:-c[1])
        kept=[]
        for c in cand:
            if all(abs(c[0]-k[0])>=25 for k in kept): kept.append(c)
        kept.sort()
        res.append(dict(y0=r0,y1=r1,contacts=[dict(x=c[0],dip=c[1],crease=c[2],gray=c[3]) for c in kept]))
    return dict(band=[top,bot],split=split,arches=res)

out=[]
for p in rep:
    path='/downloads/'+photo_for(p)
    if not os.path.exists(path): out.append(dict(plate=p,skip='no photo')); continue
    im=Image.open(path).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    t=wall_contacts(a)
    fc=find_contacts(clean)
    out.append(dict(plate=p,size=[W,H],truth=[round(c['x'],1) for c in t],
                    band=fc.get('band'),split=fc.get('split'),
                    found=[dict(arch=i,x=c['x'],dip=round(c['dip'],1),crease=round(c['crease'],2)) for i,ar in enumerate(fc['arches']) for c in ar['contacts']],
                    arches=[(ar['y0'],ar['y1']) for ar in fc['arches']]))
    print(p, fc.get('band'), 'split', fc.get('split'), 'truth', len(t), 'found', len(out[-1]['found']))
    print('   truth', [round(c['x']) for c in t])
    print('   found', [(d['x'],d['dip']) for d in out[-1]['found']])
json.dump(out,open('/tmp/contact_finder.json','w'),indent=1)
