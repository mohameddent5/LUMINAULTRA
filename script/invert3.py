"""Width -> derived height, checked against his marked cervical line and against two ink-free margins.

Everything here is dimensionless first: a height-to-width ratio needs no millimetres, so the
inversion runs on every plate that has two contacts, scale or no scale. Millimetres appear only
where a plate has a labelled calibration source.

Per tooth:
  width          measured, distance between two contact positions
  derived height width x the paper's height/width ratio for the class, +- the paper's own spread
                 combined with the contact-position error
  marked height  his cyan cervical line to the incisal row, median over the tooth's columns
  texture height ink-free: enamel smooth, gum matte
  specular height ink-free: glossy enamel, no gloss on gum
A difference beyond the paper spread is FLAGGED, never corrected.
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

WIDTH_MAX=9.9; WIDTH_MIN=3.0; COV_MIN=0.30
def paper(k):
    h,sd,w=CROWN_MM[k]; return h,sd,w,h/w,sd/w
def cls_of(wmm):
    k=min(CROWN_MM,key=lambda j:abs(CROWN_MM[j][2]-wmm)); return k,CROWN_MM[k][2]-wmm
def stat(cand,x0,x1,inc):
    v=[abs(inc[x]-cand[x]) for x in range(x0,x1+1) if not np.isnan(cand[x]) and not np.isnan(inc[x])]
    cov=len(v)/float(max(1,x1-x0+1))
    if cov<COV_MIN or len(v)<10: return None,cov
    return float(np.median(v)),cov

def run(p):
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red); upper=arch=='upper'
    em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
    tcand=texture_candidates(clean,inc,upper)
    m=plate_specular(clean); scand,_=spec_candidates(m['spec'],em,inc,upper)
    cyanrow=np.full(W,np.nan)
    for x in range(W):
        ys=np.where(cyan[:,x])[0]
        if len(ys): cyanrow[x]=float(np.median(ys))
    t0=sorted(float(c['x']) for c in cluster(wall_contacts(a)))
    foundx=sorted(c['x'] for ar in find5(clean)['arches'] for c in ar['contacts'])
    sp=[b-a_ for a_,b in zip(foundx[:-1],foundx[1:])]
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else (scale_from(sp) or None)
    # contact position error in px: measured per plate where a scale exists, else the pooled px error
    errpx=None
    if p in G and p in FJ and FJ[p].get('med_px'): errpx=float(FJ[p]['med_px'])
    elif mmpp: errpx=0.62/mmpp
    out=dict(plate=p,arch=arch,mmpp=mmpp,errpx=errpx,contacts_raw=[round(x) for x in t0],inkfree=foundx,teeth=[])
    t=[];grp=[]
    for x in t0:
        tol=2.0/mmpp if mmpp else 0.02*W
        if grp and (x-grp[-1])>tol: t.append(float(np.mean(grp))); grp=[]
        grp.append(x)
    if grp: t.append(float(np.mean(grp)))
    out['contacts']=[round(x) for x in t]
    spans=[(int(t[i]),int(t[i+1])) for i in range(len(t)-1)]
    src='his contact strokes'
    if not spans and len(foundx)>=2:
        spans=[(int(foundx[i]),int(foundx[i+1])) for i in range(len(foundx)-1)]; src='ink-free locator (spans are windows)'
    if not spans: out['note']='fewer than two contacts: no width, no derivation'; return out
    out['span_source']=src
    for (x0,x1) in spans:
        wpx=x1-x0; wmm=None if mmpp is None else wpx*mmpp
        if wmm is not None and wmm>WIDTH_MAX: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='merged span, a contact inside it is missing')); continue
        if wmm is not None and wmm<WIDTH_MIN: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='narrower than any crown')); continue
        if wmm is None: k,res=min(CROWN_MM,key=lambda j:abs(CROWN_MM[j][2]-0)),None; k=1; res=None
        else: k,res=cls_of(wmm)
        h,sdw,w,r,rsd=paper(k)
        epx=errpx if errpx else 0.08*wpx
        derived=wpx*r; spread=float(np.hypot(wpx*rsd,2*epx*r))
        marked,mcov=stat(cyanrow,x0,x1,inc)
        th,tcov=stat(tcand,x0,x1,inc); sh,scov=stat(scand,x0,x1,inc)
        c=lambda v:None if v is None else round(v*mmpp,2) if mmpp else round(v,1)
        flags=[]
        if marked is None: flags.append('no marked cervical line over this tooth')
        elif abs(derived-marked)>spread: flags.append('paper ratio misses his marked height beyond the spread')
        for nm,v,cv in (('texture',th,tcov),('specular',sh,scov)):
            if v is None: flags.append(f'{nm} unmeasured (coverage {100*cv:.0f}%)')
            elif abs(v-marked)>spread if marked is not None else False: flags.append(f'{nm} differs from marked beyond spread')
        out['teeth'].append(dict(x0=x0,x1=x1,w_px=wpx,w_mm=None if wmm is None else round(wmm,2),cls=k,
            paper_w=w,paper_resid=None if res is None else round(res,2),ratio=round(r,3),
            derived_px=round(derived,1),spread_px=round(spread,1),derived_mm=c(derived),spread_mm=c(spread),
            marked_px=None if marked is None else round(marked,1),marked_mm=c(marked),marked_cov=round(mcov,2),
            tex_px=None if th is None else round(th,1),tex_mm=c(th),tex_cov=round(tcov,2),
            spec_px=None if sh is None else round(sh,1),spec_mm=c(sh),spec_cov=round(scov,2),flags=flags))
    return out

FJ=json.load(open('/tmp/finder5.json'))
FJ={r['plate']:r for r in FJ}
if __name__=='__main__':
    rows=[run(p) for p in rep if os.path.exists('/downloads/'+photo_for(p))]
    for r in rows:
        print(f"\n{r['plate']} {r.get('arch')} mm/px {r.get('mmpp')} contact err {None if r.get('errpx') is None else round(r['errpx'],1)}px  contacts {r.get('contacts')}  ink-free {r['inkfree']}")
        if r.get('note'): print('   ',r['note']); continue
        for t in r['teeth']:
            if 'excluded' in t: print(f"    x{t['x0']}-{t['x1']} {t['w_mm']}mm EXCLUDED: {t['excluded']}"); continue
            g=lambda v,s='': 'n/a' if v is None else f'{v:.{1 if s=="px" else 2}f}{s}'
            print(f"    x{t['x0']:4d}-{t['x1']:4d} w {g(t['w_px'],'px')}/{g(t['w_mm'],'mm')} cls{t['cls']} ratio {t['ratio']:.3f}"
                  f" -> derived {g(t['derived_px'],'px')} +-{g(t['spread_px'],'px')} | marked {g(t['marked_px'],'px')} (cov {t['marked_cov']:.2f})"
                  f" | texture {g(t['tex_px'],'px')} cov {t['tex_cov']:.2f} | specular {g(t['spec_px'],'px')} cov {t['spec_cov']:.2f}")
            if t['flags']: print('        flags:', '; '.join(t['flags']))
    ok=[t for r in rows for t in r['teeth'] if 'excluded' not in t and 'w_px' in t]
    mk=[t for t in ok if t['marked_px'] is not None]
    miss=[t for t in mk if abs(t['derived_px']-t['marked_px'])>t['spread_px']]
    tx=[t for t in ok if t['tex_px'] is not None and t['marked_px'] is not None]
    ftex=[t for t in tx if abs(t['tex_px']-t['marked_px'])>t['spread_px']]
    print(f"\ntotals: {len(ok)} teeth with a width on {len([r for r in rows if any('w_px' in t for t in r['teeth'])])} plates")
    print(f"  derived vs his marked height: {len(mk)} comparable, {len(miss)} beyond paper spread")
    if mk: print('    derived - marked: median %+.1f px, range %+.1f to %+.1f'%(
        float(np.median([t['derived_px']-t['marked_px'] for t in mk])),min(t['derived_px']-t['marked_px'] for t in mk),max(t['derived_px']-t['marked_px'] for t in mk)))
    print(f"  texture vs his marked height: {len(tx)} comparable, {len(ftex)} beyond paper spread")
    if tx: print('    texture - marked: median %+.1f px, range %+.1f to %+.1f'%(
        float(np.median([t['tex_px']-t['marked_px'] for t in tx])),min(t['tex_px']-t['marked_px'] for t in tx),max(t['tex_px']-t['marked_px'] for t in tx)))
    json.dump(rows,open('/tmp/invert3.json','w'),indent=1)
