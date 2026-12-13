"""dsd_fix.py - fixes for the three known failures of the first prototype.
 1. gingival_height(): crown height from the corner in the labial profile (two-line fit)
 2. contact_widths():  mesiodistal width between contact regions, chord along the arch tangent
 3. (autotune + QA flags live in dsd_pipeline.py)
Units mm. Needs prep.prep() output D."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.ndimage import gaussian_filter1d

def labial_profile(D, t, half=1.5, dz=0.4):
    """Outermost labial surface x(z) through the middle of tooth t."""
    P,S,sg,e = D['P'],D['S'],D['signed'],D['edges']
    mid=(e[t]+e[t+1])/2
    sel=(abs(S-mid)<half)&(abs(sg)<14)
    z=P[sel,2]; x=sg[sel]
    ztip=np.percentile(z,1)
    zs=np.arange(ztip+1.0, ztip+20, dz); xs=np.full(len(zs),np.nan)
    for i,z0 in enumerate(zs):
        b=(z>=z0-dz/2)&(z<z0+dz/2)&(x>-3)          # labial half only
        if b.sum()>=2: xs[i]=np.percentile(x[b],92)
    ok=~np.isnan(xs)
    if ok.sum()<14: return None
    xs=np.interp(np.arange(len(zs)),np.where(ok)[0],xs[ok])
    return ztip, zs, gaussian_filter1d(xs,1.0)

def gingival_height(D, t, hmin=4.5, hmax=13.0, sigma=1.5):
    """Margin = FIRST strong concave point of the labial profile x(z) between hmin and hmax
    below the tip (crown face is convex, the sulcus is concave). Plaster-base wall excluded:
    it starts where the outward extent jumps by >2.5 mm per mm of depth, searched only below ztip+9."""
    from scipy.signal import find_peaks
    pr = labial_profile(D, t)
    if pr is None: return np.nan, None
    ztip, zs, xs = pr
    g = np.gradient(xs, zs)
    jump = np.where((g > 2.5) & (zs > ztip + 9))[0]
    zbase = zs[jump[0]] if len(jump) else zs[-1] + 1
    keep = zs < zbase - 0.4
    z, x = zs[keep], gaussian_filter1d(xs[keep], sigma)
    if len(z) < 10: return np.nan, None
    d2 = np.gradient(np.gradient(x, z), z)
    win = (z >= ztip + hmin) & (z <= min(ztip + hmax, zbase - 0.8))
    if win.sum() < 4: return np.nan, None
    idx = np.where(win)[0]; seg = d2[idx]
    pk, _ = find_peaks(seg, height=0.25 * seg.max())
    if len(pk) == 0: pk = [int(np.argmax(seg))]
    strong = [p for p in pk if seg[p] >= 0.5 * seg.max()]
    cands = [(z[idx[p]] - ztip, seg[p]) for p in pk]
    pk = strong if strong else list(pk)
    i = idx[pk[0]]                                  # shallowest strong concavity = first margin
    conf = seg.max() / (np.std(seg) + 1e-9)
    return z[i] - ztip, dict(ztip=ztip, zg=z[i], conf=conf, zs=zs, xs=xs, zbase=zbase, npeaks=len(pk), cands=cands)

def contact_widths(D):
    """Width of tooth t = distance between its two contact regions, along the arch tangent.
    Contact region = occlusal-most vertices (z within 2.5 mm of tip) in a thin slab at each cut."""
    P,S,off,e,curve,s=D['P'],D['S'],D['info']['off'],D['edges'],D['curve'],D['s']
    ztip=np.percentile(P[(off<10)&(P[:,2]<9),2],2)
    B=[]
    for x in e:
        pt=np.full(2,np.nan)
        for slab,dz in ((0.4,4.0),(0.8,5.0),(1.2,6.0),(1.8,7.0)):     # widen until enough vertices
            sel=(abs(S-x)<slab)&(off<6)&(P[:,2]<ztip+dz)
            if sel.sum()>=10: pt=P[sel,:2].mean(0); break
        B.append(pt)
    B=np.array(B); w=[]
    for t in range(len(e)-1):
        j=np.argmin(abs(s-(e[t]+e[t+1])/2)); tg=curve[min(j+5,len(curve)-1)]-curve[max(j-5,0)]; tg/=np.linalg.norm(tg)
        w.append(abs((B[t+1]-B[t])@tg))
    return np.array(w)

REF={ # textbook upper-crown means (mm), used only for QA flags, never to tune
 "CI":(8.5,10.5),"LI":(6.5,9.0),"C":(7.5,10.0),"PM1":(7.0,8.5),"PM2":(6.5,8.0),"M1":(10.0,7.5)}


def symmetric_pass(H, infos, names, tol=1.5):
    """H: heights per tooth label, infos: dicts from gingival_height. For left/right partners that
    disagree by > tol mm, re-pick the weaker one's candidate nearest to the partner. Returns H2, flags."""
    H2=list(H); flags={}
    n=len(H); 
    for t in range(1, n//2):
        u=n-1-t
        if infos[t] is None or infos[u] is None or np.isnan(H[t]) or np.isnan(H[u]): continue
        if abs(H[t]-H[u])<=tol: continue
        weak = t if infos[t]['conf']<infos[u]['conf'] else u; strongr = u if weak==t else t
        c=[h for h,_ in infos[weak]['cands']]
        if c:
            new=min(c,key=lambda h:abs(h-H[strongr]))
            if abs(new-H[strongr])<abs(H[weak]-H[strongr]): H2[weak]=new; flags[weak]="re-picked via symmetry"
        if abs(H2[t]-H2[u])>tol: flags[weak]=flags.get(weak,"")+" still asymmetric: check by hand"
    return H2, flags
