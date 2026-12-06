"""The ladder outward from the measured central: local confirmation, not a global search.

Only midline views survive the contact finder, so the measured set is nearly all centrals. A smile
needs the laterals and the canines, and the paper supplies where their contacts should be: the
lateral's distal contact lies a lateral-width beyond the central's distal contact, and the canine's
distal contact a canine-width beyond that, each width expressed as a fraction of the central's
measured apparent width. That turns a global search across the frame into a local confirmation in a
window around a predicted point, and the prediction is the paper's rather than a threshold of ours.

Two ratio sets are carried because the literature gives two different ones and they are not the same
quantity:

  anatomical   mesiodistal widths from the crown table: lateral 0.78 of the central, canine 0.90
               (CROWN_MM, the same table the height ratios come from)
  perceived    the golden proportion used for the visible widths in a frontal smile: lateral 0.62 of
               the central, canine 0.51 of the central

A photograph is a projection, so the perceived ratios are the ones that should place a contact in it;
the anatomical ones are what the tooth actually measures. Which one lands on real contacts is a
question for the plates, not for us, so both are run and reported.

The confirmation crop is the one search parameter, and it is not free. The finder's neighbourhoods are
fixed in pixels (+-55 px for the enamel-thickness dip), so on a close-up plate a 0.15-wide crop and a
0.40-wide crop see the same contact differently: on c4278a6f the lateral's distal contact at x=35 is
found on crops of 0.15 to 0.30 of the central's width and lost on 0.40, and the full-frame run never
proposes it at all. One crop width would therefore be a threshold of ours dressed as anatomy. So the
confirmation is run at five crop widths and a candidate is accepted only when at least two of them
agree within 0.05 of the central's width. That is a stability test, not a vote: a single-crop hit is
reported as unstable and refused.

Guards: a predicted contact outside the frame is an exclusion, never an extrapolation; a window with
no stable candidate means the tooth is present but unmeasured, never invented; a recovered tooth whose
crown height disagrees with the paper's height ratio for its class is reported with the disagreement,
not adjusted to fit.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from enamel_band import CROWN_MM, enamel_mask
from band3 import incisal_rows
from contact_finder import clean_image, photo_for
from finder5 import find5
import final_inv as FI

RATIOS = {"perceived": (0.62, 0.51), "anatomical": (0.78, 0.90)}
WIN = 0.15          # acceptance window half width, as a fraction of the central's apparent width
CROPS = (0.15, 0.20, 0.25, 0.30, 0.40)   # confirmation crop half widths, same unit
AGREE = 0.05        # two crops agree when their contacts sit within this of the central's width
CLASS = {"lateral": 2, "canine": 3}


def contacts_of(clean):
    fc = find5(clean)
    return sorted([(c["x"], c.get("score", 0.0)) for ar in fc["arches"] for c in ar["contacts"]])


def local_confirm(clean, pred, w, band):
    """Confirm a predicted contact on native-scale crops, and require it to survive more than one crop.

    Returns (x, score, crops) or (None, None, votes) where votes is every single-crop hit, so a refusal
    can say what was seen and why it was not accepted.
    """
    W, H = clean.size
    y0, y1 = band
    votes = []
    if y1 - y0 < 40:
        return None, None, votes
    for cf in CROPS:
        half = cf * w
        x0 = int(max(0, pred - half)); x1 = int(min(W, pred + half))
        if x1 - x0 < 60:
            continue
        crop = clean.crop((x0, y0, x1, y1))          # native scale: zoom would rescale the operator's pixels
        try:
            fc = find5(crop)
        except Exception:
            continue
        for ar in fc["arches"]:
            for c in ar["contacts"]:
                x = x0 + c["x"]
                if abs(x - pred) <= WIN * w:
                    votes.append((cf, x, float(c.get("score", 0.0))))
    if not votes:
        return None, None, votes
    # cluster by position, then keep the largest cluster that more than one crop width supports
    votes.sort(key=lambda v: v[1])
    clusters = []
    for v in votes:
        if clusters and abs(v[1] - clusters[-1][-1][1]) <= AGREE * w:
            clusters[-1].append(v)
        else:
            clusters.append([v])
    clusters.sort(key=lambda c: (-len(set(v[0] for v in c)), -len(c)))
    best = clusters[0]
    crops = sorted(set(v[0] for v in best))
    if len(crops) < 2:
        return None, None, votes
    x = float(np.median([v[1] for v in best]))
    score = max(v[2] for v in best)
    return x, score, votes


def height_ratio_check(clean, em, inc, upper, span, cls, mmpp):
    """The recovered tooth's own crown height against the paper's height/width for its class."""
    x0, x1 = int(min(span)), int(max(span))
    wpx = x1 - x0
    if wpx < 40:
        return dict(note="span under the resolution floor: 40 px cannot represent 0.3 mm")
    if cls not in CROWN_MM:
        return dict(note="no crown class %s in the table" % cls)
    h_px, cov = FI.contiguous_height(em, inc, x0, x1, upper)
    if h_px is None:
        return dict(note="no enamel run to read: height unmeasured")
    h, sd, wp, ratio, rsd = FI.paper(cls)
    out = dict(h_px=round(h_px, 1), w_px=wpx, cov=round(cov, 2),
               h_over_w=round(h_px / float(wpx), 3), paper_h_over_w=round(ratio, 3),
               diff=round(h_px / float(wpx) - ratio, 3))
    if mmpp:
        out.update(h_mm=round(h_px * mmpp, 2), w_mm=round(wpx * mmpp, 2), paper_h_mm=round(h, 2),
                   paper_sd_mm=round(sd, 2))
    return out


def ladder(clean, upper, mmpp, ratios, band=None, em=None, inc=None):
    cs = contacts_of(clean)
    xs = [c[0] for c in cs]
    res = dict(contacts=xs, teeth=[], notes=[])
    if len(xs) < 2:
        res["notes"].append("fewer than two contacts: no central to anchor on")
        return res
    spans = [(xs[i], xs[i + 1]) for i in range(len(xs) - 1)]
    best = None
    for i in range(len(spans) - 1):
        if spans[i][1] != spans[i + 1][0]:
            continue
        w = min(spans[i][1] - spans[i][0], spans[i + 1][0] - spans[i][0])
        if best is None or w > best[0]:
            best = (w, i)
    if best is None:
        res["notes"].append("no two spans share a contact: no central pair")
        return res
    i = best[1]
    mid = spans[i][1]
    lat_r, can_r = ratios
    used = set(xs)
    for span in (spans[i], spans[i + 1]):
        x0, x1 = span
        w = x1 - x0
        if w <= 0:
            continue
        far = x0 if abs(x1 - mid) < abs(x0 - mid) else x1      # the end farther from the midline
        d = -1 if far == x0 else 1
        prev = far
        for name, frac in (("lateral", lat_r), ("canine", can_r)):
            pred = prev + d * frac * w
            half = WIN * w
            if pred - half < 0 or pred + half > clean.size[0] - 1:
                res["teeth"].append(dict(tooth=name, side="L" if d < 0 else "R", span_px=[prev, None],
                                         predicted=round(pred, 1),
                                         excluded="predicted contact outside the frame, so no search was made"))
                break
            cand = [(x, s) for (x, s) in cs if abs(x - pred) <= half and x not in used]
            src = "global"
            votes = []
            if not cand:
                x, s, votes = local_confirm(clean, pred, w, band)
                cand = [(x, s)] if x is not None else []
                src = "local"
            if not cand:
                note = ("no contact inside the window: the tooth is present but unmeasured"
                        if not votes else
                        "single-crop hits only (%s): unstable, refused rather than accepted"
                        % ", ".join("%.2f:%.0f" % (v[0], v[1]) for v in votes))
                res["teeth"].append(dict(tooth=name, side="L" if d < 0 else "R", span_px=[prev, None],
                                         predicted=round(pred, 1), unmeasured=note))
                break
            x, s = max(cand, key=lambda c: c[1])
            used.add(x)
            t = dict(tooth=name, side="L" if d < 0 else "R",
                     span_px=[int(round(min(prev, x))), int(round(max(prev, x)))],
                     predicted=round(pred, 1), found=int(round(x)),
                     offset_px=round(x - pred, 1), offset_frac=round((x - pred) / float(w), 3),
                     measured_frac=round(abs(x - prev) / float(w), 3), score=round(float(s), 2),
                     width_px=int(abs(x - prev)), source=src)
            if src == "local":
                t["crops"] = sorted(set(v[0] for v in votes
                                        if abs(v[1] - x) <= AGREE * w))
            if em is not None and inc is not None:
                t["height"] = height_ratio_check(clean, em, inc, upper, t["span_px"], CLASS[name], mmpp)
            if mmpp:
                t["width_mm"] = round(abs(x - prev) * mmpp, 2)
            res["teeth"].append(t)
            prev = x
    return res


def load(p):
    im = Image.open("/downloads/" + photo_for(p)).convert("RGB")
    clean, a = clean_image(im)
    arch = FI.arch_of(*FI.ink_masks(a)[:2])
    upper = arch == "upper"
    mmpp = None
    if p in getattr(FI, "G", {}):
        mmpp = float(FI.G[p]["mm_per_px_from_central"])
    if mmpp is None and os.path.exists("/tmp/final_inv.json"):
        for r in json.load(open("/tmp/final_inv.json")):
            if r["plate"] == p:
                mmpp = r.get("mmpp"); break
    em = enamel_mask(clean); inc = incisal_rows(em, upper)
    from finder5 import band_photometric
    band = band_photometric(clean) or (0, clean.size[1] - 1)
    return clean, upper, mmpp, band, em, inc


def run_plate(p, ratios_name):
    clean, upper, mmpp, band, em, inc = load(p)
    return ladder(clean, upper, mmpp, RATIOS[ratios_name], band=band, em=em, inc=inc)


def probe_photo(path):
    """Would the ladder have found anything here? Report the anchor, the frame and the magnification gap."""
    im = Image.open(path).convert("RGB")
    clean, a = clean_image(im)
    W, H = clean.size
    from finder5 import band_photometric
    band = band_photometric(clean) or (0, H - 1)
    cs = contacts_of(clean)
    xs = [c[0] for c in cs]
    out = dict(photo=os.path.basename(path), size=[W, H], contacts=xs, n_contacts=len(xs))
    if len(xs) < 2:
        out["verdict"] = "no anchor: the finder returns fewer than two contacts, so there is no central to ladder from"
        return out
    spans = [(xs[i], xs[i + 1]) for i in range(len(xs) - 1)]
    widths = [b - a_ for a_, b in spans]
    out["spans_px"] = spans
    w = max(widths)
    out["widest_span_px"] = w
    out["floor_px"] = 40
    out["under_floor"] = w < 40
    out["magnification_needed"] = round(40.0 / w, 2) if w < 40 else 1.0
    # geometry only: where the paper's predicted contacts would have fallen, frame or no frame
    i = widths.index(w)
    x0, x1 = spans[i]
    d = -1 if i == 0 else 1
    far = x0 if d < 0 else x1
    preds = {}
    for rn, (lat_r, can_r) in RATIOS.items():
        p1 = far + d * lat_r * w
        p2 = p1 + d * can_r * w
        preds[rn] = dict(lateral=round(p1, 1), canine=round(p2, 1),
                         lateral_in_frame=0 <= p1 <= W - 1, canine_in_frame=0 <= p2 <= W - 1)
    out["predictions_if_anchored"] = preds
    out["verdict"] = ("anchor %d px, under the 40 px floor: nothing to ladder from, %.2fx more magnification "
                      "needed before the ladder has an anchor" % (w, out["magnification_needed"])) if w < 40 else \
                     ("anchor %d px: the ladder would run" % w)
    return out


def _fmt(t):
    if t.get("found"):
        s = "%s %s %s w=%dpx off %+.1fpx (%+.2f w) measured %.2f of central" % (
            t["tooth"], t["side"], t["span_px"], t["width_px"], t["offset_px"], t["offset_frac"], t["measured_frac"])
        if t.get("crops"):
            s += " crops %s" % ",".join("%.2f" % c for c in t["crops"])
        if "height" in t:
            hh = t["height"]
            if "h_over_w" in hh:
                s += " | h/w %.2f vs paper %.2f (%+.2f) cov %.2f" % (hh["h_over_w"], hh["paper_h_over_w"], hh["diff"], hh["cov"])
            else:
                s += " | height %s" % hh.get("note")
        return s
    return "%s %s refused: %s" % (t["tooth"], t["side"], t.get("excluded") or t.get("unmeasured"))


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--photos":
        for p in args[1:]:
            r = probe_photo(p)
            print("%-22s %dx%d contacts %d %s" % (r["photo"], r["size"][0], r["size"][1], r["n_contacts"],
                                                 r["contacts"] if r["n_contacts"] <= 8 else ""))
            print("      " + r["verdict"])
            if "predictions_if_anchored" in r:
                for rn, v in r["predictions_if_anchored"].items():
                    print("      %-11s lateral %.0f %s, canine %.0f %s" % (
                        rn, v["lateral"], "in frame" if v["lateral_in_frame"] else "OUTSIDE FRAME",
                        v["canine"], "in frame" if v["canine_in_frame"] else "OUTSIDE FRAME"))
        sys.exit(0)
    plates = args or ["c4278a6f", "ex5x", "ex6x", "3ec67f9a"]
    for p in plates:
        for rn in ("perceived", "anatomical"):
            r = run_plate(p, rn)
            got = [t for t in r["teeth"] if t.get("found")]
            print("%-9s %-11s contacts %d  recovered %d" % (p, rn, len(r["contacts"]), len(got)))
            for t in r["teeth"]:
                print("      " + _fmt(t))
            for n in r["notes"]:
                print("      note:", n)
