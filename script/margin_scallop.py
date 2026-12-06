"""The gingival margin as a scallop anchored where we measured something.

The contiguous enamel run measures the margin on the columns where it stops cleanly and runs into
gum where the mask's brightness merges enamel with the papilla. Rather than fit a spline across the
arch, each tooth gets its own curve with the anatomy built in: the margin dips at both contacts,
where the papillae are and where the locator puts a measured point, and rises to a single zenith
between them. That is three parameters fitted to the confident columns only, a parabola with its
vertex inside the tooth, and it carries the columns where the run ran into gum.

Reported per tooth: columns carried, the zenith row and its offset from the tooth centre as a
fraction of width (Chu 2009 puts the central zenith about 0.11 of width distal of the axis, which is
an independent check on the fit), and a flag when more than a third of the columns are carried,
because then the curve is the measurement and the photograph is decoration.
"""
import numpy as np

def runs(em,inc,x0,x1,upper,gap=3):
    H,W=em.shape; step=-1 if upper else 1
    top=np.full(x1-x0+1,np.nan); hit_edge=np.zeros(x1-x0+1,bool)
    for j,x in enumerate(range(x0,x1+1)):
        if np.isnan(inc[x]): continue
        y=int(inc[x]); y0=y; miss=0
        while 0<=y<H:
            if em[y,x]: y0=y; miss=0
            else:
                miss+=1
                if miss>gap: break
            y+=step
        top[j]=y0; hit_edge[j]=(y0<=1 or y0>=H-2)
    return top,hit_edge

def confident(top,hit_edge,win=15,k=3.0):
    n=len(top); c=np.isfinite(top)&~hit_edge
    med=np.full(n,np.nan)
    for j in range(n):
        lo=max(0,j-win//2); hi=min(n,j+win//2+1)
        seg=top[lo:hi]; seg=seg[np.isfinite(seg)]
        if len(seg)>=5: med[j]=float(np.median(seg))
    dev=np.abs(top-med)
    mad=float(np.nanmedian(dev[c]))*1.4826 if c.sum()>10 else 2.0
    return c & (dev<=k*max(mad,2.0)), max(mad,2.0)

def fit_parabola(x,y):
    """y = yz + a |x-xz|^p, a>0, vertex inside the data, p fitted over 1.0 to 3.0.

    p is fitted rather than fixed at 2 because the measured margin on a close-up is closer to a
    straight ramp away from the zenith than to a parabola; p=2 forced a 10 to 20 px residual on the
    first attempt. The vertex is the zenith and it is allowed to sit near a contact, which is what
    the photographs show, and a>0 keeps the dip at both ends.
    """
    m=np.ones(len(x),bool)
    best=None
    lo,hi=x.min(),x.max(); w=hi-lo
    for _ in range(4):
        if m.sum()<10: break
        xs,ys=x[m],y[m]
        bb=None
        for xz in np.linspace(lo+0.02*w,hi-0.02*w,40):
            for pp in (1.0,1.2,1.4,1.7,2.0,2.4,3.0):
                d=np.abs(xs-xz)**pp
                A2=np.vstack([np.ones_like(xs),d]).T
                c2,*_=np.linalg.lstsq(A2,ys,rcond=None)
                if c2[1]<=1e-9: continue
                r=ys-A2@c2; s=float(np.sum(r*r))
                if bb is None or s<bb[0]: bb=(s,xz,c2[0],c2[1],pp)
        if bb is None: return None
        _,xz,yz,a,pp=bb
        pred=yz+a*np.abs(x-xz)**pp
        r=y-pred; mad=float(np.median(np.abs(r[m])))*1.4826
        nm=np.abs(r-np.median(r[m]))<=3*max(mad,2.0)
        if nm.sum()<max(10,0.25*len(x)): break
        best=(yz,xz,a,mad,pp)
        if (nm==m).all(): break
        m=nm
    if best is None: return None
    yz,xz,a,mad,pp=best
    return dict(yz=yz,xz=xz,a=a,mad=mad,p=pp,inliers=m)

def tooth_margin(em,inc,x0,x1,upper):
    top,edge=runs(em,inc,x0,x1,upper)
    conf,mad=confident(top,edge)
    n=len(conf); corner=max(2,int(0.08*n))
    conf[:corner]=False; conf[-corner:]=False
    xs=np.arange(x0,x1+1,dtype=float)
    fit=fit_parabola(xs[conf],top[conf]) if conf.sum()>=10 else None
    out=dict(x0=x0,x1=x1,measured=int(np.isfinite(top).sum()),confident=int(conf.sum()),carried=None,
             zenith_row=None,zenith_off=None,flag=False,margin=top.copy(),curve=None)
    if fit is None:
        out['carried']=int(np.isfinite(top).sum()); out['flag']=True
        return out
    curve=fit['yz']+fit['a']*np.abs(xs-fit['xz'])**fit['p']
    resid=top-curve
    off=np.isfinite(top)&(np.abs(resid)>3*max(fit['mad'],2.0))
    margin=np.where(off,curve,top)
    margin=np.where(np.isfinite(margin),margin,curve)
    out.update(curve=curve,margin=margin,carried=int(off.sum()),p=float(fit['p']),
               zenith_row=float(fit['yz']),a=float(fit['a']),xz=float(fit['xz']),mad=float(fit['mad']))
    w=x1-x0
    out['zenith_off']=float((fit['xz']-x0)/w)
    out['flag']=out['carried']>max(0.34*np.isfinite(top).sum(),1)
    return out
