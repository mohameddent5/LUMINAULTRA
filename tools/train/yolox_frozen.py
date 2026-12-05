"""Fine-tune only the YOLOX head on the CC BY data, backbone frozen: the recipe that worked for tfv3
(ultralytics freeze=10 at batch 2). YOLOX 0.3.0 has no freeze flag, so requires_grad is set here."""
import sys, argparse
sys.path.insert(0, '/tmp')
from yolox_common import Exp
from yolox.core import Trainer
import torch

class FrozenExp(Exp):
    def get_model(self):
        m = super().get_model()
        for p in m.backbone.parameters():
            p.requires_grad_(False)
        # Frozen weights are not enough: BatchNorm updates its running statistics on every forward,
        # so a batch of two rewrites the COCO statistics within a few hundred iterations and the
        # backbone collapses in eval mode. Pin the backbone's BN layers to eval on every forward.
        def _pin_bn(mod, _inp):
            for sub in mod.modules():
                if isinstance(sub, torch.nn.BatchNorm2d):
                    sub.eval()
            return None
        m.backbone.register_forward_pre_hook(_pin_bn)
        for mod in m.modules():
            if isinstance(mod, torch.nn.BatchNorm2d):
                mod.momentum = 0.1
        return m

args = argparse.Namespace(fp16=False, experiment_name='teeth_head', batch_size=2, cache=False,
                          occupy=False, logger='tensorboard', opts=[], resume=False,
                          ckpt='/tmp/yw/yolox_tiny.pth', start_epoch=None, device='cpu',
                          local_rank=0, num_machines=1, machine_rank=0, dist_backend='nccl',
                          dist_url='', print_interval=20)
exp = FrozenExp(); exp.exp_name = 'teeth_head'; exp.max_epoch = 10
tr = Trainer(exp, args); tr.device = 'cpu'; tr.train()
