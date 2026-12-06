"""Width from the contacts, height from the papers. The gloss margin as an independent check.

The dependency was inverted here on purpose. Width is the quantity the photographs measure well:
the embrasure locator puts a contact at a median 0.62 mm, worst 0.98 mm, and the width of a tooth
is the distance between two contacts. Height is the hardest quantity in the photograph, so it is
DERIVED from the width through the paper's height-to-width ratio for that tooth class, and carries
that paper's own spread. The gloss margin, where a plate has one, gives a second height from a
different operator; the two are compared and a tooth whose difference exceeds the paper spread is
FLAGGED, never corrected.

Widths come from his own contact strokes where they exist (the labelled segment of each plate); the
ink-free locator's spans are reported separately because it misses contacts and its spans are
therefore windows, not single-tooth widths.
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
from band9 import plate_specular, candidates

CONTACT_ERR_MM=0.62   # measured: pooled median of per-plate medians, finder5
WIDTH_MAX=9.9         # paper central width 8.58 mm + 15%: above this a span is two teeth
WIDTH_MIN=3.0

def paper(k):
    h,sd,w=CROWN_MM[k]
    return h,sd,w,h/w,sd/w

def cls_of(wmm):
    best=min(CROWN_MM, key=lambda k: abs(CROWN_MM[k][2]-wmm))
    return best, CROWN_MM[best][2]-wmm

def run(p):
    path='/downloads/'+photo_for(p)
    im=Image.open(path).convert('RGB'); clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a); arch=arch_of(cyan,red)
    upper=arch=='upper'
    em=enamel_mask(clean); inc=incisal_rows(em,upper); W=clean.size[0]
    m=plate_specular(clean)
    cand,minrun=candidates(m['spec'],em,inc,upper)
    t0=sorted(float(c['x']) for c in cluster(wall_contacts(a)))
    fc=find5(clean)
    foundx=sorted(c['x'] for ar in fc['arches'] for c in ar['contacts'])
    sp=[b-a_ for a_,b in zip(foundx[:-1],foundx[1:])]
    mmpp=float(G[p]['mm_per_px_from_central']) if p in G else (scale_from(sp) or None)
    out=dict(plate=p,arch=arch,mmpp=mmpp,truth_raw=[round(x) for x in t0],found=foundx,spec_cols=int(m['spec'].sum()),teeth=[])
    if mmpp is None:
        out['note']='no scale for this plate'; out['truth']=t0; return out
    # two strokes of one contact wall land 1-2 mm apart; merge within 2 mm into one contact
    t=[]; grp=[]
    for x in t0:
        if grp and (x-grp[-1])*mmpp>2.0: t.append(float(np.mean(grp))); grp=[]
        grp.append(x)
    if grp: t.append(float(np.mean(grp)))
    out['truth']=[round(x) for x in t]
    spans=[(int(t[i]),int(t[i+1])) for i in range(len(t)-1)]
    if not spans and len(foundx)>=2: spans=[(int(foundx[i]),int(foundx[i+1])) for i in range(len(foundx)-1)]
    for (x0,x1) in spans:
        wpx=x1-x0; wmm=wpx*mmpp
        if wmm>WIDTH_MAX: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='merged span, a contact inside is missing')); continue
        if wmm<WIDTH_MIN: out['teeth'].append(dict(x0=x0,x1=x1,w_mm=round(wmm,2),excluded='narrower than any crown, not a tooth')); continue
        k,res=cls_of(wmm); h,sdw,w,r,rsd=paper(k)
        derived=wmm*r
        spread=float(np.hypot(wmm*rsd, 2*CONTACT_ERR_MM*r))
        gh=[abs(inc[x]-cand[x]) for x in range(x0,x1+1) if not np.isnan(cand[x]) and not np.isnan(inc[x])]
        cov=len(gh)/float(max(1,x1-x0+1))
        gloss=None if cov<0.30 else float(np.median(gh))*mmpp
        diff=None if gloss is None else derived-gloss
        if gloss is None: flag='derived only, gloss margin unmeasured on this tooth (coverage %.0f%%)'%(100*cov)
        elif abs(diff)>spread: flag='gloss differs beyond paper spread'
        else: flag='agrees'
        out['teeth'].append(dict(x0=x0,x1=x1,w_px=wpx,w_mm=round(wmm,2),cls=k,paper_w=w,paper_resid=round(res,2),
            ratio=round(r,3),sd_h=sdw,derived_mm=round(derived,2),spread_mm=round(spread,2),
            gloss_mm=None if gloss is None else round(gloss,2),diff_mm=None if diff is None else round(diff,2),
            cov=round(cov,2),flag=flag))
    return out

if __name__=='__main__':
    rows=[run(p) for p in rep if os.path.exists('/downloads/'+photo_for(p))]
    for r in rows:
        print(f"\n{r['plate']}  {r.get('arch')}  mm/px {r.get('mmpp')}  spec cols {r['spec_cols']}  truth contacts {r['truth']}  ink-free {r['found']}")
        if r.get('note'): print('   ',r['note'])
        for t in r['teeth']:
            if 'excluded' in t: print(f"    x{t['x0']}-{t['x1']} {t['w_mm']}mm EXCLUDED {t['excluded']}"); continue
            g='n/a' if t['gloss_mm'] is None else f"{t['gloss_mm']:.2f}"
            d='n/a' if t['diff_mm'] is None else f"{t['diff_mm']:+.2f}"
            print(f"    x{t['x0']:4d}-{t['x1']:4d} w {t['w_mm']:5.2f}mm cls{t['cls']} (paper {t['paper_w']}mm resid {t['paper_resid']:+.2f}) "
                  f"ratio {t['ratio']:.3f} -> h {t['derived_mm']:5.2f} +-{t['spread_mm']:.2f} | gloss {g:>5} diff {d:>6} cov {t['cov']:.2f} | {t['flag']}")
    ok=[t for r in rows for t in r['teeth'] if 'w_mm' in t]
    d=[t['diff_mm'] for t in ok if t['diff_mm'] is not None]
    fl=[t for t in ok if t['flag'].startswith('gloss differs')]
    ng=[t for t in ok if t['gloss_mm'] is None]
    print(f"\ntotals: {len(ok)} teeth with a width, {len(d)} with a gloss check, {len(fl)} flagged beyond paper spread, {len(ng)} derived only")
    if d: print('  diff median %+.2f mm, range %+.2f to %+.2f mm'%(float(np.median(d)),min(d),max(d)))
    json.dump(rows,open('/tmp/invert.json','w'),indent=1)
