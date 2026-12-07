#!/usr/bin/env python3
"""PROTOTYPE: notch detection on the incisal-edge trace, the crude version kept for comparison.

17 notches for 5 real contacts on image-333f1ae5 - the precision argument for moving to the set-selection formulation in
script/embrasure-select.py.
"""
import numpy as np, json
from PIL import Image, ImageOps
from scipy import ndimage as ndi
from scipy.signal import find_peaks

spec=json.load(open('/tmp/spec-arch.json'))
frames={f['tag']:f for f in spec['frames'] if 'teeth' in f}

def analyse(tag, ywin):
    f=frames[tag]
    im=ImageOps.exif_transpose(Image.open(f['file'])).convert('RGB'); W,H=im.size
    hsv=np.asarray(im.convert('HSV')).astype(int); S,V=hsv[...,1],hsv[...,2]
    t=f['teeth']
    edges=[]
    for k in t: edges.append((k['cx']-k['w']/2, k['cx']+k['w']/2))
    drawn=[(edges[i][1]+edges[i+1][0])/2 for i in range(len(edges)-1)]
    x0=int(min(e[0] for e in edges)); x1=int(max(e[1] for e in edges))
    y0,y1=ywin
    enamel=(V>110)&(S<110)
    yedge=np.full(W,-1)
    for x in range(x0,x1):
        col=enamel[y0:y1,x]
        if not col.any(): continue
        lab,n=ndi.label(col)
        if n==0: continue
        # the enamel run that contains the most enamel in this column (the crowns)
        sizes=ndi.sum(col,lab,range(1,n+1))
        k=int(np.argmax(sizes))+1
        idx=np.where(lab==k)[0]
        yedge[x]=y0+idx.max()
    ok=yedge>0
    xs=np.where(ok)[0]
    if len(xs)<50: return tag,drawn,[],None
    ys=ndi.uniform_filter1d(yedge[xs].astype(float), 9)
    prom=max(4.0, 0.035*(y1-y0))
    peaks,props=find_peaks(-ys, prominence=prom, distance=int(0.22*np.median([k['w'] for k in t])))
    notch=[int(xs[p]) for p in peaks]
    # nearest drawn contact for each notch, and vice versa
    d=[min(abs(n-c) for c in drawn) for n in notch] if notch else []
    dv=[min(abs(n-c) for n in notch) for c in drawn] if notch else []
    scale=np.median([k['w'] for k in t])
    return tag, [round(c) for c in drawn], notch, (round(float(np.median(d)),1) if d else None, [round(x) for x in dv], round(scale))

for tag,ywin in [('new1',(1150,1900)),('out1',(300,620)),('p333',(600,900))]:
    tag,drawn,notch,stats=analyse(tag,ywin)
    print('==',tag)
    print('   drawn contacts', drawn)
    print('   notches found  ', notch)
    print('   median |notch-drawn| px', stats[0] if stats else None, ' per-contact nearest notch dist', stats[1] if stats else None, ' median crown', stats[2] if stats else None)
