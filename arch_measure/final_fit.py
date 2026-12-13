"""Primary path: the Otsu band from reg5, fitted. Fallback: search boxes and
thresholds, but only when the primary fit is anatomically implausible."""
import os, sys, json, warnings
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image
import reg4, reg5, fit_arch, best_fit

def gate(got):
    fr = got['fr']; ts = fr['teeth']
    x0, y0, x1, y1 = got['r']['region']; span = x1 - x0 + 1
    if len(ts) < 6: return False, 'incomplete'
    if not (span/9.0 <= fr['s'] <= span/3.5): return False, 'scale'
    if any(not (0.50 <= t['ratio'] <= 1.05) for t in ts): return False, 'ratio'
    return True, 'ok'

def plausible(ts):
    if len(ts) < 4: return 0.0
    return float(np.mean([1.0 if 0.58 <= t['ratio'] <= 0.98 else 0.0 for t in ts]))

def run(path):
    r = reg5.analyse(path)
    fr = fit_arch.fit(r) if r else None
    if fr and plausible(fr['teeth']) >= 0.5:
        return dict(r=r, fr=fr, how='primary')
    got = best_fit.analyse(path)
    if got and (fr is None or plausible(got['fr']['teeth']) > plausible(fr['teeth'])):
        got['how'] = 'fallback'
        return got
    if fr:
        return dict(r=r, fr=fr, how='primary-lowconf')
    return None

if __name__ == '__main__':
    rows = []
    for f in sys.argv[1:]:
        got = run(f)
        if got is None:
            print(f'{os.path.basename(f):24s} FAIL'); continue
        fr = got['fr']; ts = fr['teeth']
        ok = sum(1 for t in ts if 0.58 <= t['ratio'] <= 0.98)
        good, why = gate(got)
        print(f"{fr['file']:24s} {got['how']:16s} {('ACCEPT' if good else 'REFUSE:'+why):13s} s={fr['s']:6.1f} ok={ok}/{len(ts)} " +
              ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in ts))
        fit_arch.overlay(got['r'], fr, '/tmp/o8_'+os.path.basename(f).replace('.jpg','.png'))
        rows.append(dict(file=fr['file'], how=got['how'], accepted=gate(got)[0], reason=gate(got)[1], midline=fr['midline'], s=fr['s'], teeth=ts))
    json.dump(rows, open('/downloads/autolabel.json','w'), indent=1)
    print('ran', len(rows), 'of', len(sys.argv)-1)
