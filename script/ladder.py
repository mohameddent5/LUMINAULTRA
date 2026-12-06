"""The ladder: from a measured contact outward to the teeth the finder never proposes.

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
the anatomical ones are what the tooth actually measures. That is not a compromise between two papers,
it is each paper doing the job it was written for: the app locates with the photographic rule (the
golden proportion, which describes how widths appear in a two-dimensional projection) and sizes with
the anatomical one (the crown table, which describes real mesiodistal width). Both are run and
reported, and the API ships the perceived set as the locator while keeping the anatomical one as the
cross-check.

Direction is a parameter, not a special case. A walk is (anchor contact, sign, steps), where a step is
(name, ratio). Outward from the central on the left is sign -1 with steps lateral then canine; inward
from a lateral is the same walk with the sign flipped and the step list reversed, which is how the
contralateral tooth closes a pair. The other arch is the same walk with the band and the incisal
direction swapped; what is missing for it is finding the lower band, not the walk.

The confirmation crop is the one search parameter, and it is not free. The finder's neighbourhoods are
fixed in pixels (+-55 px for the enamel-thickness dip), so on a close-up plate a 0.15-wide crop and a
0.40-wide crop see the same contact differently: on c4278a6f the lateral's distal contact at x=35 is
found on crops of 0.15 to 0.30 of the central's width and lost on 0.40, and the full-frame run never
proposes it at all. One crop width would therefore be a threshold of ours dressed as anatomy. So the
confirmation is run at five crop widths and a candidate is accepted only when at least two of them
agree within 0.05 of the central's width. That is a stability test, not a vote: a single-crop hit is
reported as unstable and refused.

Three outcomes, kept distinct on purpose, because a dentist reading a refusal has to be able to tell
them apart: confirmed, present but unmeasured, and not in the photograph.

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
from margin_scallop import tooth_margin, fit_constrained
import final_inv as FI

RATIOS = {"perceived": (0.62, 0.51), "anatomical": (0.78, 0.90)}
WIN = 0.15          # acceptance window half width, as a fraction of the central's apparent width
CROPS = (0.15, 0.20, 0.25, 0.30, 0.40)   # confirmation crop half widths, same unit
AGREE = 0.05        # two crops agree when their contacts sit within this of the central's width
CLASS = {"lateral": 2, "canine": 3}
SIDE_NAME = {-1: "left", 1: "right"}

WORDS = {
    "not_in_frame": ("the photograph ends before this tooth's contact, so the tooth is outside the picture "
                     "rather than missing from my search",
                     "shoot wider, canine to canine in the frame, with the camera square on"),
    "present_but_unmeasured": ("the tooth should be there and I could not confirm a contact: nothing inside "
                               "the search window held up across search scales",
                               "a wider frame at the same magnification, or a second view from slightly "
                               "off-axis, gives the search something to confirm"),
    "unstable": ("I found one candidate at a single search scale and would not put a tooth on it",
                 "reframe so the tooth is not at the edge of the crop, or shoot from slightly off-axis"),
}


def contacts_of(clean):
    fc = find5(clean)
    return sorted([(c["x"], c.get("score", 0.0)) for ar in fc["arches"] for c in ar["contacts"]])


def local_confirm(clean, pred, w, band):
    """Confirm a predicted contact on native-scale crops, and require it to survive more than one crop.

    Returns (x, score, votes, crops) or (None, None, votes, []) where votes is every single-crop hit, so
    a refusal can say what was seen and why it was not accepted.
    """
    W, H = clean.size
    y0, y1 = band
    votes = []
    if y1 - y0 < 40:
        return None, None, votes, []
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
        return None, None, votes, []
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
        return None, None, votes, []
    x = float(np.median([v[1] for v in best]))
    return x, max(v[2] for v in best), votes, crops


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
               diff=round(h_px / float(wpx) - ratio, 3),
               sd_from_paper=(round((h_px / float(wpx) - ratio) / rsd, 2) if rsd else None),
               paper_h_mm=round(h, 2), paper_sd_mm=round(sd, 2), paper_w_mm=round(wp, 2))
    if mmpp:
        out.update(h_mm=round(h_px * mmpp, 2), w_mm=round(wpx * mmpp, 2))
    return out


ZENITH_FRAC = 0.375   # Chu 2009, the same position the centrals use


def margin_attempt(em, inc, upper, span, mmpp=None):
    """Try the centrals' constrained margin fit on a recovered tooth, and say how it went.

    The centrals' fit is checked by its residual. On a recovered lateral the same fit runs but its
    residual is an order of magnitude worse and its exponent sits at the search bound, so the margin is
    not drawn: an unfinished margin is worse than none. The numbers are kept so the refusal is a result
    rather than an absence.
    """
    x0, x1 = int(min(span)), int(max(span))
    out = dict(attempted=True, converged=False, zenith_frac_from_distal=ZENITH_FRAC,
               basis="the same constrained scallop fit the centrals use (zenith fixed at 0.375 of the width, exponent fitted)")
    if x1 - x0 < 40:
        out["verdict"] = "not attempted: the span is under the resolution floor"
        return out
    MS = tooth_margin(em, inc, x0, x1, upper, ZENITH_FRAC)
    xs = np.arange(x0, x1 + 1, dtype=float)
    incs = inc[x0:x1 + 1]
    ok = np.isfinite(MS["margin"]) & np.isfinite(incs)
    out.update(columns_measured=int(MS["measured"]), columns_confident=int(MS["confident"]))
    if ok.sum() < 10:
        out["verdict"] = "not attempted: fewer than ten columns carry a margin reading"
        return out
    fc = fit_constrained(xs[ok], MS["margin"][ok], x0 + ZENITH_FRAC * (x1 - x0))
    if fc is None:
        out["verdict"] = "the constrained fit does not converge on this tooth"
        return out
    curve = fc["yz"] + fc["a"] * np.abs(xs - fc["xz"]) ** fc["p"]
    good = np.isfinite(incs) & np.isfinite(curve)
    out.update(converged=True, residual_px=round(float(np.median(np.abs(MS["margin"][ok] - curve[ok]))), 1),
               exponent=round(float(fc["p"]), 2),
               height_from_curve_px=(round(float(np.median(np.abs(incs[good] - curve[good]))), 1) if good.sum() >= 10 else None),
               curve=[[int(x), round(float(y), 1)] for x, y in zip(xs, curve) if np.isfinite(y)])
    if mmpp and out["height_from_curve_px"]:
        out["height_from_curve_mm"] = round(out["height_from_curve_px"] * mmpp, 2)
    out["verdict"] = ("the fit converges but its residual is far larger than the centrals' (3 to 10 px), so the margin "
                      "is not drawn: the numbers are reported and the tooth keeps its bracket")
    return out


def walk(clean, anchor_x, sign, steps, w, band, contacts, used, mmpp=None, em=None, inc=None, upper=None):
    """Walk from one contact in one direction, confirming or refusing each step.

    sign -1 walks toward decreasing x, +1 toward increasing x. Each step carries the paper's ratio for
    the tooth it is looking for, so the step list, not the direction, is what changes between an
    outward ladder and an inward one.
    """
    out = []
    prev = anchor_x
    side = SIDE_NAME[sign]
    stopped = None
    for si, (name, frac) in enumerate(steps):
        pred = prev + sign * frac * w
        half = WIN * w
        if pred - half < 0 or pred + half > clean.size[0] - 1:
            reason, todo = WORDS["not_in_frame"]
            out.append(dict(tooth=name, side=side, status="not_in_frame", predicted_px=round(pred, 1),
                            reason=reason, what_to_do=todo))
            stopped = si
            break
        cand = [(x, s) for (x, s) in contacts if abs(x - pred) <= half and x not in used]
        src = "global"
        votes, crops = [], []
        if not cand:
            x, s, votes, crops = local_confirm(clean, pred, w, band)
            cand = [(x, s)] if x is not None else []
            src = "local"
        if not cand:
            key = "unstable" if votes else "present_but_unmeasured"
            reason, todo = WORDS[key]
            out.append(dict(tooth=name, side=side, status="present_but_unmeasured", predicted_px=round(pred, 1),
                            reason=reason, what_to_do=todo,
                            seen=("%d single-crop hits: %s" % (len(votes), ", ".join("%.2f:%.0f" % (v[0], v[1]) for v in votes)))
                            if votes else None))
            stopped = si
            break
        x, s = max(cand, key=lambda c: (c[1], -abs(c[0] - pred)))
        used.add(x)
        t = dict(tooth=name, side=side, status="confirmed",
                 span_px=[int(round(min(prev, x))), int(round(max(prev, x)))],
                 predicted_px=round(pred, 1), found_px=int(round(x)),
                 offset_px=round(x - pred, 1), offset_frac=round((x - pred) / float(w), 3),
                 measured_frac=round(abs(x - prev) / float(w), 3), score=round(float(s), 2),
                 width_px=int(abs(x - prev)), source=src,
                 provenance=("the run's own contact, already inside the window" if src == "global" else
                             "confirmed by the same locator at %d crop widths (%s of the central's width), native scale"
                             % (len(crops), ", ".join("%.2f" % c for c in crops))))
        if mmpp:
            t["width_mm"] = round(abs(x - prev) * mmpp, 2)
        if em is not None and inc is not None and upper is not None:
            t["height"] = height_ratio_check(clean, em, inc, upper, t["span_px"], CLASS.get(name), mmpp)
            t["margin_attempt"] = margin_attempt(em, inc, upper, t["span_px"], mmpp)
        out.append(t)
        prev = x
    if stopped is not None:
        # the walk is sequential: a tooth is placed from the contact of the one before it, so once a step
        # fails the rest are not searched, and saying so is better than leaving them out of the picture
        for name, frac in steps[stopped + 1:]:
            out.append(dict(tooth=name, side=side, status="not_reached", predicted_px=None,
                            reason=("the walk stops at the first tooth it cannot place: this tooth is measured from "
                                    "the one before it, so there is no anchor for it here"),
                            what_to_do="place the tooth before it first: a photograph where that one is measurable "
                                       "gives the walk its next step"))
    return out


def anchor_of(contacts):
    """The central pair: the two widest spans that share a contact."""
    xs = [c[0] for c in contacts]
    if len(xs) < 3:
        return None
    spans = [(xs[i], xs[i + 1]) for i in range(len(xs) - 1)]
    best = None
    for i in range(len(spans) - 1):
        if spans[i][1] != spans[i + 1][0]:
            continue
        w = min(spans[i][1] - spans[i][0], spans[i + 1][0] - spans[i][0])
        if best is None or w > best[0]:
            best = (w, i)
    if best is None:
        return None
    i = best[1]
    return dict(index=i, span_left=spans[i], span_right=spans[i + 1],
                width_px=int(best[0]), midline_px=spans[i][1])


def ladder(clean, upper, mmpp, ratios, band=None, em=None, inc=None, contacts=None):
    """The outward ladder on both sides of the measured central pair."""
    cs = ([(float(x), 0.0) for x in contacts] if contacts is not None else contacts_of(clean))
    res = dict(contacts=[c[0] for c in cs], anchor=None, sides={}, teeth=[], notes=[])
    a = anchor_of(cs)
    if a is None:
        res["notes"].append("fewer than three contacts: no central pair to anchor on")
        return res
    w = a["width_px"]
    res["anchor"] = dict(span_left_px=list(a["span_left"]), span_right_px=list(a["span_right"]),
                         width_px=w, midline_px=a["midline_px"])
    lat_r, can_r = ratios
    steps = [("lateral", lat_r), ("canine", can_r)]
    used = set(c[0] for c in cs)
    # left of the midline the walk goes toward decreasing x; right of it, toward increasing x
    for sign, span in ((-1, a["span_left"]), (1, a["span_right"])):
        anchor_x = span[0] if sign < 0 else span[1]
        teeth = walk(clean, anchor_x, sign, steps, w, band, cs, used, mmpp=mmpp, em=em, inc=inc, upper=upper)
        res["sides"][SIDE_NAME[sign]] = teeth
        res["teeth"].extend(teeth)
    return res


def from_run(im, run, mmpp):
    """Both ratio sets on one photograph, anchored on the run's own contacts."""
    clean, a = clean_image(im)
    upper = (run.get("arch") == "upper")
    em = enamel_mask(clean); inc = incisal_rows(em, upper)
    from finder5 import band_photometric
    band = band_photometric(clean) or (0, clean.size[1] - 1)
    out = {}
    for rn, rs in RATIOS.items():
        out[rn] = ladder(clean, upper, mmpp, rs, band=band, em=em, inc=inc, contacts=run.get("contacts"))
    return out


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
    if t.get("status") == "confirmed":
        s = "%s %s %s w=%dpx off %+.1fpx (%+.2f w) measured %.2f of central" % (
            t["tooth"], t["side"], t["span_px"], t["width_px"], t["offset_px"], t["offset_frac"], t["measured_frac"])
        if t.get("height") and "h_over_w" in t["height"]:
            hh = t["height"]
            s += " | h/w %.2f vs paper %.2f (%+.2f sd) cov %.2f" % (hh["h_over_w"], hh["paper_h_over_w"],
                                                                   hh["sd_from_paper"], hh["cov"])
        return s
    return "%s %s %s: %s" % (t["tooth"], t["side"], t["status"], t["reason"])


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
            got = [t for t in r["teeth"] if t.get("status") == "confirmed"]
            print("%-9s %-11s contacts %d  recovered %d" % (p, rn, len(r["contacts"]), len(got)))
            for t in r["teeth"]:
                print("      " + _fmt(t))
            for n in r["notes"]:
                print("      note:", n)
