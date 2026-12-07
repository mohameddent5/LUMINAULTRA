#!/usr/bin/env python3
"""Prototype: crop to the mouth, then read the tooth band at full resolution with no hand-tuned constants.

Status: NOT converged, not wired into the chain. The lip gate finds a sensible mouth box on every frame tested, and
reading the inferior boundary at full resolution off the page's quarter-resolution mask is clearly right (on
image-44297b43 the boundary lands on the incisal edges across the whole arch). The enamel/skin split by two clusters in
(saturation, R-G) over the top luminance decile is the part that is not right yet: on every frame the "enamel" cluster
comes out as the bright highlights of the teeth rather than the whole crown, so the band is a fraction of its true width
(central 15 to 70 px against 40 to 292 px true) and the fitted slope is wrong on the tilted frames (image-44297b43 reads
-32 deg against a true -8). Next step is to grow the enamel cluster by region growing from the cluster core into
neighbouring bright, low-saturation pixels rather than taking the cluster itself.
"""
import numpy as np, sys
from PIL import Image, ImageOps, ImageDraw
from scipy import ndimage as ndi

def two_means(X, iters=25):
    # deterministic seeding: the two points furthest apart along the first principal axis
    Xc = X - X.mean(0)
    u,s,vt = np.linalg.svd(Xc, full_matrices=False)
    p = Xc @ vt[0]
    c = np.stack([X[p.argmin()], X[p.argmax()]])
    for _ in range(iters):
        d = ((X[:,None,:]-c[None,:,:])**2).sum(2)
        lab = d.argmin(1)
        for k in range(2):
            if (lab==k).any(): c[k] = X[lab==k].mean(0)
    return lab, c

def run(path,out,min_central=80):
    im=ImageOps.exif_transpose(Image.open(path)).convert('RGB'); W,H=im.size
    a=np.asarray(im).astype(np.float32); R,G,B=a[...,0],a[...,1],a[...,2]
    V=a.max(2); mn=a.min(2); S=(V-mn)/np.maximum(V,1)*255
    lip=np.zeros((H,W),bool); lip[int(0.15*H):]=True
    lip&=(R-G>38)&(R>80)&(R-B>18)
    lip=ndi.binary_closing(ndi.binary_opening(lip,np.ones((5,5))),np.ones((15,15)))
    lab,n=ndi.label(lip)
    if n==0: return {'err':'no lip'}
    sizes=ndi.sum(lip,lab,range(1,n+1)); k=int(np.argmax(sizes))+1
    ys,xs=np.where(lab==k); lx0,lx1,ly0,ly1=xs.min(),xs.max(),ys.min(),ys.max()
    sub=np.zeros((H,W),bool); sub[ly0:ly1+1,lx0:lx1+1]=True
    bright=sub&(V>=np.percentile(V[sub],90))
    feats=np.stack([S[bright],(R-G)[bright]],1)
    lab2,c=two_means(feats)
    # enamel: the cluster with the lower mean saturation
    en=0 if c[0,0]<=c[1,0] else 1
    m=np.zeros((H,W),bool); idx=np.where(bright); m[idx[0][lab2==en],idx[1][lab2==en]]=True
    m=ndi.binary_closing(ndi.binary_opening(m,np.ones((3,3))),np.ones((9,9)))
    l3,n3=ndi.label(m)
    if n3==0: return {'err':'no enamel cluster'}
    s3=ndi.sum(m,l3,range(1,n3+1)); m=(l3==int(np.argmax(s3))+1)
    ys,xs=np.where(m); bx0,bx1,by0,by1=xs.min(),xs.max(),ys.min(),ys.max()
    bw,bh=bx1-bx0+1,by1-by0+1
    scale=max(1.0,min_central/(bw/8.0))
    mx,my=int(0.30*bw),int(0.55*bh)
    cx0,cy0=max(0,bx0-mx),max(0,by0-my); cx1,cy1=min(W,bx1+mx),min(H,by1+my)
    crop=im.crop((cx0,cy0,cx1,cy1))
    if scale>1: crop=crop.resize((int(crop.width*scale),int(crop.height*scale)),Image.LANCZOS)
    ca=np.asarray(crop).astype(np.float32); cR,cG,cB=ca[...,0],ca[...,1],ca[...,2]
    cV=ca.max(2); cmn=ca.min(2); cS=(cV-cmn)/np.maximum(cV,1)*255
    cb=cV>=np.percentile(cV,90)
    f2=np.stack([cS[cb],(cR-cG)[cb]],1)
    l4,c4=two_means(f2)
    en4=0 if c4[0,0]<=c4[1,0] else 1
    cm=np.zeros(cV.shape,bool); i4=np.where(cb); cm[i4[0][l4==en4],i4[1][l4==en4]]=True
    cm=ndi.binary_closing(ndi.binary_opening(cm,np.ones((3,3))),np.ones((9,9)))
    l5,n5=ndi.label(cm)
    if n5:
        s5=ndi.sum(cm,l5,range(1,n5+1)); cm=(l5==int(np.argmax(s5))+1)
    pts=[]
    for x in range(cm.shape[1]):
        col=np.nonzero(cm[:,x])[0]
        if len(col): pts.append((x,col.max()))
    d=ImageDraw.Draw(crop)
    for x,y in pts: d.line([x,y,x,y+5],fill=(255,0,255))
    slope=None
    if len(pts)>10:
        X=np.array([p[0] for p in pts]); Y=np.array([p[1] for p in pts])
        A=np.polyfit(X,Y,1); slope=float(np.degrees(np.arctan(A[0])))
        d.line([(X.min(),np.polyval(A,X.min())),(X.max(),np.polyval(A,X.max()))],fill=(0,255,0),width=3)
    crop.save(out)
    return dict(frame=(W,H),lip=(int(lx0),int(lx1),int(ly0),int(ly1)),band=(int(bx0),int(bx1),int(by0),int(by1)),
                bandW=int(bw),bandH=int(bh),centralPx=round(bw/8,1),scale=round(scale,2),crop=crop.size,
                slopeDeg=round(slope,1) if slope is not None else None,cols=len(pts),
                clusters=[[round(float(c4[0,0]),1),round(float(c4[0,1]),1),int((l4==0).sum())],[round(float(c4[1,0]),1),round(float(c4[1,1]),1),int((l4==1).sum())]])

frames=[('new1','/downloads/20261207_060817-6bb20e31.jpg'),('out1','/downloads/image-b073d815.jpg'),
        ('p333','/downloads/image-333f1ae5.jpg'),('lab5','/downloads/image-6314925c.jpg'),
        ('lab6','/downloads/image-44297b43.jpg'),('ob1','/downloads/image-0621ea73.jpg'),
        ('face2','/downloads/image-1e006c25.jpg')]
for tag,p in frames:
    try: print(tag, run(p,f'/downloads/band3-{tag}.png'))
    except Exception as e: print(tag,'ERR',e)
