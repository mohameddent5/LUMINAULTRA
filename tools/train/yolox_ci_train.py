"""Full-backbone YOLOX-tiny training on a GitHub Actions CPU runner (test-only weights, never shipped).

Differs from the local box run in two ways that matter: the runner has 4 vCPU and 16 GB instead of one
core and 2 GB, and the learning rate is scaled for the batch size actually used (basic_lr_per_img x batch
= 0.01 at batch 8). The earlier local run left YOLOX's default 0.01/64 per image, which is 0.0003 at
batch 2 and is one reason that run stayed flat.
"""
import os, sys, argparse, json, torch

torch.set_num_threads(int(os.environ.get('THREADS', '4')))
from yolox.exp import Exp as BaseExp
from yolox.core import Trainer

EPOCHS = int(os.environ.get('EPOCHS', '30'))
BATCH = int(os.environ.get('BATCH', '8'))
DATA = os.environ.get('DATA', 'data')
OUT = os.environ.get('OUT', 'out')
os.makedirs(OUT, exist_ok=True)


class Exp(BaseExp):
    def __init__(self):
        super().__init__()
        self.depth = 0.33
        self.width = 0.375
        self.num_classes = 1
        self.data_dir = DATA
        self.train_ann = 'instances_train2017.json'
        self.val_ann = 'instances_val2017.json'
        self.input_size = (512, 512)
        self.multiscale_range = 0
        self.mosaic_prob = 0.5
        self.mixup_prob = 0.0
        self.enable_mixup = False
        self.mosaic_scale = (0.3, 1.0)
        self.hsv_prob = 0.5
        self.flip_prob = 0.5
        self.degrees = 0.0
        self.translate = 0.1
        self.shear = 0.0
        self.max_epoch = EPOCHS
        self.warmup_epochs = 2
        self.no_aug_epochs = max(2, EPOCHS // 6)
        self.eval_interval = 100000
        self.print_interval = 20
        self.exp_name = 'teeth_tiny_ci'
        self.save_history_ckpt = False
        self.data_num_workers = 2
        self.basic_lr_per_img = 0.00125   # x batch 8 = 0.01
        self.weight_decay = 5e-4
        self.momentum = 0.9
        self.enable_mixup = False


args = argparse.Namespace(fp16=False, experiment_name='teeth_tiny_ci', batch_size=BATCH, cache=False,
                          occupy=False, logger='tensorboard', opts=[], resume=False,
                          ckpt='/tmp/yolox_tiny.pth', start_epoch=None, device='cpu', local_rank=0,
                          num_machines=1, machine_rank=0, dist_backend='nccl', dist_url='',
                          print_interval=20)

exp = Exp()
tr = Trainer(exp, args)
tr.device = 'cpu'
tr.train()

# export the final checkpoint to ONNX so the artifact is self-contained
ck = os.path.join('/tmp', exp.exp_name, 'latest_ckpt.pth')
if not os.path.exists(ck):
    ck = os.path.join(os.getcwd(), exp.exp_name, 'latest_ckpt.pth')
print('checkpoint', ck, os.path.exists(ck), flush=True)
model = exp.get_model()
sd = torch.load(ck, map_location='cpu')['model']
model.load_state_dict(sd)
model.eval()
out = os.path.join(OUT, 'yolox_ci.onnx')
torch.onnx.export(model, torch.zeros(1, 3, 512, 512), out, opset_version=11,
                  input_names=['images'], output_names=['outputs'],
                  dynamic_axes={'images': {0: 'batch'}, 'outputs': {0: 'batch'}}, dynamo=False)
print('exported', out, os.path.getsize(out), flush=True)
