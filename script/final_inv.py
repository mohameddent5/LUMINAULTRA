"""Width -> derived height. The inversion, with three independent heights to check it against.

Width is the measurable quantity: the embrasure locator puts contacts at a median 0.62 mm, and a
tooth is the span between two of them. Height is DERIVED from that width through the paper's
height/width ratio for the tooth's class, with the paper's own spread combined with the contact
error. It is then checked against three things that do not use the ratio:

  contiguous enamel height   the enamel run from his incisal line up to where the enamel ends,
                             per column, median over the tooth (the mask's scattered cervical
                             over-inclusion cannot inflate a contiguous run)
  texture height             enamel smooth, gum matte, walked from the incisal edge
  specular height            glossy enamel, no gloss on gum

Anything that differs by more than the paper spread is FLAGGED, never corrected. Millimetres only
where the plate has a labelled calibration source.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enamel_band import enamel_mask, CROWN_MM
from contact_finder import clean_image, photo_for, ink_masks, wall_contacts, rep, G
from finder4 import cluster, scale_from
from finder5 import find5
from mask_fix import arch_of
from band3 import incisal_rows
from band9 import plate_specular, candidates as spec_candidates
from band8 import texture_candidates
from margin_scallop import tooth_margin, fit_constrained
from margin_mirror import profile, combine

COV_MIN=0.30
MIN_MARGIN_COLS=10   # the chain's own minimum support for a margin fit (stat() uses the same number)
CERV_ENAMEL_MIN=0.60 # the enamel mask's own verdict on the cervical third, not a threshold of ours: below this the mask is saying that most of the cervical third is not enamel
def paper(k):
    h,sd,w=CROWN_MM[k]; return h,sd,w,h/w,sd/w
def stat(cand,x0,x1,inc):
    v=[abs(inc[x]-cand[x]) for x in range(x0,x1+1) if not np.isnan(cand[x]) and not np.isnan(inc[x])]
    cov=len(v)/float(max(1,x1-x0+1))
    if cov<COV_MIN or len(v)<10: return None,cov
    return float(np.median(v)),cov
def contiguous_height(em,inc,x0,x1,upper,gap=3):
    """length of the enamel run starting at the incisal line, per column"""
    H,W=em.shape; out=[]
    for x in range(x0,x1+1):
        if np.isnan(inc[x]): continue
        y=int(inc[x]); run=0; miss=0; y0=y
        step=-1 if upper else 1
        while 0<=y<H:
            if em[y,x]: run+=abs(y-y0); miss=0; y0=y
            else:
                miss+=1
                if miss>gap: break
            y+=step
        out.append(run)
    if len(out)<10: return None,0.0
    # one implementation: local median over 9 columns, the same rule the render draws with
    a=np.array(out,float); sm=a.copy()
    for j in range(len(a)):
        seg=a[max(0,j-4):j+5]; sm[j]=float(np.median(seg))
    return float(np.median(sm)),len(out)/float(max(1,x1-x0+1))

FJ={r['plate']:r for r in json.load(open('/tmp/finder5.json'))}

def run_image(im, plate=None, mmpp=None, errpx=None, arch_hint=None, allow_scale_fallback=False):
    """The chain on an image, with the calibration handed in rather than looked up.

    A plate from the reference set arrives with a labelled millimetres-per-pixel; an arbitrary
    upload does not, and then every millimetre comes back None while the pixel numbers still answer.
    A millimetre is only ever a labelled source.
    """
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a); arch=arch_hint or arch_of(cyan,red); upper=arch=='upper'
    em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
    tcand=texture_candidates(clean,inc,upper)
    m=plate_specular(clean); scand,_=spec_candidates(m['spec'],em,inc,upper)
    fc=find5(clean); foundx=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
    sp=[b-a_ for a_,b in zip(foundx[:-1],foundx[1:])]
    if mmpp is None and allow_scale_fallback: mmpp=scale_from(sp) or None
    arch_known = arch in ('upper','lower')
    out=dict(plate=plate,arch=arch,arch_known=arch_known,enamel_cov=float(np.mean(em)),
             mmpp=mmpp,errpx=errpx,contacts=foundx,teeth=[])
    spans=[(int(foundx[i]),int(foundx[i+1])) for i in range(len(foundx)-1)]
    # the contact nearest the midline is the tooth's mesial contact, so its distal contact is the far side
    mids=sorted(set([a for a,b in spans]+[b for a,b in spans]))
    midline=mids[len(mids)//2] if len(mids)>=3 else None
    if not spans: out['note']='fewer than two contacts: no width, no derivation'; return out
    widths=[b-a_ for a_,b in spans]
    order=np.argsort(-np.array(widths,float))
    MIR={}
    if len(spans)==2 and spans[0][1]==spans[1][0]:
        midc=spans[0][1]
        PA=profile(em,inc,spans[0][0],spans[0][1],upper,midc)
        PB=profile(em,inc,spans[1][0],spans[1][1],upper,midc)
        MIR=combine(PA,PB)
    for rank,i in enumerate(order):
        x0,x1=spans[i]; wpx=x1-x0
        if mmpp:
            wmm=wpx*mmpp
            if wmm>9.9: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='merged span, a contact inside it is missing')); continue
            if wmm<3.0: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='narrower than any crown')); continue
            k,res=min(CROWN_MM,key=lambda j:abs(CROWN_MM[j][2]-wmm)),None
            res=CROWN_MM[k][2]-wmm
        else:
            wmm=None; k=min(5,rank+1); res=None
        if wpx<40:
            out['teeth'].append(dict(x0=x0,x1=x1,w_px=wpx,excluded='span under the resolution floor: 40 px cannot represent 0.3 mm')); continue
        h,sdw,w,r,rsd=paper(k)
        epx=errpx if errpx else 0.06*wpx
        derived=wpx*r; spread=float(np.hypot(wpx*rsd,2*epx*r))
        # distal is leftward in every frame here: the 0.625 alternative (distal at right) is rejected by the
        # constrained fit on all three teeth that would need it, so the paper's zenith position identifies the
        # quadrant rather than being assumed by a midline rule
        zf=0.375
        MS=tooth_margin(em,inc,x0,x1,upper,zf)
        incs=inc[x0:x1+1]; used=MS['margin']; mok=np.isfinite(used)&np.isfinite(incs)
        ch=float(np.median(np.abs(incs[mok]-used[mok]))) if mok.sum()>=10 else None
        ccov=float(mok.sum())/max(1,x1-x0+1)
        src_counts=None; mf=None
        if (x0,x1) in MIR:
            C=MIR[(x0,x1)]; h=C['h']; ok=np.isfinite(h)
            if ok.sum()>=10:
                # the support is this tooth's own confident columns plus the partner's mirrored ones;
                # the scallop (zenith fixed at 0.375 of width from the distal contact, Chu 2009; exponent
                # fitted) is then fitted to that support, so the drawn edge and the height are one curve
                incs=inc[x0:x1+1].astype(float)
                rows=incs+(-h if upper else h)
                xsF=np.arange(x0,x1+1,dtype=float)
                fc=fit_constrained(xsF[ok],rows[ok],x0+zf*(x1-x0))
                if fc is not None:
                    curve=fc['yz']+fc['a']*np.abs(xsF-fc['xz'])**fc['p']
                    good=np.isfinite(incs)&np.isfinite(curve)
                    sup=ok&np.isfinite(incs)&np.isfinite(curve)
                    if good.sum()>=10 and sup.sum()>=10:
                        # the height is read where there is a measurement behind the margin, the same
                        # column set as before the substitution, so the two numbers are comparable;
                        # the all-column median is kept alongside it because the scallop dips at the contacts
                        ch_all=float(np.median(np.abs(incs[good]-curve[good])))
                        ch=float(np.median(np.abs(incs[sup]-curve[sup])))
                        ch_raw=float(np.median(h[ok]))
                        src_counts={k:int((C['src']==k).sum()) for k in ('measured','mirrored','none')}
                        # what the render draws is this same curve, column for column: the scallop fitted
                        # to the substituted support (zenith at 0.375 of width, Chu 2009; exponent fitted),
                        # with the residual against the measured and mirrored columns recorded alongside
                        drawn=curve
                        mf=dict(x=[int(v) for v in xsF],
                                y=[None if not np.isfinite(v) else round(float(v),1) for v in drawn],
                                src=[str(v) for v in C['src']],
                                resid_px=round(float(np.median(np.abs(rows[ok]-curve[ok]))),1),
                                p=round(float(fc['p']),2),
                                H_all_cols_px=round(ch_all,1),H_support_px=round(ch,1),H_raw_support_px=round(ch_raw,1))
        th,tcov=stat(tcand,x0,x1,inc); sh,scov=stat(scand,x0,x1,inc)
        conv=lambda v:None if v is None else (round(v*mmpp,2) if mmpp else round(v,1))
        flags=[]
        if src_counts is not None:
            if src_counts['none']>0.34*(x1-x0+1): flags.append('paper fallback on more than a third of the columns')
        elif MS['flag']: flags.append('scallop curve carried more than a third of the columns')
        for nm,v in (('contiguous enamel',ch),('texture',th),('specular',sh)):
            if v is None: flags.append(nm+' unmeasured')
            elif abs(v-derived)>spread: flags.append('%s %+.0f px from derived, beyond spread'%(nm,v-derived))
        if wmm is not None and res is not None and abs(res)>1.5: flags.append('width %.2f mm sits %.2f mm off the paper width for class %d'%(wmm,res,k))
        td=dict(x0=x0,x1=x1,w_px=wpx,w_mm=None if wmm is None else round(wmm,2),cls=k,cls_by_rank=min(5,rank+1),
            paper_w=w,paper_resid=None if res is None else round(res,2),ratio=round(r,3),
            derived_px=round(derived,1),spread_px=round(spread,1),derived_mm=conv(derived),spread_mm=conv(spread),
            contig_px=None if ch is None else round(ch,1),contig_mm=conv(ch),contig_cov=round(ccov,2),
            carried=MS['carried'],carried_frac=round(MS['carried']/max(1,MS['measured']),2),margin_src=src_counts,
            margin_final=mf,
            zenith_row=None if MS['zenith_row'] is None else round(MS['zenith_row'],1),
            zenith_off=None if MS['zenith_off'] is None else round(MS['zenith_off'],2),
            zenith_free=None if MS.get('zenith_free_off') is None else round(MS['zenith_free_off'],2),
            resid_free=None if MS.get('resid_free_px') is None else round(MS['resid_free_px'],1),
            resid=None if MS.get('resid_px') is None else round(MS['resid_px'],1),
            zenith_constrained=bool(MS.get('zenith_constrained')),zenith_rejected=bool(MS.get('zenith_rejected')),
            margin_curve=([None if not np.isfinite(v) else round(float(v),1) for v in (mf['y'] if mf else (MS['curve'] if MS['curve'] is not None else MS['margin']))] if (mf or MS['curve'] is not None) else None),
            incisal=[None if not np.isfinite(v) else round(float(v),1) for v in inc[x0:x1+1]],
            tex_px=None if th is None else round(th,1),tex_mm=conv(th),tex_cov=round(tcov,2),
            spec_px=None if sh is None else round(sh,1),spec_mm=conv(sh),spec_cov=round(scov,2),flags=flags)
        # provenance that holds whether or not this tooth has a mirror partner, and the material test at the
        # cervical end. A crown height needs measured margin columns, and it needs the cervical third of the
        # crown to be enamel: where the mask refuses the material there, the top edge of the crown is not in
        # the picture, the enamel run that is left measures enamel and not a crown, and no height is reported.
        # The paper's shape is never used to fill the gap: the derived number is withheld with the rest.
        mcols = (src_counts['measured'] + src_counts['mirrored']) if src_counts else int(MS['confident'])
        pcols = src_counts['none'] if src_counts else int(MS['carried'] or 0)
        td['margin_measured_cols']=int(mcols); td['margin_paper_cols']=int(pcols)
        ph=int(round(derived))
        def band_cov(lo,hi):
            vals=[]
            for x in range(x0,x1+1):
                if np.isnan(inc[x]): continue
                y0c=int(inc[x]); step=-1 if upper else 1
                ya=y0c+step*int(lo*ph); yb=y0c+step*int(hi*ph)
                for y in range(min(ya,yb),max(ya,yb)+1):
                    if 0<=y<em.shape[0]: vals.append(bool(em[y,x]))
            return round(float(np.mean(vals)),2) if len(vals)>=50 else None
        td['enamel_cerv_cov']=band_cov(0.65,1.0)      # the cervical third, counted up from the incisal edge
        td['enamel_incisal_cov']=band_cov(0.0,0.35)
        td['run_frac']=None if (ch is None or not derived) else round(ch/derived,2)
        reason=None
        if mcols<MIN_MARGIN_COLS: reason='no_margin_columns'
        elif td['enamel_cerv_cov'] is not None and td['enamel_cerv_cov']<CERV_ENAMEL_MIN: reason='material_at_margin'
        if reason:
            td['height_refused']=dict(reason=reason,measured_cols=int(mcols),paper_cols=int(pcols),
                enamel_cerv_cov=td['enamel_cerv_cov'],enamel_incisal_cov=td['enamel_incisal_cov'],run_frac=td['run_frac'],
                withheld={k:td[k] for k in ('contig_px','contig_mm','derived_px','derived_mm','spread_px','spread_mm','tex_px','tex_mm','spec_px','spec_mm')})
            for k in ('contig_px','contig_mm','derived_px','derived_mm','spread_px','spread_mm','tex_px','tex_mm','spec_px','spec_mm'):
                td[k]=None
            td['flags']=list(td['flags'])+[('crown height not reported: non-enamel material across the cervical third'
                                           if reason=='material_at_margin' else
                                           'crown height not reported: no measured margin columns')]
        out['teeth'].append(td)
    return out

def run(p):
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB')
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else None
    errpx=FJ[p]['med_px'] if (p in FJ and FJ[p].get('med_px')) else None
    return run_image(im,plate=p,mmpp=mmpp,errpx=errpx,allow_scale_fallback=True)

if __name__=='__main__':
    rows=[run(p) for p in rep if os.path.exists('/downloads/'+photo_for(p))]
    for r in rows:
        if r.get('note'): print(f"{r['plate']:10s} {r.get('arch')}  {r['note']}"); continue
        print(f"\n{r['plate']} {r.get('arch')} mm/px {r.get('mmpp')} contact err {None if r.get('errpx') is None else round(r['errpx'],1)}px contacts {r['contacts']}")
        for t in r['teeth']:
            if 'excluded' in t: print(f"   x{t['x0']}-{t['x1']} {t['w_mm']}mm EXCLUDED {t['excluded']}"); continue
            f=lambda v,s='': 'n/a' if v is None else f'{v:.{1 if s else 2}f}{s}'
            print(f"   x{t['x0']:4d}-{t['x1']:4d} w {f(t['w_px'],'px')} {f(t['w_mm'],'mm')} cls{t['cls']}(rank{t['cls_by_rank']}) ratio {t['ratio']:.3f}"
                  f" -> derived {f(t['derived_px'],'px')} +-{f(t['spread_px'],'px')} {f(t['derived_mm'],'mm')}"
                  f" | contig {f(t['contig_px'],'px')} cov {t['contig_cov']:.2f} | texture {f(t['tex_px'],'px')} | spec {f(t['spec_px'],'px')}")
            if t['flags']: print('       flags:','; '.join(t['flags']))
    ok=[t for r in rows for t in r['teeth'] if 'excluded' not in t and 'w_px' in t]
    def summ(key,nm):
        v=[(t[key]-t['derived_px'],t['spread_px']) for t in ok if t.get(key) is not None]
        if not v: print(f'  {nm}: none'); return
        within=sum(1 for d,s in v if abs(d)<=s)
        print(f"  {nm} vs derived: {len(v)} teeth, {within} within the paper spread, diff median %+.0f px, range %+.0f to %+.0f"%(
            float(np.median([d for d,_ in v])),min(d for d,_ in v),max(d for d,_ in v)))
    print(f"\ntotals: {len(ok)} teeth on {len([r for r in rows if any('w_px' in t for t in r['teeth'])])} plates")
    summ('contig_px','contiguous enamel'); summ('tex_px','texture'); summ('spec_px','specular')
    json.dump(rows,open('/tmp/final_inv.json','w'),indent=1)
