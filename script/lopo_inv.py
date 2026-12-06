"""Leave-one-plate-out on the width-to-height inversion.

The ratio in the report comes from the papers, not from these plates, so LOPO here asks a sharper
question: if the ratio had to be learned from the other plates, would the held-out plate's crown
height still come out right? Each fold fits one ratio (median of contiguous height / width over the
training teeth) and predicts the held-out teeth. The paper ratio is scored on the same folds.
"""
import numpy as np, json
D=json.load(open('/tmp/final_inv.json'))
teeth=[]
for r in D:
    for t in r['teeth']:
        if 'w_px' in t and t.get('contig_px') is not None:
            teeth.append(dict(plate=r['plate'],x0=t['x0'],x1=t['x1'],w=t['w_px'],h=t['contig_px'],
                              paper_ratio=t['ratio'],paper_pred=t['derived_px'],spread=t['spread_px']))
print(f'{len(teeth)} teeth on {len(set(t["plate"] for t in teeth))} plates')
rows=[]
for p in sorted(set(t['plate'] for t in teeth)):
    tr=[t for t in teeth if t['plate']!=p]; te=[t for t in teeth if t['plate']==p]
    r=float(np.median([t['h']/t['w'] for t in tr]))
    errs=[t['w']*r-t['h'] for t in te]
    perrs=[t['paper_pred']-t['h'] for t in te]
    rows.append(dict(held_out=p,train_n=len(tr),test_n=len(te),ratio=round(r,3),
                     err=[round(e,1) for e in errs],absmax=round(max(abs(e) for e in errs),1),
                     paper_err=[round(e,1) for e in perrs],paper_absmax=round(max(abs(e) for e in perrs),1),
                     spread=round(te[0]['spread'],1)))
    print(f"hold out {p:10s} train {len(tr)} test {len(te)} ratio {r:.3f} | learned err {rows[-1]['err']} maxabs {rows[-1]['absmax']}px "
          f"| paper err {rows[-1]['paper_err']} maxabs {rows[-1]['paper_absmax']}px | paper spread {rows[-1]['spread']}px")
R=[t['h']/t['w'] for t in teeth]
print(f"pooled learned ratio {np.median(R):.3f} (n={len(R)} teeth), range {min(R):.3f} to {max(R):.3f}")
print(f"paper ratio used: central 1.127, class 4 1.045")
# how often the learned ratio lands within the paper's own band
print(f"learned ratio inside the paper central band 1.00 to 1.25: {int(((np.median(R)>=1.00)&(np.median(R)<=1.25)))}")
json.dump(rows,open('/tmp/lopo_inv.json','w'),indent=1)
