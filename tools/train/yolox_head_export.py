"""Export backbone+head to ONNX with the trained head weights (test-only, never shipped)."""
import sys, torch
sys.path.insert(0, '/tmp')
from yolox_common import Exp
import onnx

exp = Exp(); m = exp.get_model(); m.eval()
sd = torch.load('/tmp/yw/yolox_tiny.pth', map_location='cpu')['model']
tgt = m.state_dict()
sd = {k: v for k, v in sd.items() if k in tgt and tgt[k].shape == v.shape}
m.load_state_dict(sd, strict=False)
h = torch.load('/tmp/head/head.pth', map_location='cpu')['head']
missing = m.head.load_state_dict(h, strict=True)
m.eval()
out = '/tmp/head/yolox_head.onnx'
dummy = torch.zeros(1, 3, 512, 512)
torch.onnx.export(m, dummy, out, opset_version=11, input_names=['images'], output_names=['outputs'],
                  dynamic_axes={'images': {0: 'batch'}, 'outputs': {0: 'batch'}}, dynamo=False)
mo = onnx.load(out); onnx.checker.check_model(mo)
print('exported', out, [d.dim_value or d.dim_param for d in mo.graph.output[0].type.tensor_type.shape.dim])
