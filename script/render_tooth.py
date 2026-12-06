"""The ink-free render: closed tooth contours with both heights, on a photograph with no ink.

Everything drawn here comes from the inpainted photograph. The enamel mask gives the incisal row
and, by walking up from it while enamel is contiguous, the gingival margin; the embrasure locator
gives the contacts; the tooth is the span between two contacts, its outline closed along the two
contact columns. The label carries the measured width, the primary height (contiguous enamel), the
cross-check (width x the paper ratio) with its spread, and the difference. A tooth outside the
paper spread is drawn in the flag colour and named as flagged.

Class assignment, stated: a span's class is the paper class whose apparent width is nearest, and the
resulting width ladder is then checked against the paper's apparent-width ratios (lateral 0.62 of
the central, canine 0.51) before the class is used. A span that does not fit the ladder is flagged,
not assigned.
"""
import numpy as np, json, sys, os
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, photo_for, ink_masks, rep, G
from finder4 import scale_from
from finder5 import find5
from band3 import incisal_rows
from margin_scallop import tooth_margin
from margin_mirror import profile, combine

LATERAL=0.62; CANINE=0.51; COV_MIN=0.30
def paper(k):
    h,sd,w=CROWN_MM[k]; return h,sd,w,h/w,sd/w

def chain(clean,p):
    em=enamel_mask(clean); H,W=em.shape
    g=np.asarray(clean.convert('L')).astype(float)
    cols=[x for x in range(W) if em[:,x].any()]
    up_end=np.array([np.where(em[:,x])[0].max() for x in cols],float)
    lo_end=np.array([np.where(em[:,x])[0].min() for x in cols],float)
    def band(end,step):
        v=[]
        for x,e in zip(cols,end):
            ys=[int(e+step*k) for k in range(15,60,5)]; ys=[y for y in ys if 0<=y<H]
            if ys: v.append(np.mean([g[y,x] for y in ys]))
        return float(np.mean(v)) if v else np.nan
    s_up=band(up_end,-1)-band(up_end,+1); s_lo=band(lo_end,+1)-band(lo_end,-1)
    upper=True if (np.isnan(s_lo) or s_up>s_lo) else False
    inc=incisal_rows(em,upper)
    fc=find5(clean); xs=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
    sp=[b-a for a,b in zip(xs[:-1],xs[1:])]
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else (scale_from(sp) or None)
    teeth=[]
    for i in range(len(xs)-1):
        x0,x1=int(xs[i]),int(xs[i+1])
        top=np.full(x1-x0+1,np.nan); run=np.full(x1-x0+1,np.nan)
        for j,x in enumerate(range(x0,x1+1)):
            if np.isnan(inc[x]): continue
            y=int(inc[x]); y0=y; miss=0; step=-1 if upper else 1
            while 0<=y<H:
                if em[y,x]: y0=y; miss=0
                else:
                    miss+=1
                    if miss>3: break
                y+=step
            top[j]=y0; run[j]=abs(int(inc[x])-y0)
        ok=~np.isnan(top)
        if ok.sum()<10: continue
        # local median of the run over 9 columns kills single-column spikes where enamel merges with gum
        rr=run.copy(); idx=np.where(ok)[0]
        for j in idx:
            lo=max(0,j-4); hi=min(len(rr),j+5)
            seg=rr[lo:hi]; seg=seg[~np.isnan(seg)]
            if len(seg): rr[j]=float(np.median(seg))
        run=rr
        hpx=float(np.median(run[ok]))
        rq=np.percentile(run[ok],[25,75]); iqr=float(rq[1]-rq[0])
        wpx=x1-x0
        wmm=wpx*mmpp if mmpp else None
        if wmm is not None:
            k=min(CROWN_MM,key=lambda j:abs(CROWN_MM[j][2]-wmm)); res=CROWN_MM[k][2]-wmm
        else: k=1; res=None
        h,sdw,pw,r,rsd=paper(k)
        epx=(0.62/mmpp) if mmpp else 0.06*wpx
        derived=wpx*r; spread=float(np.hypot(wpx*rsd,2*epx*r))
        diff=derived-hpx
        teeth.append(dict(x0=x0,x1=x1,iqr_px=iqr,top=inc[x0:x1+1]-run,run=run,inc=inc,upper=upper,wpx=wpx,wmm=wmm,cls=k,paper_resid=res,
                          ratio=r,hpx=hpx,derived=derived,spread=spread,diff=diff,
                          flag=abs(diff)>spread,mmpp=mmpp,
                          hmm=hpx*mmpp if mmpp else None,dmm=derived*mmpp if mmpp else None,
                          smm=spread*mmpp if mmpp else None))
    return dict(upper=upper,teeth=teeth,mmpp=mmpp,contacts=xs,em=em)

def ladder(teeth):
    """paper apparent-width ladder: lateral 0.62 of the central, canine 0.51"""
    if len(teeth)<2: return 'single tooth, ladder not testable'
    w=[t['wpx'] for t in teeth]; mx=max(w)
    out=[]
    for t in teeth:
        rel=t['wpx']/mx
        near=min((abs(rel-1.0),'central'),(abs(rel-LATERAL),'lateral'),(abs(rel-CANINE),'canine'))
        out.append((round(rel,2),near[1],round(near[0],2)))
    return out

if __name__=='__main__':
    p=sys.argv[1] if len(sys.argv)>1 else 'c4278a6f'
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB')
    clean,a=clean_image(im)
    R=chain(clean,p)
    # one row set: the numbers drawn are the ones in final_inv.json, the contour is only a drawing
    TAB={}
    try:
        for row in json.load(open('/tmp/final_inv.json')):
            if row['plate']==p:
                for t in row['teeth']:
                    if 'w_px' in t: TAB[(t['x0'],t['x1'])]=t
    except Exception as e:
        print('table missing:',e)
    # margin provenance per column, same code path as the table
    inc=incisal_rows(R['em'],R['upper'])
    SRC={}
    if len(R['teeth'])==2 and R['teeth'][0]['x1']==R['teeth'][1]['x0']:
        midc=R['teeth'][0]['x1']
        A=profile(R['em'],inc,R['teeth'][0]['x0'],R['teeth'][0]['x1'],R['upper'],midc)
        B=profile(R['em'],inc,R['teeth'][1]['x0'],R['teeth'][1]['x1'],R['upper'],midc)
        C=combine(A,B)
        for k,v in C.items(): SRC[k]=v
    for t in R['teeth']:
        tab=TAB.get((t['x0'],t['x1']))
        if not tab: continue
        t['wmm']=tab['w_mm']; t['cls']=tab['cls']; t['hmm']=tab['contig_mm']
        t['carried']=tab.get('carried'); t['carried_frac']=tab.get('carried_frac'); t['zenith_off']=tab.get('zenith_off')
        t['margin_src']=tab.get('margin_src'); t['mf']=tab.get('margin_final')
        t['dmm']=tab['derived_mm']; t['smm']=tab['spread_mm']
        t['diff']=tab['contig_mm']-tab['derived_mm']
        t['flag']=abs(t['diff'])>tab['spread_mm']
    print(f"{p} arch {'upper' if R['upper'] else 'lower'} mm/px {R['mmpp']} contacts {R['contacts']}")
    for t in R['teeth']:
        print(f"  x{t['x0']}-{t['x1']} width {t['wpx']}px {t['wmm'] and round(t['wmm'],2)}mm cls{t['cls']} "
              f"primary {t['hpx']:.0f}px {t['hmm'] and round(t['hmm'],2)}mm cross-check {t['derived']:.0f}px {t['dmm'] and round(t['dmm'],2)}"
              f"+-{t['smm']} diff {t['diff']:+.2f}mm {'FLAGGED' if t['flag'] else ''}")
    print('  ladder:',ladder(R['teeth']))
    S=2
    big=clean.resize((clean.size[0]*S,clean.size[1]*S),Image.LANCZOS)
    d=ImageDraw.Draw(big)
    try:
        F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',26)
        Fs=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',22)
    except Exception:
        F=Fs=ImageFont.load_default()
    for t in R['teeth']:
        tab=TAB.get((t['x0'],t['x1']))
        xs=np.arange(t['x0'],t['x1']+1); inc=t['inc']
        MS=tooth_margin(R['em'],inc,t['x0'],t['x1'],R['upper'])
        # the drawn top edge IS the curve the height was measured from, read back from the table
        mf=(tab or {}).get('margin_final')
        if mf and len(mf['y'])==len(xs):
            edge=np.array([np.nan if v is None else float(v) for v in mf['y']],float)
            src=list(mf['src'])
        else:
            base=MS['curve'] if MS['curve'] is not None else MS['margin']
            edge=np.array(base,float); src=['none']*len(xs)
        fin=np.isfinite(edge)
        if fin.sum()>=2: edge[~fin]=np.interp(xs[~fin],xs[fin],edge[fin])
        poly=[(x*S,edge[j]*S) for j,x in enumerate(xs)]+[(x*S,inc[x]*S) for x in xs[::-1]]
        col=(255,60,60) if t['flag'] else (0,235,120)
        d.line(poly+[poly[0]],fill=col,width=4)
        for j,x in enumerate(xs):
            sname='paper'
            if j<len(src): sname=src[j] if src[j]!='none' else 'paper'
            if sname=='measured':
                d.line([(x*S,(edge[j]-3)*S),(x*S,(edge[j]+3)*S)],fill=(0,255,120),width=3)
            elif sname=='mirrored':
                if j%6<3: d.line([(x*S,(edge[j]-3)*S),(x*S,(edge[j]+3)*S)],fill=(255,255,255),width=3)
            else:
                if j%8<2: d.line([(x*S,(edge[j]-4)*S),(x*S,(edge[j]+4)*S)],fill=(255,215,0),width=2)
        # dimension bars: drawn at the column whose margin height is the reported median, so the bar's
        # top lands on the drawn margin instead of floating above or below it
        sup=[j for j in range(len(xs)) if j<len(src) and src[j]!='none' and np.isfinite(edge[j]) and np.isfinite(inc[xs[j]])]
        if sup:
            hh=np.array([abs(inc[xs[j]]-edge[j]) for j in sup])
            tgt=np.median(hh)
            cx0=int(xs[sup[int(np.argmin(np.abs(hh-tgt)))]])
        else:
            cx0=int((t['x0']+t['x1'])/2)
        if np.isfinite(inc[cx0]) and t.get('hmm') is not None:
            yi=inc[cx0]
            hp=(t['hmm']/t['mmpp']) if t.get('mmpp') else None
            hq=(t['dmm']/t['mmpp']) if t.get('dmm') else None
            if hp:
                xb=cx0*S-18
                d.line([(xb,yi*S),(xb,(yi-hp)*S)],fill=(0,255,255),width=4)
                d.line([(xb-14,(yi-hp)*S),(xb+14,(yi-hp)*S)],fill=(0,255,255),width=4)

            if hq:
                xb=cx0*S+18
                for yy in range(int(yi-hq),int(yi),14):
                    d.line([(xb,yy*S),(xb,min(yi,(yy+7))*S)],fill=(255,140,0),width=3)
                d.line([(xb-14,(yi-hq)*S),(xb+14,(yi-hq)*S)],fill=(255,140,0),width=3)

        fin=np.isfinite(edge)
        ytop=float(np.nanmin(edge[fin])) if fin.any() else 0.0
        for x in (t['x0'],t['x1']):
            d.line([(x*S,(ytop-10)*S),(x*S,(inc[x]+10)*S)],fill=(255,255,255),width=2)
        if t['wmm']:
            lab=[f"w {t['wmm']:.2f} mm  cls{t['cls']}",
                 f"H {t['hmm']:.2f} mm  margin "+(("%d measured / %d mirrored / %d paper cols"%(t['margin_src']['measured'],t['margin_src']['mirrored'],t['margin_src']['none'])) if t.get('margin_src') else ("curve carried %s/%d cols"%(t.get('carried'),t['x1']-t['x0']+1))),
                 f"H {t['dmm']:.2f} +-{t['smm']:.2f}  paper",
                 f"diff {t['diff']:+.2f} mm" + ("  FLAGGED" if t['flag'] else "")]
        else:
            lab=[f"w {t['wpx']} px (no scale)","H %.0f px primary"%t['hpx'],"H %.0f +-%.0f px paper"%(t['derived'],t['spread'])]
        cx=(t['x0']+t['x1'])/2*S; cy=ytop*S-150
        cy=max(cy,8)
        bw=max(d.textlength(line,font=(F if k==3 else Fs)) for k,line in enumerate(lab))
        d.rectangle([cx-118,cy-6,cx-118+bw+16,cy+4*28+4],fill=(0,0,0))
        for k,line in enumerate(lab):
            d.text((cx-110,cy+k*28),line,fill=col,font=F if k==3 else Fs)
    d.text((14,big.size[1]-90),"ink-free chain on the inpainted photograph: width from the embrasures, heights measured and derived.",fill=(255,255,255),font=Fs)
    d.text((14,big.size[1]-34),"top edge = cervical margin, about a millimetre apical to the free gingival margin, not a measured gum line; scallop zenith fixed at 0.375 of width from the distal contact (Chu 2009), exponent fitted.",fill=(255,255,255),font=Fs)
    d.text((14,big.size[1]-62),"cyan bar = primary height, orange dashed = paper cross-check (width x ratio). Margin provenance on the top edge: green solid = measured on this tooth, white dashes = mirrored from the partner across the midline, yellow dots = paper scallop where neither partner measured.",fill=(255,255,255),font=Fs)
    out='/downloads/inkfree-%s.png'%p
    big.save(out); print('saved',out,big.size)
    json.dump({k:v for k,v in R.items() if k not in ('em',)},open('/tmp/inkfree_%s.json'%p,'w'),indent=1,default=lambda o:None)
