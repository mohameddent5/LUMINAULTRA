"""Mask truth table: does a mask's crown top and bottom land where his ink says they are?

Per column: his cyan arc is the cervical line (one end of the crown), his red stroke is the
incisal edge (the other end). The mask's first and last enamel row in that column are compared
to those two. Errors in mm, median and worst, per plate, per mask. No contact logic involved.
"""
import numpy as np, json, sys, os
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from contact_finder import clean_image, photo_for, ink_masks, rep, truth, G
from enamel_band import enamel_mask, CROWN_MM
from finder7 import grown_enamel
from finder4 import scale_from, medf
def mmpx_of(p,spans=None):
    if p in G: return float(G[p]['mm_per_px_from_central'])
    est=[]
    for r in rep.get(p,{}).get('rows',[]):
        k=min(max(int(r.get('cls') or 2),1),5); w=r['x1']-r['x0']
        if w>40: est.append(CROWN_MM[k][2]/w)
    return float(np.median(est)) if est else 0.05
rows=[]
for p in rep:
    path='/downloads/'+photo_for(p)
    if not os.path.exists(path): continue
    im=Image.open(path).convert('RGB'); W,H=im.size
    clean,a=clean_image(im)
    cyan,blue,red,pen=ink_masks(a)
    masks={'brightness V>130':enamel_mask(clean)}
    em7,_=grown_enamel(clean); masks['grown gthr24']=em7
    em7b,_=grown_enamel(clean,gthr=45,seed_v=120,exmax=45); masks['grown gthr45 ex45']=em7b
    mmpp=mmpx_of(p)
    out=dict(plate=p,size=[W,H],mmpx=round(mmpp,4),masks={})
    for name,em in masks.items():
        tops=[];bots=[];px_top=[];px_bot=[]
        for x in range(W):
            ys=np.where(em[:,x])[0]
            if len(ys)==0: continue
            cs=np.where(cyan[:,x])[0]; rs=np.where(red[:,x])[0]
            if len(cs):
                yc=float(np.median(cs))
                tops.append(abs(ys.min()-yc)*mmpp); px_top.append(abs(ys.min()-yc))
            if len(rs):
                yr=float(np.median(rs))
                bots.append(abs(ys.max()-yr)*mmpp); px_bot.append(abs(ys.max()-yr))
        out['masks'][name]=dict(n_top=len(tops),n_bot=len(bots),
            top_px=None if not px_top else round(float(np.median(px_top)),1),
            bot_px=None if not px_bot else round(float(np.median(px_bot)),1),
            top_med=None if not tops else round(float(np.median(tops)),2),
            top_worst=None if not tops else round(float(max(tops)),2),
            bot_med=None if not bots else round(float(np.median(bots)),2),
            bot_worst=None if not bots else round(float(max(bots)),2))
    rows.append(out)
    f=lambda v:'  n/a' if v is None else f'{v:6.2f}'
    print(f"{p:10s} mm/px {out['mmpx']}")
    for name,m in out['masks'].items():
        print(f"    {name:18s} top n{m['n_top']:4d} med {f(m['top_med'])}mm/{m['top_px']}px worst {f(m['top_worst'])} | "
              f"bottom n{m['n_bot']:4d} med {f(m['bot_med'])}mm/{m['bot_px']}px worst {f(m['bot_worst'])}")
json.dump(rows,open('/tmp/mask_table.json','w'),indent=1)
for name in ['brightness V>130','grown gthr24','grown gthr45 ex45']:
    tt=[r['masks'][name]['top_med'] for r in rows if r['masks'][name]['top_med'] is not None]
    bb=[r['masks'][name]['bot_med'] for r in rows if r['masks'][name]['bot_med'] is not None]
    if tt: print(f"{name:18s} pooled top median {np.median(tt):.2f} mm over {len(tt)} plates | bottom median {np.median(bb) if bb else float('nan'):.2f} over {len(bb)}")
