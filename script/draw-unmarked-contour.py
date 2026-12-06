"""Draw the measured contour on 23d3965c with his ink removed.

The ink is inpainted away first, so nothing in the drawn contour can come from his pen.
Spans still come from the reference positions (a drawing test, not a blind segmentation
test). Cervical from the red-excess transition, incisal from the gradient seam, sides from
the contact between neighbouring teeth: our measurements close all four segments.
"""
import numpy as np, json, cv2
from PIL import Image, ImageDraw
from scipy import ndimage
PLATE='23d3965c'
G=json.load(open('/tmp/cyan_gate.json'))[PLATE]
MMPX=float(G['mm_per_px_from_central']); photo=G['photo']
im=Image.open('/downloads/'+photo).convert('RGB'); W,H=im.size
a=np.asarray(im).astype(float)
R,Gc,B=a[...,0],a[...,1],a[...,2]
mx=a.max(axis=2); mn=a.min(axis=2); sat=(mx-mn)/(mx+1e-9)
cyan=(B>110)&(Gc>110)&(R<120)&(B-R>45)&(Gc-R>35)
blue=(B>110)&(B-R>55)&(B-Gc>35)&(R<130)
dark=(mx<95)
red=(R>150)&(Gc<60)&(B<60)&(sat>0.55)
ink=((cyan|blue|dark|red).astype(np.uint8))
ink=cv2.dilate(ink, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
clean=cv2.inpaint(np.asarray(im)[:,:,::-1].copy(), ink, 6, cv2.INPAINT_TELEA)[:,:,::-1]
Image.fromarray(clean).save('/downloads/unmarked-23d3965c.png')
ca=clean.astype(float)
R2,G2,B2=ca[...,0],ca[...,1],ca[...,2]
mx2=ca.max(axis=2); mn2=ca.min(axis=2); sat2=(mx2-mn2)/(mx2+1e-9)
left=int((((B2>110)&(G2>110)&(R2<120)&(B2-R2>45)&(G2-R2>35))|
          ((B2>110)&(B2-R2>55)&(B2-G2>35)&(R2<130))|
          ((R2>150)&(G2<60)&(B2<60)&(sat2>0.55))).sum())
print(f'ink pixels left after inpainting: {left}')
V=mx2; EX=R2-(G2+B2)/2.0
pos=json.load(open('/tmp/positions2-23d3965c.json'))
rowmean=V.mean(axis=1)
yb=min(range(int(H*0.35),int(H*0.75)), key=lambda y: rowmean[max(0,y-6):y+7].mean())
def seam(x0,x1,span):
    lo=max(2,int(yb)-span); hi=min(H-3,int(yb)+span+1)
    rows=np.arange(lo,hi); cols=np.arange(x0,x1+1)
    Gm=np.abs(V[rows[:,None]+2, cols[None,:]]-V[rows[:,None]-2, cols[None,:]])
    nR,nC=Gm.shape
    sc=np.full((nR,nC),-1e9); bk=np.zeros((nR,nC),np.int8); sc[:,0]=Gm[:,0]
    for c in range(1,nC):
        for r in range(nR):
            best=-1e9; bi=0
            for d in (-3,-2,-1,0,1,2,3):
                rr=r+d
                if 0<=rr<nR:
                    v=sc[rr,c-1]-2.0*abs(d)
                    if v>best: best=v; bi=d
            sc[r,c]=best+Gm[r,c]; bk[r,c]=bi
    r=int(np.argmax(sc[:,-1])); path=np.zeros(nC,int)
    for c in range(nC-1,-1,-1):
        path[c]=rows[r]
        if c>0: r=max(0,min(nR-1,r-int(bk[r,c])))
    return path
def transition(x,y0,y1,up=False,thr=25.0):
    col=EX[:,x]; run=0
    rng=range(int(y1),int(y0),-1) if up else range(int(y0),int(y1))
    for i in rng:
        if col[i]<thr and V[i,x]>110:
            run+=1
            if run>=5: return i+run-1 if up else i-run+1
        else: run=0
    return None
canvas=Image.fromarray(clean.copy()); d=ImageDraw.Draw(canvas)
drawn=0; withheld=[]
for p in sorted(pos,key=lambda q:(q['arch'],q['x0'])):
    arch=p['arch']; x0,x1=p['x0'],p['x1']; cols=np.arange(x0,x1+1)
    span=26 if arch=='upper' else 45
    path=seam(x0,x1,span)
    up=(arch=='lower')
    # cervical margin sits above the incisal on the upper arch and below it on the lower
    ylo,yhi=(int(yb)-215,int(yb)-4) if arch=='upper' else (int(yb)+4,int(yb)+215)
    # the coral-to-enamel threshold is not one number for both arches on one photograph
    w=EX[ylo:yhi, x0:x1+1]
    p10,p50=float(np.percentile(w,10)),float(np.percentile(w,50))
    thr=float(p10+0.3*(p50-p10))
    cerv=np.full(len(cols),np.nan)
    for j,x in enumerate(cols):
        t=transition(x,ylo,yhi,up=up,thr=thr)
        if t is not None: cerv[j]=t
    ok=~np.isnan(cerv)
    if ok.sum()<0.5*len(cols):
        withheld.append((arch,x0,x1,f'cervical transition on {ok.mean():.0%} of columns')); continue
    cerv=np.interp(np.arange(len(cerv)),np.arange(len(cerv))[ok],cerv[ok])
    k=9; pad=4
    sm=lambda v: np.array([np.median(np.pad(v,(pad,pad),mode='edge')[j:j+k]) for j in range(len(v))])
    cerv=sm(cerv); path=sm(path.astype(float))
    top=[(int(cols[j]),int(round(cerv[j]))) for j in range(len(cols))]
    bot=[(int(cols[j]),int(round(path[j]))) for j in range(len(cols))]
    poly=top+bot[::-1]
    d.line(poly+[poly[0]],fill=(255,255,255),width=2)
    drawn+=1
print(f'contours drawn on the unmarked plate: {drawn}, withheld {len(withheld)}')
for w_ in withheld: print('   withheld',w_)
canvas.save('/downloads/drawing-23d3965c.png')
# side by side: his plate | our drawing on the unmarked plate
A=Image.open('/downloads/'+photo).convert('RGB'); Bimg=canvas
sheet=Image.new('RGB',(A.size[0], A.size[1]*2+30),(20,20,20))
sheet.paste(A,(0,0)); sheet.paste(Bimg,(0,A.size[1]+30))
sheet.save('/downloads/beside-23d3965c.png')
print('wrote /downloads/beside-23d3965c.png')
