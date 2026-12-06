"""Enamel extent per tooth: the vertical band the crown occupies, from the photo alone.
No marks used. Local only."""
import json, os, sys
import numpy as np
from PIL import Image

CROWN_MM = {  # clinical crown height mm, SD (Abdulkarim 2025), and crown width mm for the ratio
    1: (9.67, 1.09, 8.58),  # central
    2: (8.12, 1.22, 6.69),  # lateral
    3: (9.13, 1.19, 7.69),  # canine
    4: (7.37, 0.74, 7.05),  # first premolar (width approx, ratio use only)
    5: (6.81, 0.98, 6.60),  # second premolar
}

def enamel_mask(im):
    a = np.asarray(im.convert('HSV')).astype(int)
    H, S, V = a[..., 0], a[..., 1], a[..., 2]
    # tooth enamel: bright and only lightly saturated, and not the pink/red of gum or lip
    reddish = ((H < 22) | (H > 232)) & (S > 70)
    return (V > 130) & (S < 115) & ~reddish

def band_for_span(mask, x0, x1, min_share=0.2):
    w = x1 - x0
    inner = mask[:, x0 + int(w * 0.15): x1 - int(w * 0.15)]
    if inner.shape[1] < 4:
        return None
    counts = inner.sum(axis=1)
    thr = max(3, int(inner.shape[1] * min_share))
    rows = counts >= thr
    # longest contiguous run of enamel rows
    best = None; start = None
    for y, on in enumerate(rows):
        if on and start is None: start = y
        elif not on and start is not None:
            if best is None or y - start > best[1] - best[0]: best = (start, y)
            start = None
    if start is not None and (best is None or len(rows) - start > best[1] - best[0]):
        best = (start, len(rows))
    return best

def main():
    tw = json.load(open('/tmp/truth_work.json'))
    pt = json.load(open('/tmp/plate-truth.json'))
    names = [k for k, v in tw.items() if v.get('status') == 'eye-checked'] + ['ex4', 'ex3', 'ex5x', 'ex6x']
    out = {}
    for name in names:
        rec = tw.get(name) or pt.get(name)
        if not rec: continue
        photo = rec.get('photo') or ('image-%s.jpg' % name)
        p = '/downloads/' + photo
        if not os.path.exists(p):
            print('SKIP', name, 'no photo'); continue
        im = Image.open(p).convert('RGB'); W, H = im.size
        mask = enamel_mask(im)
        borders = sorted(rec['truth'])
        spans = [(x0, x1) for x0, x1 in zip(borders[:-1], borders[1:]) if x1 - x0 >= 20]
        n = len(spans) + 1
        teeth = []
        for i, (x0, x1) in enumerate(spans):
            # tooth index from the midline: crude but enough for the paper ratio
            mid = n / 2.0
            k = int(abs(i + 1 - mid)) + 1
            k = min(max(k, 1), 5)
            b = band_for_span(mask, x0, x1)
            if not b: continue
            y0, y1 = b
            wpx = x1 - x0
            hpx = y1 - y0
            hmm, sdmm, wmm = CROWN_MM[k]
            expected = wpx * (hmm / wmm)
            tol = wpx * (sdmm / wmm)
            dev = hpx - expected
            cropped = x0 < 8 or x1 > W - 8
            teeth.append({'x0': x0, 'x1': x1, 'cropped': cropped, 'y0': int(y0), 'y1': int(y1), 'w_px': wpx, 'h_px': hpx,
                          'tooth_class': k, 'expected_h_px': round(expected, 1), 'tol_px': round(tol, 1),
                          'dev_px': round(dev, 1),
                          'verdict': 'cropped' if cropped else ('inside' if abs(dev) <= tol else ('short' if dev < 0 else 'tall'))})
        out[name] = {'photo': photo, 'size': [W, H], 'teeth': teeth}
        flag = [t for t in teeth if t['verdict'] != 'inside']
        print('%-10s teeth %2d  outside paper band %2d  median h_px %s' % (
            name, len(teeth), len(flag), int(np.median([t['h_px'] for t in teeth])) if teeth else '-'))
    json.dump(out, open('/tmp/enamel_bands.json', 'w'), indent=1)

if __name__ == '__main__':
    main()
