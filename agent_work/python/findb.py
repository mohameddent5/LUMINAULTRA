import numpy as np
from scipy.signal import find_peaks
top=np.load('top.npy'); bot=np.load('bot.npy')
X0=380
xs=np.arange(X0,X0+len(top))
# gum papillae = local MAXIMA of top (y larger = lower down)
pk,pr=find_peaks(top,distance=28,prominence=5)
print('gum papilla dips (x, depth):')
for i,p in enumerate(pk):
    if 380<=xs[p]<=900: print('  x=%d  y=%d  prom=%.1f'%(xs[p],top[p],pr['prominences'][i]))
print('incisal notches = local MAXIMA of bot:')
pk2,pr2=find_peaks(bot,distance=28,prominence=4)
for i,p in enumerate(pk2):
    if 380<=xs[p]<=900: print('  x=%d  y=%d  prom=%.1f'%(xs[p],bot[p],pr2['prominences'][i]))
print()
for x in range(390,900,10):
    j=x-X0
    print('%4d top=%4d bot=%4d h=%3d'%(x,top[j],bot[j],bot[j]-top[j]))
