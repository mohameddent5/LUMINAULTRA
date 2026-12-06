"""Width from the contacts, height from the papers, two independent margins as checks.

Width is measured: the distance between two contact positions, each located to a median 0.62 mm
(worst 0.98 mm) by the embrasure locator. Height is DERIVED from that width through the paper's
height-to-width ratio for the tooth's class, and carries the paper's own spread plus the width's
contact error. Two independent operators then give a second height from the photograph: texture
(enamel smooth, gum matte) and specular (glossy enamel, no gloss on gum). A tooth whose measured
height differs from the derived one by more than the paper spread is FLAGGED, never corrected.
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

CONTACT_ERR_MM=0.62
WIDTH_MAX=9.9
WIDTH_MIN=3.0
COV_MIN=0.30

def paper(k):
    h,sd,w=CROWN_MM[k]; return h,sd,w,h/w,sd/w
def cls_of(wmm):
    k=min(CROWN_MM,key=lambda j:abs(CROWN_MM[j][2]-wmm)); return k, CROWN_MM[k][2]-wmm
def stat(cand,inc,x0,x1):
    v=[abs(inc[x]-cand[x]) for x in range(x0,x1+1) if not np.isnan(cand[x]) and not np.isnan(inc[x])]
    cov=len(v)/float(max(1,x1-x0+1))
    if cov<COV_MIN or len(v)<10: return None,cov,None
    a=np.array(v,float)
    return float(np.median(a)),cov,float((np.percentile(a,75)-np.percentile(a,25))/2)

def run(p):
    im=Image.open('/downloads/'+photo_for(p)).convert('RGB'); clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
    upper=arch=='upper'
    em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
    tcand=texture_candidates(clean,inc,upper)
    m=plate_specular(clean); scand,minrun=spec_candidates(m['spec'],em,inc,upper)
    t0=sorted(float(c['x']) for c in cluster(wall_contacts(a)))
    foundx=sorted(c['x'] for ar in find5(clean)['arches'] for c in ar['contacts'])
    sp=[b-a_ for a_,b in zip(foundx[:-1],foundx[1:])]
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else (scale_from(sp) or None)
    out=dict(plate=p,arch=arch,mmpp=mmpp,truth_raw=[round(x) for x in t0],inkfree=foundx,teeth=[])
    if mmpp is None: out['note']='no scale: no paper ratio can be applied'; return out
    t=[];grp=[]
    for x in t0:
        if grp and (x-grp[-1])*mmpp>2.0: t.append(float(np.mean(grp))); grp=[]
        grp.append(x)
    if grp: t.append(float(np.mean(grp)))
    out['contacts']=[round(x) for x in t]
    spans=[(int(t[i]),int(t[i+1])) for i in range(len(t)-1)]
    if not spans and len(foundx)>=2:
        spans=[(int(foundx[i]),int(foundx[i+1])) for i in range(len(foundx)-1)]; out['span_source']='ink-free locator (windows)'
    else: out['span_source']='his contact strokes'
    for (x0,x1) in spans:
        wmm=(x1-x0)*mmpp
        if wmm>WIDTH_MAX: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='merged span, a contact inside it is missing')); continue
        if wmm<WIDTH_MIN: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='narrower than any crown')); continue
        k,res=cls_of(wmm); h,sdw,w,r,rsd=paper(k)
        derived=wmm*r; spread=float(np.hypot(wmm*rsd,2*CONTACT_ERR_MM*r))
        th,tcov,tspread=stat(tcand,inc,x0,x1)
        sh,scov,sspread=stat(scand,inc,x0,x1)
        thmm=None if th is None else th*mmpp
        shmm=None if sh is None else sh*mmpp
        flags=[]
        for name,val,valspread in (('texture',thmm,None if tspread is None else tspread*mmpp),
                                   ('specular',shmm,None if sspread is None else sspread*mmpp)):
            if val is None: flags.append(f'{name} unmeasured on this tooth (coverage {100*val.__class__ and 0:.0f})' if False else f'{name} unmeasured on this tooth')
            elif abs(derived-val)>spread: flags.append(f'{name} differs beyond paper spread')
        if thmm is None and shmm is None: flags.append('derived only')
        out['teeth'].append(dict(x0=x0,x1=x1,w_px=x1-x0,w_mm=round(wmm,2),cls=k,paper_w=w,paper_resid=round(res,2),
            ratio=round(r,3),sd_h=sdw,derived_mm=round(derived,2),spread_mm=round(spread,2),
            tex_mm=None if thmm is None else round(thmm,2),tex_cov=round(tcov,2),
            tex_spread=None if tspread is None else round(tspread*mmpp,2),
            spec_mm=None if shmm is None else round(shmm,2),spec_cov=round(scov,2),
            spec_spread=None if sspread is None else round(sspread*mmpp,2),flags=flags))
    return out

if __name__=='__main__':
    rows=[run(p) for p in rep if os.path.exists('/downloads/'+photo_for(p))]
    for r in rows:
        print(f"\n{r['plate']}  {r.get('arch')}  mm/px {r.get('mmpp')}  his contacts {r.get('truth_raw')} -> merged {r.get('contacts')}  ink-free {r['inkfree']}")
        if r.get('note'): print('   ',r['note']); continue
        print('    span source:',r.get('span_source'))
        for t in r['teeth']:
            if 'excluded' in t: print(f"    x{t['x0']}-{t['x1']} {t['w_mm']}mm EXCLUDED: {t['excluded']}"); continue
            f=lambda v:' n/a ' if v is None else f'{v:5.2f}'
            print(f"    x{t['x0']:4d}-{t['x1']:4d} w {t['w_mm']:5.2f}mm cls{t['cls']} (paper {t['paper_w']}mm resid {t['paper_resid']:+.2f}) ratio {t['ratio']:.3f}"
                  f" -> derived {t['derived_mm']:5.2f} +-{t['spread_mm']:.2f} | texture {f(t['tex_mm'])} +-{f(t['tex_spread'])} cov {t['tex_cov']:.2f}"
                  f" | specular {f(t['spec_mm'])} +-{f(t['spec_spread'])} cov {t['spec_cov']:.2f} | {'; '.join(t['flags'])}")
    ok=[t for r in rows for t in r['teeth'] if 'w_mm' in t and 'excluded' not in t]
    ex=[t for r in rows for t in r['teeth'] if 'excluded' in t]
    tex=[t for t in ok if t['tex_mm'] is not None]; spe=[t for t in ok if t['spec_mm'] is not None]
    ft=[t for t in tex if abs(t['derived_mm']-t['tex_mm'])>t['spread_mm']]
    fs=[t for t in spe if abs(t['derived_mm']-t['spec_mm'])>t['spread_mm']]
    print(f"\ntotals: {len(ok)} teeth with a width ({len(ex)} spans excluded), {len(tex)} with a texture height, {len(spe)} with a specular height")
    print(f"  texture differs beyond paper spread on {len(ft)}/{len(tex)}; specular on {len(fs)}/{len(spe)}")
    if tex: print('  texture minus derived: median %+.2f mm, range %+.2f to %+.2f'%(
        float(np.median([t['tex_mm']-t['derived_mm'] for t in tex])),
        min(t['tex_mm']-t['derived_mm'] for t in tex), max(t['tex_mm']-t['derived_mm'] for t in tex)))
    if spe: print('  specular minus derived: median %+.2f mm, range %+.2f to %+.2f'%(
        float(np.median([t['spec_mm']-t['derived_mm'] for t in spe])),
        min(t['spec_mm']-t['derived_mm'] for t in spe), max(t['spec_mm']-t['derived_mm'] for t in spe)))
    json.dump(rows,open('/tmp/invert2.json','w'),indent=1)
