"""score_margins.py picker_export.json scan.stl -> how far the auto gum-line detector is from YOUR margins.
Paste the JSON the picker exports into a file and run this."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_picker import build_data
mine = {r["tooth"]: r for r in json.load(open(sys.argv[1]))}
teeth, _ = build_data(sys.argv[2]); err = []
print("tooth type  auto_H  your_H  error")
for i, t in enumerate(teeth, 1):
    m = mine.get(i)
    if m is None: continue
    e = t["auto"] - m["height_mm"]; err.append(e)
    print(f"{i:3d}  {t['name']:4s}  {t['auto']:5.1f}  {m['height_mm']:5.1f}  {e:+5.1f}{'  (edited)' if m['edited'] else ''}")
err = np.array(err)
print(f"\nmean abs error {np.abs(err).mean():.2f} mm | worst {np.abs(err).max():.2f} mm | bias {err.mean():+.2f} mm")
post = [abs(e) for e, t in zip(err, teeth) if t['name'] in ('M1', 'PM1', 'PM2')]
ant = [abs(e) for e, t in zip(err, teeth) if t['name'] in ('CI', 'LI', 'C')]
if post and ant: print(f"anterior MAE {np.mean(ant):.2f} mm | posterior MAE {np.mean(post):.2f} mm")
