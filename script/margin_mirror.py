"""Margin for a tooth whose own mask cannot see one side: take the partner's.

Maxillary centrals are a near mirror pair across the midline, which is what a dentist uses when one
side is unreadable. For a tooth T with a partner P sharing the midline contact, T's margin at
fraction f from that contact is P's measured margin at the same fraction, scaled by the width ratio
w_T/w_P. Order of preference per column: T measured, then P mirrored, then the paper scallop. Every
column carries its source, so a render can say measured, mirrored or paper and never draw a stroke
that came from nothing.
"""
import numpy as np

def profile(em,inc,x0,x1,upper,midline):
    """height above the incisal row per column, plus confidence and the fraction from the midline"""
    from margin_scallop import runs, confident
    top,edge=runs(em,inc,x0,x1,upper)
    conf,mad=confident(top,edge)
    n=len(top); corner=max(2,int(0.08*n))
    conf[:corner]=False; conf[-corner:]=False
    h=np.where(np.isfinite(top),np.abs(inc[x0:x1+1]-top),np.nan)
    x=np.arange(x0,x1+1,dtype=float)
    f=np.abs(x-midline)/max(1.0,abs(x1-x0))
    return dict(x=x,h=h,conf=conf,f=f,w=abs(x1-x0),x0=x0,x1=x1,top=top)

def combine(A,B):
    """A and B are partners across the midline. Returns per-tooth margin height with a source label."""
    out={}
    for T,P in ((A,B),(B,A)):
        h=np.full(len(T['x']),np.nan); src=np.array(['none']*len(T['x']),dtype=object)
        h[T['conf']]=T['h'][T['conf']]; src[T['conf']]='measured'
        # mirror the partner: same fraction from the midline, scaled by the width ratio
        if P['conf'].sum()>=10:
            scale=T['w']/float(P['w'])
            pf=P['f'][P['conf']]; ph=P['h'][P['conf']]
            o=np.argsort(pf); pf=pf[o]; ph=ph[o]
            for j in range(len(T['x'])):
                if src[j]=='measured': continue
                if pf[0]<=T['f'][j]<=pf[-1]:
                    h[j]=float(np.interp(T['f'][j],pf,ph))*scale; src[j]='mirrored'
        out[(T['x0'],T['x1'])]=dict(h=h,src=src,w=T['w'],top=T['top'],x=T['x'])
    return out
