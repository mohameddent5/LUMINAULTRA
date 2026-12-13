"""Score a mouth-corner model the way the product actually uses it.

Two tests, both with a do-nothing centre baseline reported alongside:
  1. mouth-only crops of hand-marked faces, subject-disjoint (no face context in frame)
  2. his real close-up photos, as an overlay to look at

A number under the centre baseline on full faces proves only that training ran.
It does not prove the locator works on close-ups, which is the only thing that matters.
"""
import argparse, csv, os, random, numpy as np, torch, cv2
import train_mouth_fixed as F

S, H = 320, 80

def subjects(rows):
    return [os.path.basename(p).rsplit("_",1)[0] for p,_ in rows]

def mouth_crop(im, kp, pad=1.35):
    """Square crop around the mouth outline only: no eyes, no chin, no face context."""
    m = kp
    c = m.mean(0); w = np.linalg.norm(m[1]-m[0])
    side = max(w*pad, 24.0)
    x0, y0 = int(c[0]-side/2), int(c[1]-side/2)
    x1, y1 = int(c[0]+side/2), int(c[1]+side/2)
    x0c, y0c = max(0,x0), max(0,y0); x1c, y1c = min(im.shape[1],x1), min(im.shape[0],y1)
    crop = im[y0c:y1c, x0c:x1c]
    if crop.size == 0: return None, None
    side2 = max(crop.shape[0], crop.shape[1])
    sq = np.full((side2, side2, 3), 114, np.uint8)
    sq[:crop.shape[0], :crop.shape[1]] = crop
    sq = cv2.resize(sq, (S,S))
    k2 = (kp - np.array([x0c,y0c],np.float32)) * (S/side2)
    return sq, k2

def score(net, rows, tag, crop=True):
    random.seed(11); errs=[]; base=[]; rel=[]; miss=0
    for p,kp in rows:
        im = F.load(p)
        if im is None: continue
        if crop:
            x, k2 = mouth_crop(im, kp)
        else:
            h,w = im.shape[:2]
            side = max(h,w)
            sq = np.full((side,side,3),114,np.uint8); sq[:h,:w] = im
            x, k2 = cv2.resize(sq,(S,S)), kp*(S/side)
        if x is None: miss+=1; continue
        with torch.no_grad(): m = net(F.tensor(x)[None])[0].numpy()
        pred = np.array([np.unravel_index(c.argmax(), c.shape)[::-1] for c in m])*S/H
        errs.append(np.linalg.norm(pred-k2,axis=1).mean())
        base.append(np.linalg.norm(np.array([[S/2,S/2],[S/2,S/2]])-k2,axis=1).mean())
        rel.append(errs[-1]/np.linalg.norm(k2[1]-k2[0]))
    e=np.array(errs); b=np.array(base); r=np.array(rel)
    print(f"{tag}: n={len(e)}  model {e.mean():.1f}px  centre-baseline {b.mean():.1f}px  "
          f"rel {np.median(r):.3f}  within 15% {(r<.15).mean():.0%}", flush=True)
    return e.mean(), b.mean()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ckpt", required=True)
    ap.add_argument("--photos", default="/downloads/fkp/test")
    ap.add_argument("--labels", default="/downloads/fkp/test_frames_keypoints.csv")
    ap.add_argument("--mine", default="/downloads/ml/mouth/photos")
    ap.add_argument("--overlay", default="/downloads/mouth_eval.png")
    a = ap.parse_args()
    net = F.Net()
    st = torch.load(a.ckpt, map_location="cpu"); net.load_state_dict(st["net"]); net.eval()
    print("checkpoint steps", st.get("steps"), flush=True)
    rows = F.read_labels(a.photos, a.labels)
    subs = sorted(set(subjects(rows))); random.Random(0).shuffle(subs)
    held = set(subs[:max(1,len(subs)//6)])
    va = [t for t in rows if os.path.basename(t[0]).rsplit("_",1)[0] in held]
    print(f"subject-disjoint held-out: {len(va)} faces from {len(held)} people", flush=True)
    score(net, va[:300], "mouth-only crops")
    score(net, va[:300], "same faces, full frame", crop=False)
    # his real close-ups
    tiles=[]
    for p in sorted(os.listdir(a.mine))[:21]:
        im = F.load(os.path.join(a.mine,p))
        if im is None: continue
        x = cv2.resize(im,(S,S))
        with torch.no_grad(): m = net(F.tensor(x)[None])[0].numpy()
        pred = np.array([np.unravel_index(c.argmax(), c.shape)[::-1] for c in m])*S/H
        for pt in pred: cv2.circle(x, tuple(int(v) for v in pt), 4, (0,255,0), -1)
        tiles.append(x)
    if tiles:
        sheet=np.full((200*4,200*6,3),255,np.uint8)
        for i,t in enumerate(tiles):
            sheet[(i//6)*200:(i//6)*200+200,(i%6)*200:(i%6)*200+200]=cv2.resize(t,(200,200))
        cv2.imwrite(a.overlay, sheet); print("overlay:", a.overlay, flush=True)

if __name__ == "__main__": main()
