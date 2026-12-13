"""Registration v4.
Mouth located by mediapipe FaceLandmarker when a face is present, else by
colour. Teeth segmented by Otsu on luminance inside the mouth box with a
saturation ceiling. Contacts fused from three signals. FDI numbered outward
from the midline. Ratio geometry is scale free; millimetres need an anchor.
"""
import os, sys, json, warnings
warnings.filterwarnings('ignore')

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import (binary_opening, binary_closing,
                           label, gaussian_filter1d, maximum_filter1d, sobel)

_LM = None
def face_landmarker():
    global _LM
    if _LM is not None: return _LM
    from mediapipe.tasks import python as pyml
    from mediapipe.tasks.python import vision
    base = pyml.BaseOptions(model_asset_path='/tmp/flm.task')
    opts = vision.FaceLandmarkerOptions(base_options=base, num_faces=1,
                                        output_face_blendshapes=False)
    _LM = vision.FaceLandmarker.create_from_options(opts)
    return _LM

LIP = dict(upper=[61,185,40,39,37,0,267,269,270,409,291,78,80,81,82,13,312,311,310,308],
           lower=[61,146,91,181,84,17,314,405,321,375,291,95,88,178,87,14,317,402,318,324])

def mouth_box_face(im, path):
    import mediapipe as mp
    try:
        img = mp.Image.create_from_file(path)
    except Exception:
        return None
    r = face_landmarker().detect(img)
    if not r.face_landmarks: return None
    pts = r.face_landmarks[0]
    W, H = im.size
    xs, ys = [], []
    for i in LIP['upper'] + LIP['lower']:
        xs.append(pts[i].x * W); ys.append(pts[i].y * H)
    x0, x1 = min(xs), max(xs); y0, y1 = min(ys), max(ys)
    dx = 0.55*(x1-x0); dy = 0.85*(y1-y0)
    return (int(max(0,x0-dx)), int(max(0,y0-dy)), int(min(W,x1+dx)), int(min(H,y1+dy)))

def mouth_box_colour(im):
    a = np.asarray(im).astype(np.float32)
    R,G,B = a[:,:,0],a[:,:,1],a[:,:,2]
    mx,mn = a.max(2),a.min(2); sat = (mx-mn)/(mx+1e-6); lum = a.mean(2)
    cand = (lum > 135) & (sat < 0.40) & ((B - R) < 25)
    H,W = cand.shape
    m = binary_closing(binary_opening(cand, np.ones((3,3))), np.ones((9,9)))
    lab,n = label(m)
    best, sc = None, 0
    for i in range(1,n+1):
        sel = lab==i; s=int(sel.sum())
        if s < 200: continue
        ys,xs = np.nonzero(sel)
        w = xs.max()-xs.min()+1; h = ys.max()-ys.min()+1
        if w/h < 1.4: continue
        if ys.mean() < H*0.25 or ys.mean() > H*0.92: continue
        v = s*(w/W)
        if v > sc: best, sc = (int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())), v
    return best

def otsu(v):
    h,_ = np.histogram(v, bins=64, range=(0,255))
    p = h/h.sum(); w = np.cumsum(p); mu = np.cumsum(p*np.arange(64))
    mt = mu[-1]
    sb = (mt*w - mu)**2/(w*(1-w)+1e-9)
    return int(np.argmax(sb)*(255/63))

def teeth_in_box(im, box):
    x0,y0,x1,y1 = box
    a = np.asarray(im).astype(np.float32)
    lum = a.mean(2)
    mx,mn = a.max(2),a.min(2); sat = (mx-mn)/(mx+1e-6)
    sub = lum[y0:y1, x0:x1]
    t = max(otsu(sub), 150)
    m = (sub > t) & (sat[y0:y1,x0:x1] < 0.42)
    m = binary_closing(binary_opening(m, np.ones((3,3))), np.ones((7,7)))
    lab,n = label(m)
    if n==0: return None
    best, sc, bb = None, 0, None
    for i in range(1,n+1):
        sel = lab==i; s=int(sel.sum())
        if s < 80: continue
        ys,xs = np.nonzero(sel)
        w = xs.max()-xs.min()+1
        v = s*(w/max(1,sub.shape[1]))
        if v > sc: best, sc, bb = sel, v, (xs.min(),xs.max())
    if best is None: return None
    ax0,ax1 = bb
    out = best.copy()
    for i in range(1,n+1):
        sel = lab==i
        if sel.sum() < 80: continue
        ys,xs = np.nonzero(sel)
        ov = max(0, min(ax1,xs.max()) - max(ax0,xs.min()) + 1)
        if ov > 0.5*(xs.max()-xs.min()+1):
            out |= sel
            ax0 = min(ax0, xs.min()); ax1 = max(ax1, xs.max())
    return out, t

def pick_upper_band(m):
    rows = m.sum(1)
    on = rows > max(4, 0.02*rows.max())
    runs = []; s = None
    for i,v in enumerate(on):
        if v and s is None: s = i
        if not v and s is not None: runs.append((s,i)); s = None
    if s is not None: runs.append((s,len(on)))
    runs = [r for r in runs if r[1]-r[0] > 4]
    if len(runs) <= 1: return m
    # keep the band carrying the most tooth pixels, not the topmost sliver
    a,b = max(runs, key=lambda r: int(m[r[0]:r[1]].sum()))
    keep = np.zeros_like(m); keep[max(0,a-1):min(m.shape[0],b+2)] = True
    return m & keep

def zs(v):
    v=np.asarray(v,float); s=v.std()
    return (v-v.mean())/(s if s>1e-6 else 1.0)

def analyse(path):
    im = Image.open(path).convert('RGB')
    W,H = im.size
    box = mouth_box_face(im, path) or mouth_box_colour(im)
    if box is None: return None
    got = teeth_in_box(im, box)
    if got is None: return None
    m0,t = got
    bx0,by0 = box[0],box[1]
    full = np.zeros((H,W),bool); full[by0:by0+m0.shape[0], bx0:bx0+m0.shape[1]] = m0
    full = pick_upper_band(full)
    ys,xs = np.nonzero(full)
    if xs.size < 100: return None
    x0,x1,y0,y1 = int(xs.min()),int(xs.max()),int(ys.min()),int(ys.max())

    top=np.full(W,np.nan); bot=np.full(W,np.nan)
    for x in range(x0,x1+1):
        col=np.nonzero(full[:,x])[0]
        if col.size<5: continue
        runs=np.split(col,np.nonzero(np.diff(col)>4)[0]+1)
        r=max(runs,key=len)
        if len(r)<5: continue
        top[x],bot[x]=r[0],r[-1]
    ok=np.isfinite(top)&np.isfinite(bot)
    if ok.sum()<25: return None
    xo=np.arange(W)[ok]
    topf=gaussian_filter1d(np.interp(np.arange(W),xo,top[ok]),3)
    botf=gaussian_filter1d(np.interp(np.arange(W),xo,bot[ok]),3)
    hgt=botf-topf

    lum=np.asarray(im.convert('L')).astype(np.float32)
    gx=np.abs(sobel(lum,axis=1))
    prof=np.zeros(W); edge=np.zeros(W)
    for x in range(x0,x1+1):
        a,b=int(topf[x])+4,int(botf[x])-4
        if b-a>=8:
            prof[x]=lum[a:b,x].mean(); edge[x]=gx[a:b,x].mean()
    valid=np.zeros(W,bool); valid[x0:x1+1]=True; valid&=prof>0
    if valid.sum()<25: return None
    prof=np.where(valid,prof,np.median(prof[valid]))
    edge=np.where(valid,edge,np.median(edge[valid]))
    prof=gaussian_filter1d(prof,2); edge=gaussian_filter1d(edge,2); hgt=gaussian_filter1d(hgt,2)

    score=0.9*zs(-prof)+0.8*zs(edge)+0.9*zs(-hgt)
    score[~valid]=-9
    span=x1-x0+1
    win=max(7,int(span*0.014))
    peaks=(score==maximum_filter1d(score,win))&(score>0.30)&valid
    exp_w=span/6.5
    merged=[]
    for x in sorted(np.nonzero(peaks)[0],key=lambda v:-score[v]):
        if all(abs(x-y)>0.45*exp_w for y in merged): merged.append(int(x))
    vx=np.array(sorted(merged))
    return dict(file=os.path.basename(path), W=W,H=H, box=box, otsu=t,
                region=[x0,y0,x1,y1], valleys=[int(v) for v in vx],
                top=topf,bot=botf,score=score,im=im,mask=full,span=span)

def fdi_of(r):
    vx = np.array(r['valleys']); x0,y0,x1,y1 = r['region']
    if vx.size < 3: return []
    cx=(x0+x1)/2.0
    mid=int(vx[np.argmin(np.abs(vx-cx))])
    L=vx[vx<mid]; R=vx[vx>mid]
    if L.size==0 or R.size==0: return []
    out=[(11,int(L[-1]),mid),(21,mid,int(R[0]))]
    for i,(a,b) in enumerate(zip(L[::-1][1:],L[::-1][:-1])): out.append((12+i,int(b),int(a)))
    for i,(a,b) in enumerate(zip(R[:-1],R[1:])): out.append((22+i,int(a),int(b)))
    res=[]
    for k,a,b in out:
        if b-a<4: continue
        ya=np.median(r['top'][a:b+1]); yb=np.median(r['bot'][a:b+1])
        if not(np.isfinite(ya) and np.isfinite(yb)): continue
        res.append(dict(fdi=k,x0=a,x1=b,w=round(b-a,1),h=round(float(yb-ya),1),
                        ratio=round((b-a)/max(1.0,float(yb-ya)),3)))
    return sorted(res,key=lambda d:d['fdi'])

def overlay(r,out):
    im=r['im'].copy(); d=ImageDraw.Draw(im)
    x0,y0,x1,y1=r['region']
    for x in range(x0,x1+1):
        d.point((x,int(r['top'][x])),fill=(0,220,255))
        d.point((x,int(r['bot'][x])),fill=(255,210,0))
    for v in r['valleys']:
        d.line([(v,r['top'][v]),(v,r['bot'][v])],fill=(0,255,90),width=2)
    for t in fdi_of(r):
        cx=(t['x0']+t['x1'])//2; cy=int((r['top'][cx]+r['bot'][cx])/2)
        d.text((cx-7,cy-6),str(t['fdi']),fill=(255,0,120))
    im.save(out)

if __name__=='__main__':
    rows=[]
    for f in sys.argv[1:]:
        r=analyse(f)
        if r is None:
            print(f'{os.path.basename(f):24s} FAIL'); continue
        ts=fdi_of(r)
        print(f"{r['file']:24s} contacts={len(r['valleys']):2d} teeth={len(ts):2d} span={r['span']:4d} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in ts))
        overlay(r,'/tmp/o4_'+os.path.basename(f).replace('.jpg','.png'))
        rows.append(dict(file=r['file'], teeth=ts, valleys=r['valleys'], region=r['region']))
    json.dump(rows,open('/tmp/reg4.json','w'),indent=1)
    print('ok',len(rows),'of',len(sys.argv)-1)
