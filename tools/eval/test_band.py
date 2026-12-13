"""Old vs new band on synthetic masks. Run: python3 test_band.py"""
import numpy as np
from scipy import ndimage as ndi
from band import keep_tooth_components, estimate_band

def old_band(m):
    lab, n = ndi.label(m)
    sizes = ndi.sum(m, lab, range(1, n + 1)); m = ndi.binary_fill_holes(lab == 1 + int(np.argmax(sizes)))
    rows = m.sum(1); ymid = np.where(rows > 0.35 * rows.max())[0]
    y0, y1 = ymid.min(), ymid.max(); return int(y0), int(y0 + 0.7 * (y1 - y0)), int(y1 - y0)

def new_band(m):
    return estimate_band(keep_tooth_components(m))

def base():
    m = np.zeros((400, 800), bool); m[150:250, 150:650] = True; return m   # true band rows 150..249
cases = {}
cases["clean"] = base()
m = base(); m[100:106, 20:790] = True; cases["wide spurious row"] = m       # lip merged, one very wide row
m = base(); m[:, 390:410] = False; cases["split by dark gap"] = m           # two components
m = base(); m[150:175, 150:650] = False; m[150:175, 150:200] = True; cases["patchy top (gum line)"] = m
m = np.zeros((400, 800), bool); m[150:250, 275:525] = True; m[100:106, 5:795] = True
cases["narrow teeth + wide merged row"] = m
m = np.zeros((400, 800), bool); m[150:190, 150:650] = True; m[195:250, 200:500] = True
cases["dark line splits band"] = m
print(f"{'case':24s} old(y0,y1,full_h)      new(y0,y1,full_h,ok)")
for k, m in cases.items():
    try: o = old_band(m)
    except Exception as e: o = ("err",)
    b = new_band(m); print(f"{k:24s} {str(o):22s} {(b.y0, b.y1, b.full_y1 - b.full_y0, b.ok)}  {b.notes}")
# assertions: new full band must cover >= 90% of the true 100 rows on the first three cases
for k in ["clean", "wide spurious row", "split by dark gap", "narrow teeth + wide merged row", "dark line splits band"]:
    b = new_band(cases[k]); assert b.ok and (b.full_y1 - b.full_y0) >= 90, (k, b)
assert not estimate_band(np.zeros((400, 800), bool)).ok
print("assertions passed")
