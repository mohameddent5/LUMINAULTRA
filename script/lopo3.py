"""Clean leave-one-plate-out on the contour chain. Spans from the contact finder, no ink.

Per plate: his ink is inpainted off. Spans come from the finder (validated separately against
his wall strokes). Then
  cervical  inner edge of the coral band (the gum), refined per column by the red-excess
            transition with a threshold fitted on the plate's own window
  incisal   the enamel component that carries the measured cervical point
Scored against the ink the chain never saw: his cyan cervical arc, his red incisal stroke.
"""
import numpy as np, json, os, sys
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import ink_masks, clean_image, find_contacts, photo_for, rep, G
import cv2

def otsu(w,lo,hi):
    w=w[np.isfinite(w)]
    if len(w)<50: return (lo+hi)/2.0
    hist,edges=np.histogram(w,bins=64); c=(edges[:-1]+edges[1:])/2.0
    best=-1; thr=float(np.median(w))
    for k in range(1,len(hist)-1):
        w0=hist[:k].sum(); w1=hist[k:].sum()
        if w0==0 or w1==0: continue
        m0=(hist[:k]*c[:k]).sum()/w0; m1=(hist[k:]*c[k:]).sum()/w1
        v=w0*w1*(m0-m1)**2
        if v>best: best=v; thr=float(c[k])
    return float(min(hi,max(lo,thr)))
def sm(v,k=7):
    p=k//2
    return np.array([np.median(np.pad(v,(p,p),mode='edge')[j:j+k]) for j in range(len(v))])
def runs(mask,minlen=8):
    out=[];s=None
    for i,v in enumerate(mask):
        if v and s is None: s=i
        elif not v and s is not None:
            if i-s>=minlen: out.append((s,i)); s=None
            else: s=None
    if s is not None and len(mask)-s>=minlen: out.append((s,len(mask)))
    return out
def transition(EX,V,x,y0,y1,thr,up):
    col=EX[:,x]; run=0
    rng=range(int(y1),int(y0),-1) if up else range(int(y0),int(y1))
    for i in rng:
        if 0<=i<len(col) and col[i]<thr and V[i,x]>110:
            run+=1
            if run>=5:
                prev=col[i+2:i+7] if up else col[max(0,i-run-6):i-run-2]
                if len(prev) and np.median(prev)>thr+8: return i+run-1 if up else i-run+1
                run=0
        else: run=0
    return None
def scale_from(spans):
    w=np.array(sorted(spans,reverse=True),float)
    if len(w)<2: return 0.052
    cls=[1,1,2,2,3,3,3,3,3,3]
    return float(np.median([CROWN_MM[cls[min(i,len(cls)-1)]][2]/s for i,s in enumerate(w)]))
rows_out=[]
for p in rep:
    path='/downloads/'+photo_for(p); 
    if not os.path.exists(path): rows_out.append(dict(plate=p,skip='no photo')); continue
    im=Image.open(path).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a)
    ca=np.asarray(clean).astype(float)
    R2,G2,B2=ca[...,0],ca[...,1],ca[...,2]
    mx2=ca.max(axis=2); mn2=ca.min(axis=2); sat2=(mx2-mn2)/(mx2+1e-9)
    resid=int((((B2>110)&(G2>110)&(R2<120)&(B2-R2>45)&(G2-R2>35))|
               ((B2>110)&(B2-R2>55)&(B2-G2>35)&(R2<130))|
               ((R2>150)&(G2<60)&(B2<60)&(sat2>0.55))).sum())
    EX=R2-(G2+B2)/2.0; V=mx2
    em=enamel_mask(clean); lab,_=ndimage.label(em)
    fc=find_contacts(clean)
    allx=sorted([c['x'] for ar in fc['arches'] for c in ar['contacts']])
    spans=[(int(allx[i]),int(allx[i+1])) for i in range(len(allx)-1) if allx[i+1]-allx[i]>=40]
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else scale_from([b-a for a,b in spans])
    min_span=min([b-a for a,b in spans]) if spans else None
    if min_span is not None and min_span<40:
        rows_out.append(dict(plate=p,resid=resid,skip='resolution floor: min tooth %d px'%min_span)); continue
    widths=[b-a for a,b in spans]
    order=np.argsort(-np.array(widths,float))
    dc=[];di=[];notes=[]
    for rank,i in enumerate(order):
        x0,x1=spans[i]; k=1 if rank<2 else 2 if rank<4 else 3 if rank<6 else 4
        hmm,sdmm,wmm=CROWN_MM[k]
        h=float(np.clip((x1-x0)*(hmm/wmm),60,0.8*H))
        arch=[ar for ar in fc['arches'] if ar['y0']-10<=0 or True]
        ar=[ar for ar in fc['arches'] if ar['contacts'] and ar['contacts'][0]['x']<=x1 and ar['contacts'][-1]['x']>=x0]
        if not ar: continue
        ar=ar[0]; y0a,y1a=ar['y0'],ar['y1']
        # gum side: which end of the arch block holds the coral band
        prof=EX[:,x0:x1].mean(axis=1)[y0a:y1a]
        thr=otsu(prof,10.0,45.0)
        coral=prof>thr
        rr=runs(coral,10)
        if not rr: continue
        top_run=rr[0] if rr[0][0]==0 else None
        bot_run=rr[-1] if rr[-1][1]==len(coral) else None
        if top_run and not bot_run: upper=True; gum=top_run
        elif bot_run and not top_run: upper=False; gum=bot_run
        else:
            upper = (np.mean(prof[:20]) > np.mean(prof[-20:]))
            gum = top_run if upper else bot_run
        if gum is None: continue
        cerv_est = gum[1]+y0a if upper else gum[0]+y0a
        cols=np.arange(x0,x1+1)
        y0w,y1w=(cerv_est-0.10*h,cerv_est+0.30*h) if upper else (cerv_est-0.30*h,cerv_est+0.10*h)
        y0w=max(2,y0w); y1w=min(H-3,y1w)
        if y1w-y0w<25: continue
        tthr=otsu(EX[int(y0w):int(y1w),x0:x1+1].ravel(),10.0,45.0)
        m_cerv=np.full(len(cols),np.nan)
        for j,x in enumerate(cols):
            t=transition(EX,V,x,y0w,y1w,tthr,not upper)
            if t is not None: m_cerv[j]=t
        mc=~np.isnan(m_cerv)
        m_inc=np.full(len(cols),np.nan)
        if mc.sum()>=0.3*len(cols):
            m_cerv=np.interp(np.arange(len(m_cerv)),np.arange(len(m_cerv))[mc],m_cerv[mc]); m_cerv=sm(m_cerv)
            cseed=int(np.median(m_cerv))+(0.35*h if upper else -0.35*h)
            comp=0
            for dy in range(0,90):
                for yy in (int(cseed+dy),int(cseed-dy)):
                    if 0<=yy<H:
                        win=lab[yy,x0:x1]; idx=np.where(win>0)[0]
                        if len(idx): comp=win[idx[len(idx)//2]]; break
                if comp: break
            if comp:
                for j,x in enumerate(cols):
                    rw=np.where(lab[:,x]==comp)[0]
                    rw=rw[rw>=m_cerv.min()-2]
                    if len(rw): m_inc[j]=rw.max() if upper else rw.min()
                mi=~np.isnan(m_inc)
                if mi.sum()>=0.3*len(cols):
                    m_inc=np.interp(np.arange(len(m_inc)),np.arange(len(m_inc))[mi],m_inc[mi]); m_inc=sm(m_inc)
        his_c=np.full(len(cols),np.nan)
        for j,x in enumerate(cols):
            s=np.where(cyan[int(max(0,y0w-0.1*h)):int(min(H,y1w+0.1*h)),x])[0]
            if len(s): his_c[j]=float(np.median(s))+int(max(0,y0w-0.1*h))
        okc=~np.isnan(his_c)
        if mc.sum()>=0.5*len(cols) and okc.sum()>=0.5*len(cols):
            m=mc&okc; d=np.abs(m_cerv[m]-his_c[m])*mmpp
            dc.append((float(np.median(d)),float(d.max()),int(m.sum())))
        his_i=np.full(len(cols),np.nan)
        iy0,iy1=(cerv_est-0.2*h,cerv_est+1.15*h) if upper else (cerv_est-1.15*h,cerv_est+0.2*h)
        iy0=max(2,iy0); iy1=min(H-3,iy1)
        for j,x in enumerate(cols):
            s=np.where(red[int(iy0):int(iy1),x])[0]
            if len(s): his_i[j]=float(s.max() if upper else s.min())+int(iy0)
        oki=~np.isnan(his_i); mi=~np.isnan(m_inc)
        if oki.sum()>=0.5*len(cols) and mi.sum()>=0.5*len(cols):
            m=oki&mi; d=np.abs(m_inc[m]-his_i[m])*mmpp
            di.append((float(np.median(d)),float(d.max()),int(m.sum())))
    rows_out.append(dict(plate=p,resid=resid,size=[W,H],mmpx=round(mmpp,4),spans=len(spans),
        n_cerv=len(dc),cerv_med=(float(np.median([d[0] for d in dc])) if dc else None),
        cerv_worst=(float(max(d[1] for d in dc)) if dc else None),
        n_inc=len(di),inc_med=(float(np.median([d[0] for d in di])) if di else None),
        inc_worst=(float(max(d[1] for d in di)) if di else None)))
print(f"{'plate':10s} {'resid':>5} {'spans':>5} {'cervN':>5} {'cervMed':>7} {'cervWst':>7} {'incN':>5} {'incMed':>6} {'incWst':>6}")
for r in rows_out:
    if r.get('skip'): print(f"{r['plate']:10s} {r.get('resid',''):>5} SKIP {r['skip']}"); continue
    f=lambda v:'  n/a' if v is None else f'{v:5.2f}'
    print(f"{r['plate']:10s} {r['resid']:5d} {r['spans']:5d} {r['n_cerv']:5d} {f(r['cerv_med']):>7} {f(r['cerv_worst']):>7} "
          f"{r['n_inc']:5d} {f(r['inc_med']):>6} {f(r['inc_worst']):>6}")
json.dump(rows_out,open('/tmp/lopo3.json','w'),indent=1)
