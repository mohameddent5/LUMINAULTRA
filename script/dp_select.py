"""Does the chain dynamic programme agree with the brute-force enumeration?

The score is a sum of per-interval terms plus a symmetry term that couples teeth 0-5, 1-4 and 2-3, so a plain
chain DP cannot express it exactly. This measures how often a DP that ignores the symmetry term picks a different
winner, on the two frames that have a full boundary set. It is a measurement, not a proposal.
"""
import os, sys, itertools, json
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
    kb = SS.k_bounds(width)
    best = None
    for sub in itertools.combinations(range(len(cands)), 7):
        w = np.array([cands[b] - cands[a] for a, b in zip(sub, sub[1:])], float)
        k = float((w * PROFILE).sum() / (PROFILE ** 2).sum())
        if not (kb[0] <= k <= kb[1]):
            continue
        mm = w / k
        if mm.min() < SMALLEST:
            continue
        sc = full_score(mm)
        if best is None or sc < best[0]:
            best = (sc, tuple(sub), k, mm)
    return best


def dp(cands, width, k):
    """Cheapest chain of seven boundaries for a FIXED k, per-interval squared error only."""
    n = len(cands)
    INF = float("inf")
    cost = np.full((7, n), INF)
    prev = np.full((7, n), -1, dtype=int)
    for i in range(n):
        cost[0][i] = 0.0
    for t in range(1, 7):
        for j in range(n):
            for i in range(j):
                if cost[t - 1][i] == INF:
                    continue
                w = cands[j] - cands[i]
                if w <= 0:
                    continue
                c = cost[t - 1][i] + (w / k - PROFILE[t - 1]) ** 2
                if c < cost[t][j]:
                    cost[t][j] = c
                    prev[t][j] = i
    j = int(np.argmin(cost[6]))
    chain = [j]
    for t in range(6, 0, -1):
        j = prev[t][j]
        if j < 0:
            return None
        chain.append(j)
    return sorted(chain)


def run(cands, width):
    kb = SS.k_bounds(width)
    b = brute(cands, width)
    best = None
    for k in np.linspace(kb[0], kb[1], 400):
        ch = dp(cands, width, float(k))
        if not ch or len(ch) != 7:
            continue
        w = np.array([cands[ch[i + 1]] - cands[ch[i]] for i in range(6)], float)
        kk = float((w * PROFILE).sum() / (PROFILE ** 2).sum())
        mm = w / kk
        if mm.min() < SMALLEST:
            continue
        sc = full_score(mm)
        if best is None or sc < best[0]:
            best = (sc, tuple(ch), kk, mm)
    return b, best


if __name__ == "__main__":
    for name, path in (("smile3", "/downloads/smile3_annotated-067fb4df.jpg"),
                       ("wide", "/downloads/20261206_045504-33e2ed72.jpg")):
        im = Image.open(path)
        m = SS.FS.stroke_masks(im.convert("RGB"))
        cand, _, _ = SS.candidates(m)
        cand = [float(c) for c in cand]
        b, d = run(cand, im.width)
        same = b is not None and d is not None and b[1] == d[1]
        print("%-8s brute %.3f %s | dp(no symmetry) %.3f %s | same subset: %s"
              % (name, b[0], [round(cand[i]) for i in b[1]], d[0], [round(cand[i]) for i in d[1]], same))
