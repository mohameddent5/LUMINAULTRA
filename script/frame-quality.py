#!/usr/bin/env python3
"""Frame-quality gate: can this photograph support a measurement at all?

Run before anything else in the chain. Two numbers, both from the page's enamel mask at its own resolution:
  crown height in px   the median longest enamel run per column, i.e. how tall a visible crown is in this frame
  pixels per millimetre  crown height / 10.5 mm, a central crown's height
and a verdict. The threshold is provisional: it comes from two calibrated overlays (6.1 px/mm on image-1e006c25, which is
visibly too small to read, and 11.4 px/mm on the app's own overlay), not from a clinical study, so it must be re-derived
before it is quoted to anyone. A refusal costs a retake; a wrong number costs a patient.

STATUS: the measurement is not usable yet, and this is written down so the next pass does not repeat it.
 - the median longest run per column under-reads badly: it refuses image-b073d815 at 3.43 px/mm and image-333f1ae5 at
   9.90, where the chain demonstrably measures crowns (b073d815's centrals are 115 px wide, 135 px tall), because most
   columns of a quarter-resolution mask sit at the arch edges where the run is short.
 - the chain's own crownH (the tallest quarter of runs) over-reads on exactly the frames that need refusing:
   image-1e006c25 comes out at 148 px of crown, 14 px/mm, when its outlined crowns are 64 px and Main measured the frame at
   6.1 px/mm. The statistic is inflated by the same lip-and-skin read that poisons the enamel row.
So neither statistic can carry the gate. The next attempt should take the crown height from the masks the chain produces,
or from the page's own heightPx, and validate the threshold on the two calibrated frames (6.1 px/mm refuse, 11.4 measure).
"""
import json, sys
import numpy as np

CENTRAL_MM = 10.5
MIN_PX_PER_MM = 8.0

def read(probe):
    d = json.load(open(probe))
    ms = d['maskSmall']; w, h, step = ms['w'], ms['h'], ms['step']
    a = np.array(ms['data'], dtype=np.uint8).reshape(h, w)
    hs, cols = [], 0
    for x in range(w):
        col = a[:, x]; run = -1; best = 0
        for y in range(h):
            if col[y] and run < 0: run = y
            if (not col[y] or y == h - 1) and run >= 0:
                e = y if col[y] else y - 1
                best = max(best, e - run); run = -1
        if best > 0:
            hs.append(best * step); cols += 1
    if not hs: return None
    crown_px = float(np.median(hs))
    return dict(crown_px=round(crown_px, 1), cols=cols,
                px_per_mm=round(crown_px / CENTRAL_MM, 2),
                mm_per_px=round(CENTRAL_MM / crown_px, 3) if crown_px else None)

for tag, probe in [(a.split('=')[0], a.split('=')[1]) for a in sys.argv[1:]]:
    r = read(probe)
    if not r: print(f"{tag:10s} no enamel read at all -> REFUSE"); continue
    verdict = "MEASURE" if r['px_per_mm'] >= MIN_PX_PER_MM else "REFUSE (too small: retake closer or at higher resolution)"
    print(f"{tag:10s} crown {r['crown_px']:6.1f} px  {r['px_per_mm']:5.2f} px/mm  {r['mm_per_px']} mm/px  cols {r['cols']:4d}  -> {verdict}")
