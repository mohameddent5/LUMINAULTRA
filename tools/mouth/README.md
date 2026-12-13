# Mouth-corner training

Dataset: Hugging Face ID `Gholamreza/facial-keypoints` (also referred to as `Gholomreza/facial-keypoints`). Prepare the dataset images locally and a 68-point landmark CSV. Each CSV row must contain the image filename followed by `x0,y0,...,x67,y67`, with coordinates in the original image's pixels. The trainer uses mouth-corner landmarks 48 and 54.

Run it from the repository root:

```sh
python tools/mouth/train_mouth_fixed.py --photos photos/ --labels labels.csv --epochs 8 --steps-per-epoch 250 --batch 8 --out mouth.onnx
```

Optional settings are `--lr-body` and `--lr-head` for separate learning rates. The photo directory and CSV must be prepared locally before running.
`eval_mouth.py` scores a checkpoint on subject-disjoint mouth-only crops and reports a do-nothing centre baseline alongside the model.
A result below that baseline on full faces proves only that training ran, not that the locator works on close-ups.
