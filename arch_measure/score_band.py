"""Score a tooth-band extractor against the 21 photos.

YOU WRITE ONE FUNCTION. Put it in myband.py:

    import numpy as np
    def band(img_path):
        '''Return (top, bot) arrays of length W, NaN where there is no tooth.

        top[x] = y of the gingival margin at column x
        bot[x] = y of the incisal edge at column x
        Both in pixel coords of the original image, top < bot.
        NaN outside the tooth span. The span must be one contiguous run.
        '''
        ...

Then: python3 score_band.py

It fits the arch model to your band, applies the anatomical gate, and prints
how many photos pass. Reference implementation scores 2 of 21.
"""
import sys, glob, importlib, warnings, os
warnings.filterwarnings('ignore')
import numpy as np
from PIL import Image
import fit_arch, final_fit

PHOTOS = [ '/downloads/' + l.strip() for l in open('/downloads/photos.txt') if l.strip() ]

def build(path, top, bot):
    im = Image.open(path).convert('RGB'); W, H = im.size
    top = np.asarray(top, float); bot = np.asarray(bot, float)
    if top.shape[0] != W: raise ValueError('top must have length W = %d' % W)
    ok = np.isfinite(top) & np.isfinite(bot) & (bot > top + 2)
    if ok.sum() < 60: return None
    xo = np.arange(W)[ok]
    if np.diff(xo).size and np.diff(xo).max() > 0.25*(xo[-1]-xo[0]): return None
    x0, x1 = int(xo.min()), int(xo.max())
    topf = np.convolve(np.interp(np.arange(W), xo, top[ok]), np.ones(5)/5, 'same')
    botf = np.convolve(np.interp(np.arange(W), xo, bot[ok]), np.ones(5)/5, 'same')
    return dict(file=os.path.basename(path), W=W, H=H, box=(0,0,W,H),
                region=[x0, int(np.nanmin(topf[x0:x1+1])), x1, int(np.nanmax(botf[x0:x1+1]))],
                valleys=[], midline=int((x0+x1)//2),
                top=topf, bot=botf, hgt=botf-topf, im=im, mask=None)

def main():
    try:
        mod = importlib.import_module('myband')
    except ImportError:
        print('no myband.py yet, so this is the reference implementation.')
        acc = 0; lines = []
        for p in PHOTOS:
            got = final_fit.run(p)
            if got is None:
                lines.append(f'{os.path.basename(p):24s} no band'); continue
            good, why = final_fit.gate(got)
            acc += good
            lines.append(f"{os.path.basename(p):24s} {('PASS' if good else 'fail:'+why):12s} " +
                         ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in got['fr']['teeth']))
        print('\n'.join(lines))
        print(f'\nSCORE {acc} / {len(PHOTOS)}')
        return acc
    else:
        get = mod.band

    acc = 0; lines = []
    for p in PHOTOS:
        try:
            top, bot = get(p)
        except Exception as e:
            lines.append(f'{os.path.basename(p):24s} ERROR {e}'); continue
        if top is None:
            lines.append(f'{os.path.basename(p):24s} no band'); continue
        r = build(p, top, bot)
        if r is None:
            lines.append(f'{os.path.basename(p):24s} bad band'); continue
        fr = fit_arch.fit(r)
        if fr is None:
            lines.append(f'{os.path.basename(p):24s} no fit'); continue
        good, why = final_fit.gate(dict(r=r, fr=fr))
        acc += good
        lines.append(f"{os.path.basename(p):24s} {('PASS' if good else 'fail:'+why):12s} " +
                     ' '.join(f"{t['fdi']}:{t['ratio']:.2f}" for t in fr['teeth']))
    print('\n'.join(lines))
    print(f'\nSCORE {acc} / {len(PHOTOS)}')
    return acc

if __name__ == '__main__':
    main()
