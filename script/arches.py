"""Which arches are in the picture, and where the lower one starts.

The chain was built for a retracted upper close-up, and its arch label comes from the ink on the
reference plates. A photograph carries no ink, so the arch is unknown there and the chain refuses
rather than walking a margin the wrong way round. The lower arch is the other half of every smile
design, and the walk that finds a tooth already takes the band and the incisal direction as parameters:
what is missing is finding the band.

Nothing here assumes the lower teeth are "the bottom half of the frame". The enamel mask is asked which
rows carry enamel, the runs of covered rows are the arches, and the gap between two runs is the mouth
opening. The band above the gap has its incisal edge at its bottom (an upper arch); the band below the
gap has its incisal edge at its top (a lower arch). With one band and no gap there is no second arch to
name, and this says so rather than guessing.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from enamel_band import enamel_mask
from contact_finder import clean_image, photo_for

ROW_COVER = 0.06     # a row counts as carrying enamel when this fraction of its width is enamel
MIN_BAND = 0.06      # a band shorter than this fraction of the frame is not an arch
MIN_GAP = 0.03       # a gap shorter than this is not a mouth opening


def row_profile(em):
    return em.mean(axis=1)


def bands(em, row_cover=ROW_COVER, min_band=MIN_BAND, min_gap=MIN_GAP):
    """Runs of rows that carry enamel, longest first, with the gaps between them."""
    H, W = em.shape
    cov = row_profile(em)
    covered = cov >= row_cover
    runs, y = [], 0
    while y < H:
        if covered[y]:
            y0 = y
            while y < H and covered[y]:
                y += 1
            if (y - y0) >= min_band * H:
                runs.append((y0, y - 1))
        else:
            y += 1
    gaps = []
    for a, b in zip(runs, runs[1:]):
        g = b[0] - a[1] - 1
        gaps.append(dict(between=(a, b), rows=g, frac=round(g / float(H), 3), is_opening=(g >= min_gap * H)))
    return dict(runs=runs, gaps=gaps, height=H)


def arches(em):
    """Name the arches the picture shows, from the gap that separates them.

    Returns dict with n_bands, and for each named arch its band, its incisal direction and the evidence.
    """
    b = bands(em)
    runs, gaps = b["runs"], b["gaps"]
    out = dict(n_bands=len(runs), runs=runs, gaps=gaps, upper=None, lower=None, evidence=[])
    if not runs:
        out["evidence"].append("no row carries enamel above the %.0f%% line: nothing to name" % (ROW_COVER * 100))
        return out
    if len(runs) == 1:
        out["evidence"].append("one band of enamel rows, no mouth opening between two: this is one arch, and which "
                               "one cannot be told from the mask alone")
        out["single"] = dict(band=runs[0],
                             incisal_edge="unknown without the gum side: the mask alone does not say whether the "
                                          "incisal edge is the top or the bottom of this band")
        return out
    # the widest real opening separates the arches
    real = [g for g in gaps if g["is_opening"]]
    if not real:
        out["evidence"].append("two bands but no gap wide enough to be a mouth opening: not naming an arch")
        return out
    g = max(real, key=lambda x: x["rows"])
    above, below = g["between"]
    out["upper"] = dict(band=above, incisal_edge="bottom", incisal_row=above[1],
                        why="the band above the mouth opening has its incisal edge at its lower border")
    out["lower"] = dict(band=below, incisal_edge="top", incisal_row=below[0],
                        why="the band below the mouth opening has its incisal edge at its upper border")
    out["evidence"].append("mouth opening of %d rows (%.1f%% of the frame) between the bands at rows %d-%d and %d-%d"
                           % (g["rows"], 100 * g["frac"], above[0], above[1], below[0], below[1]))
    return out


def report(path_or_plate, is_plate=False):
    im = Image.open(("/downloads/" + photo_for(path_or_plate)) if is_plate else path_or_plate).convert("RGB")
    clean, a = clean_image(im)
    em = enamel_mask(clean)
    r = arches(em)
    print("%-24s %dx%d bands %d" % (os.path.basename(path_or_plate), clean.size[0], clean.size[1], r["n_bands"]))
    for e in r["evidence"]:
        print("    " + e)
    for k in ("upper", "lower"):
        if r.get(k):
            print("    %-5s rows %d-%d, incisal edge %s" % (k, r[k]["band"][0], r[k]["band"][1], r[k]["incisal_edge"]))
    return r


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--plates":
        for p in args[1:] or ["c4278a6f", "ex5x", "ex6x", "3ec67f9a"]:
            report(p, is_plate=True)
    else:
        for p in args:
            report(p)
