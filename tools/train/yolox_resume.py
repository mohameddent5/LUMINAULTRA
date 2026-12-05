"""Resume the YOLOX fine-tune from the latest epoch checkpoint (CPU box, see yolox_common)."""
import sys, argparse
sys.path.insert(0, '/tmp')
from yolox_common import Exp
from yolox.core import Trainer

args = argparse.Namespace(fp16=False, experiment_name='teeth_tiny', batch_size=2, cache=False,
                          occupy=False, logger='tensorboard', opts=[], resume=True,
                          ckpt='/tmp/YOLOX_outputs/teeth_tiny/latest_ckpt.pth', start_epoch=None,
                          device='cpu', local_rank=0, num_machines=1, machine_rank=0,
                          dist_backend='nccl', dist_url='', print_interval=20)
exp = Exp()
tr = Trainer(exp, args)
tr.device = 'cpu'
tr.train()
