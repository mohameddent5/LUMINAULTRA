"""Shared CPU shims + exp for the YOLOX fine-tune (YOLOX 0.3.0 assumes CUDA)."""
import sys, types, contextlib
import torch
tv = types.ModuleType('torchvision'); tv.__version__ = '0.0'
_tvops = types.ModuleType('torchvision.ops')
def _nms(boxes, scores, iou_thres):
    import numpy as np
    b = boxes.cpu().numpy(); sc = scores.cpu().numpy()
    order = sc.argsort()[::-1]; keep = []
    while order.size:
        i = order[0]; keep.append(int(i))
        if order.size == 1: break
        rest = order[1:]
        xx1 = np.maximum(b[i,0], b[rest,0]); yy1 = np.maximum(b[i,1], b[rest,1])
        xx2 = np.minimum(b[i,2], b[rest,2]); yy2 = np.minimum(b[i,3], b[rest,3])
        w = np.clip(xx2-xx1, 0, None); h = np.clip(yy2-yy1, 0, None)
        inter = w*h
        a1 = (b[i,2]-b[i,0])*(b[i,3]-b[i,1]); a2 = (b[rest,2]-b[rest,0])*(b[rest,3]-b[rest,1])
        order = rest[inter/np.maximum(a1+a2-inter, 1e-9) <= iou_thres]
    return torch.tensor(keep, dtype=torch.long)
_tvops.nms = _nms
tv.ops = _tvops
sys.modules['torchvision'] = tv; sys.modules['torchvision.ops'] = _tvops
tb = types.ModuleType('torch.utils.tensorboard')
class SW:
    def __init__(self, *a, **k): pass
    def add_scalar(self, *a, **k): pass
    def close(self): pass
tb.SummaryWriter = SW; sys.modules['torch.utils.tensorboard'] = tb
torch.utils.tensorboard = tb
torch.cuda.set_device = lambda *a, **k: None
torch.cuda.is_available = lambda: False
class _NullStream:
    def wait_stream(self, *a, **k): pass
    def record_stream(self, *a, **k): pass
    def synchronize(self, *a, **k): pass
torch.cuda.Stream = lambda *a, **k: _NullStream()
torch.cuda.current_stream = lambda *a, **k: _NullStream()
torch.cuda.stream = lambda *a, **k: contextlib.nullcontext()
torch.cuda.synchronize = lambda *a, **k: None
torch.Tensor.cuda = lambda self, *a, **k: self
torch.Tensor.record_stream = lambda self, *a, **k: None
torch.nn.Module.cuda = lambda self, *a, **k: self

from yolox.exp import Exp as BaseExp
class Exp(BaseExp):
    def __init__(self):
        super().__init__()
        self.depth = 0.33
        self.width = 0.375
        self.num_classes = 1
        self.data_dir = '/tmp/yoloxdata/teeth'
        self.train_ann = 'instances_train2017.json'
        self.val_ann = 'instances_val2017.json'
        self.input_size = (512, 512)
        self.multiscale_range = 0
        self.mosaic_prob = 0.0
        self.mixup_prob = 0.0
        self.enable_mixup = False
        self.mosaic_scale = (0.3, 1.0)
        self.hsv_prob = 0.3
        self.flip_prob = 0.5
        self.degrees = 0.0
        self.translate = 0.1
        self.shear = 0.0
        self.max_epoch = 12
        self.warmup_epochs = 1
        self.no_aug_epochs = 0
        self.eval_interval = 1000
        self.print_interval = 20
        self.exp_name = 'teeth_tiny'
        self.save_history_ckpt = True

    def get_model(self):
        m = super().get_model()
        # Batch 2 on one CPU core leaves BatchNorm running statistics far from the batch statistics,
        # which flattens every prediction in eval mode (measured: image-to-image backbone difference
        # 0.014 with running stats against 0.244 with batch stats). A faster BN momentum tracks them.
        for mod in m.modules():
            if isinstance(mod, torch.nn.BatchNorm2d):
                mod.momentum = 0.1
        return m
