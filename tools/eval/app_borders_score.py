"""Score captured app-finder outlines against a plate truth, in photo pixels.

  python3 tools/eval/app_borders_score.py CAPTURE.json TRUTH_JSON

CAPTURE.json = the JSON returned by app_borders_capture.js (paths + draws).
TRUTH_JSON  = {"name": {"truth": [x, ...]}, ...} in 1280-wide photo pixels.
The finder's tooth outlines come back in the photo frame (verified: max x equals the photo width),
so borders are the junctions of the detected outlines, merged within 12 px.
"""
import json, sys
cap = json.load(open(sys.argv[1]))
truth = json.load(open(sys.argv[2]))
OUTLINE = 'rgba(148, 163, 184, 0.7)'
tot = [0, 0, 0]
for name, rec in truth.items():
    tr = rec['truth']
    teeth = []
    for q in cap.get(name, {}).get('paths', []):
        if q['c'] != OUTLINE:
            continue
        xs = [v[0] for v in q['p']]
        e = (round(min(xs), 1), round(max(xs), 1))
        if e not in teeth:
            teeth.append(e)
    teeth.sort()
    raw = sorted([t[0] for t in teeth] + [t[1] for t in teeth])
    mg = []
    for x in raw:
        if mg and x - mg[-1][-1] <= 12:
            mg[-1].append(x)
        else:
            mg.append([x])
    bd = [round(sum(g) / len(g)) for g in mg]
    h12 = sum(1 for t in tr if any(abs(t - b) <= 12 for b in bd))
    h20 = sum(1 for t in tr if any(abs(t - b) <= 20 for b in bd))
    fa = sum(1 for b in bd if not any(abs(t - b) <= 20 for t in tr))
    tot = [tot[0] + h12, tot[1] + h20, tot[2] + fa]
    print('%-5s teeth %d borders %s hits12 %d/%d hits20 %d false %d' % (name, len(teeth), bd, h12, len(tr), h20, fa))
print('TOTAL hits12 %d hits20 %d false %d' % tuple(tot))
