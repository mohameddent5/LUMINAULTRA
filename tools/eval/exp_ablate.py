import pickle, numpy as np
from tooth_cut import segment
from boundary_eval import metrics, paired
CACHE = pickle.load(open('/tmp/synth_cache.pkl','rb'))
V = {"A unary only (mu=0)":            dict(mu=0.0, beta=4.0, floor=0.2),
     "B uniform smoothing (no edges)": dict(mu=3.0, beta=0.0, floor=1.0),
     "C full cut (tuned)":             dict(mu=3.0, beta=4.0, floor=0.2),
     "D full cut, floor=0 (no floor)": dict(mu=3.0, beta=4.0, floor=0.0)}
for name, hard in (("normal", False), ("hard", True)):
    res = {k: [] for k in V}
    for sd in range(100, 140):
        img, gt = CACHE[(hard, sd)]
        for k, kw in V.items():
            m, _ = segment(img, **kw); res[k].append(metrics(m, gt))
    print(f"\nHELD-OUT {name} (40 photos)   F1@2px   IoU    ASSD   HD95")
    for k in V: print(f"  {k:32s} {np.mean([r['f1'] for r in res[k]]):.3f}  {np.mean([r['iou'] for r in res[k]]):.3f}  {np.mean([r['assd'] for r in res[k]]):5.2f}  {np.mean([r['hd95'] for r in res[k]]):6.2f}")
    for a, b in (("A unary only (mu=0)", "C full cut (tuned)"), ("B uniform smoothing (no edges)", "C full cut (tuned)"), ("D full cut, floor=0 (no floor)", "C full cut (tuned)")):
        p = paired([r["assd"] for r in res[a]], [r["assd"] for r in res[b]])
        print(f"  ASSD {b[:1]} vs {a[:1]}: change {p['mean_change']:+.2f}px t={p['t']:+.1f} better {p['better']} worse {p['worse']}")
