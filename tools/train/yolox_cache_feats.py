"""Cache the frozen COCO backbone's FPN features once, so the head can train for many epochs on CPU."""
import sys, os, json, torch, numpy as np
sys.path.insert(0, '/tmp')
import yolox_common
from yolox_common import Exp
from PIL import Image

OUT = '/tmp/feat'
os.makedirs(OUT, exist_ok=True)
exp = Exp(); m = exp.get_model(); m.eval()
sd = torch.load('/tmp/yw/yolox_tiny.pth', map_location='cpu')['model']
tgt = m.state_dict()
sd = {k: v for k, v in sd.items() if k in tgt and tgt[k].shape == v.shape}
missing = [k for k in tgt if k not in sd]
print('loaded', len(sd), 'of', len(tgt), 'missing', len(missing), flush=True)
m.load_state_dict(sd, strict=False)
imgs = sorted(os.listdir('/tmp/pkg/images/train'))
for i, name in enumerate(imgs):
    dst = f'{OUT}/{name}.npz'
    if os.path.exists(dst):
        continue
    im = Image.open(f'/tmp/pkg/images/train/{name}').convert('RGB')
    a = torch.from_numpy(np.asarray(im, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0)
    with torch.no_grad():
        f = m.backbone(a)
    np.savez_compressed(dst, **{f'p{k}': v.half().numpy() for k, v in enumerate(f)})
    if i % 100 == 0:
        print(i, name, flush=True)
print('cached', len(os.listdir(OUT)))
