import sys, types, argparse, os
# torchvision and tensorboard are broken/absent in this environment; YOLOX only needs them for eval and logging.
tv = types.ModuleType('torchvision'); tv.__version__ = '0.0'; sys.modules['torchvision'] = tv
tb = types.ModuleType('torch.utils.tensorboard')
class SW:
    def __init__(self, *a, **k): pass
    def add_scalar(self, *a, **k): pass
    def close(self): pass
tb.SummaryWriter = SW; sys.modules['torch.utils.tensorboard'] = tb
import torch.utils; torch.utils.tensorboard = tb

# CPU-only box: YOLOX 0.3.0 assumes CUDA in the trainer.
import torch
torch.cuda.set_device = lambda *a, **k: None
torch.cuda.is_available = lambda: False

class _NullStream:
    def wait_stream(self, *a, **k): pass
    def record_stream(self, *a, **k): pass
    def synchronize(self, *a, **k): pass
torch.cuda.Stream = lambda *a, **k: _NullStream()
torch.cuda.current_stream = lambda *a, **k: _NullStream()
torch.cuda.stream = lambda *a, **k: __import__('contextlib').nullcontext()

torch.Tensor.cuda = lambda self, *a, **k: self
torch.Tensor.record_stream = lambda self, *a, **k: None
torch.nn.Module.cuda = lambda self, *a, **k: self
torch.cuda.synchronize = lambda *a, **k: None
from yolox.exp import Exp as BaseExp
from yolox.core import Trainer

class Exp(BaseExp):
    def __init__(self):
        super().__init__()
        self.depth = 0.33
        self.width = 0.375          # YOLOX-tiny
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
        self.eval_interval = 1000      # skip COCO eval (needs torchvision ops)
        self.print_interval = 20
        self.exp_name = 'teeth_tiny'
        self.save_history_ckpt = True

args = argparse.Namespace(fp16=False, experiment_name='teeth_tiny', batch_size=2, cache=False,
                          occupy=False, logger='tensorboard', opts=[], resume=False,
                          ckpt='/tmp/yw/yolox_tiny.pth', start_epoch=None, device='cpu',
                          local_rank=0, num_machines=1, machine_rank=0, dist_backend='nccl',
                          dist_url='', print_interval=20)
exp = Exp()
tr = Trainer(exp, args)
tr.device = 'cpu'   # YOLOX 0.3.0 hardcodes cuda:<rank>
tr.train()
