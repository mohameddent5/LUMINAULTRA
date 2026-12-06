"""K-best chain DP: how many chains must be kept before the winner matches the brute force?

For a fixed k a chain DP over (tooth index, candidate) cannot express the symmetry term, which couples teeth
0-5, 1-4 and 2-3. Keeping only the single cheapest chain loses the winner on smile3. This keeps the best K chains
per state, re-scores all of them with the full score (symmetry included) and reports the smallest K at which the
winner stops changing on each frame.
"""
import os, sys, itertools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import shape_select as SS

PROFILE = SS.PROFILE; SMALLEST = SS.SMALLEST; SYM_W = SS.SYM_W


def full_score(mm):
    r = np.abs(np.asarray(mm, float) - PROFILE)
    sym = float(np.mean([abs(mm[0] - mm[5]), abs(mm[1] - mm[4]), abs(mm[2] - mm[3])]))
    return float(np.sqrt((r ** 2).mean())) + SYM_W * sym


def brute(cands, width):
    kb = SS.k_bounds(width); best = None
    for sub in itertools.combinations(range(len(cands)), 7):
        w = np.array([cands[b] - cands[a] for a, b in zip(sub, sub[1:])], float)
        k = float((w * PROFILE).sum() / (PROFILE ** 2).sum())
        if not (kb[0] <= k <= kb[1]): continue
        mm = w / k
        if mm.min() < SMALLEST: continue
        sc = full_score(mm)
        if best is None or sc < best[0]: best = (sc, tuple(sub), k, mm)
    return best


def beam(cands, k, K):
    """Best K chains of seven boundaries for a fixed k, per-interval cost only."""
    n = len(cands)
    # states[t][j] = list of (cost, path tuple) ending at candidate j with t+1 boundaries chosen
    states = [[[] for _ in range(n)] for _ in range(7)]
    for j in range(n):
        states[0][j] = [(0.0, (j,))]
    for t in range(1, 7):
        for j in range(n):
            pool = []
            for i in range(j):
                w = cands[j] - cands[i]
                if w <= 0: continue
                step = (w / k - PROFILE[t - 1]) ** 2
                for c, p in states[t - 1][i]:
                    pool.append((c + step, p + (j,)))
            pool.sort(key=lambda z: z[0])
            states[t][j] = pool[:K]
    out = []
    for j in range(n):
        out.extend(states[6][j])
    out.sort(key=lambda z: z[0])
    return out[:K]


def run(cands, width, Ks=(1, 2, 4, 8, 16, 32, 64, 128)):
    kb = SS.k_bounds(width)
    b = brute(cands, width)
    grid = np.linspace(kb[0], kb[1], 200)
    res = {}
    for K in Ks:
        best = None
        for k in grid:
            for _, path in beam(cands, float(k), K):
                if len(set(path)) != 7: continue
                w = np.array([cands[path[i + 1]] - cands[path[i]] for i in range(6)], float)
                kk = float((w * PROFILE).sum() / (PROFILE ** 2).sum())
                mm = w / kk
                if mm.min() < SMALLEST: continue
                sc = full_score(mm)
                if best is None or sc < best[0]: best = (sc, tuple(path), kk, mm)
        res[K] = (best, b is not None and best is not None and best[1] == b[1])
    return b, res


if __name__ == "__main__":
    for name, path in (("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
                       ("wide", "/downloads/20261206_045504-33e2ed72.jpg")):
        im = Image.open(path)
        m = SS.FS.stroke_masks(im.convert("RGB"))
        cand = [float(c) for c in SS.candidates(m)[0]]
        b, res = run(cand, im.width)
        line = " ".join("K=%d %s(%.3f)" % (K, "same" if ok else "diff", (r[0] if r else float("nan")))
                        for K, (r, ok) in sorted(res.items()))
        print("%-8s brute %.3f | %s" % (name, b[0], line))
