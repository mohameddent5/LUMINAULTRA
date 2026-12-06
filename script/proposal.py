"""The proposal: a smile drawn on the photograph, anchored to whatever was measured.

The measured teeth give position, width, height and the incisal line. The proposal places the teeth
either side of them with the same photographic rule the ladder locates with, so the proposal and the
ladder are one rule and not two:

  widths    golden proportion of the visible widths in a frontal smile: lateral 0.62, canine 0.51 of the
            central's apparent width (the perceived ratios, because a photograph is a projection)
  cervical  the gingival contour, not a level line: the cervical margin sits high at the centrals, about
            half a millimetre lower at the laterals, and back up at the canines. Carried flat, the
            laterals' crowns come out too long and their gum line sits above the papilla.
  incisal   the laterals are the short ones, about half a millimetre shorter than the centrals; the
            canines sit close to the centrals' level. We hold a paper for the lateral's half millimetre
            (0.5 / 9.67 of the central's height, the crown table's own central) and none for a canine
            step, so the canine is placed 0.2 mm above the centrals' incisal level as a proposal
            parameter and labelled as not paper-backed.
  shape     the same constrained scallop the centrals get, in form: y = yz + a|x-xz|^p with the zenith at
            0.375 of the width from the distal contact (Chu 2009), p carried from the anchor's own fitted
            exponent, and the amplitude scaled by the width ratio. There is no measurement on a proposed
            span, so nothing is fitted: the form is carried, and that is what it is called.

Anchor selection is per side, in this order: the nearest measured tooth on that side; then the mirrored
partner across the midline; then nothing. Mirroring is the fallback for a side with no anchor, not the
default.

Three rules that make it honest:

  it is drawn in its own colour and labelled proposed, and nothing about it is reported as measured;
  it says what it is built on, in one sentence, because two measured centrals and four proposed teeth is
  a proposal built on two anchors and the picture must not imply six measured teeth;
  with no measured tooth there is no proposal at all, the same way there is no contour, and a tooth that
  falls outside the frame is not proposed and not labelled.

A proposal is allowed to be an opinion. It is not allowed to look like a measurement.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

RATIOS = (("lateral", 0.62), ("canine", 0.51))     # perceived, the same set the ladder locates with
LATERAL_SHORT_MM = 0.5
CANINE_SHORT_MM = 0.2                              # proposal parameter, not paper-backed
CERVICAL_LATERAL_MM = 0.5                          # the lateral's cervical margin sits lower than the central's
CERVICAL_CANINE_MM = 0.0                           # back up at the canine
CENTRAL_PAPER_H_MM = 9.67
ZENITH_FRAC = 0.375
DEFAULT_P = 1.5


def _side_anchor(teeth, side, midline, image_w):
    """The nearest measured tooth on this side; the mirrored partner as fallback; nothing if neither."""
    on_side = []
    for t in teeth:
        c = 0.5 * (t["x0"] + t["x1"])
        if (side == "left" and c < midline) or (side == "right" and c > midline):
            on_side.append(t)
    if on_side:
        return max(on_side, key=lambda t: t["w_px"]), "measured on this side"
    others = [t for t in teeth if t not in on_side]
    if others:
        return max(others, key=lambda t: t["w_px"]), "mirrored from the other side: this side has no measured tooth"
    return None, "no measured tooth on either side"


def build(run, mmpp=None):
    teeth = [t for t in (run.get("teeth") or []) if t.get("w_px") and t.get("incisal")]
    out = dict(available=False, teeth=[], basis=[], notes=[])
    if not teeth:
        out["reason"] = ("no measured tooth to anchor a proposal on: a proposal sits on a measurement, and on this "
                         "photograph there is none")
        return out
    if not run.get("arch_known"):
        out["reason"] = ("the arch could not be read, so the direction a proposed margin should run is unknown; a "
                         "proposal drawn the wrong way round is worse than none")
        return out
    usable = [t for t in teeth if t.get("margin_curve") and any(v is not None for v in t["margin_curve"])]
    if not usable:
        out["reason"] = "no measured tooth carries a margin curve, so there is nothing to hang a proposal on"
        return out
    W = run.get("width_px_image", 10 ** 9)
    upper = run.get("arch") == "upper"
    step = -1 if upper else 1                 # shorter tooth: the incisal edge moves toward the gum
    cerv_step = 1 if upper else -1            # a lower cervical level moves away from the incisal edge
    mid = float(np.median([0.5 * (t["x0"] + t["x1"]) for t in teeth]))
    short = dict(lateral=LATERAL_SHORT_MM / CENTRAL_PAPER_H_MM, canine=CANINE_SHORT_MM / CENTRAL_PAPER_H_MM)
    cerv_off = dict(lateral=CERVICAL_LATERAL_MM / CENTRAL_PAPER_H_MM, canine=CERVICAL_CANINE_MM / CENTRAL_PAPER_H_MM)
    out.update(available=True, basis=[
        "widths: golden proportion of the visible widths in a frontal smile, lateral 0.62 and canine 0.51 of the anchor's apparent width",
        "cervical: the gingival contour, the lateral's margin 0.5 mm below the central's and the canine back up to it, not one level line",
        "incisal: the laterals 0.5 mm shorter than the centrals (0.5/%.2f of the anchor's height, so it needs no calibration); the canines 0.2 mm shorter as a proposal parameter with no paper behind it" % CENTRAL_PAPER_H_MM,
        "shape: the same scallop form as the centrals, zenith at %.3f of the width from the distal contact (Chu 2009), exponent carried from the anchor" % ZENITH_FRAC])
    anchors = {}
    for side, sign in (("left", -1), ("right", 1)):
        anchor, how = _side_anchor(usable, side, mid, W)
        if anchor is None:
            out["notes"].append("no proposal on the %s: %s" % (side, how))
            continue
        x0, x1 = anchor["x0"], anchor["x1"]
        w = float(anchor["w_px"])
        inc = np.array([np.nan if v is None else v for v in anchor["incisal"]], dtype=float)
        marg = np.array([np.nan if v is None else v for v in anchor["margin_curve"]], dtype=float)
        inc_mid = float(np.nanmedian(inc))
        cerv_mid = float(np.nanmedian(marg))
        h_anchor = abs(inc_mid - cerv_mid)
        p_anchor = float(((anchor.get("margin_final") or {}).get("p")) or DEFAULT_P)
        amp_anchor = float(np.nanmax(marg) - np.nanmin(marg)) if np.isfinite(marg).any() else 0.0
        anchors[side] = dict(anchor_px=[x0, x1], width_px=int(w), how=how,
                             height_px=round(h_anchor, 1), incisal_y=round(inc_mid, 1), cervical_y=round(cerv_mid, 1),
                             exponent=round(p_anchor, 2))
        prev = x0 if sign < 0 else x1
        for name, frac in RATIOS:
            wpx = frac * w
            contact = prev + sign * wpx
            a_, b_ = int(round(min(prev, contact))), int(round(max(prev, contact)))
            if a_ < 0 or b_ > W:
                out["notes"].append("the %s %s is not proposed: its span falls outside the photograph" % (side, name))
                break
            inc_y = inc_mid + step * short[name] * h_anchor
            cerv_y = cerv_mid + cerv_step * cerv_off[name] * h_anchor
            amp = amp_anchor * (wpx / w)
            # the same scallop form the centrals are fitted with, carried rather than fitted: there is no
            # measurement on a proposed span, so the exponent and the amplitude come from the anchor
            xs = np.linspace(a_, b_, max(12, int(round(wpx))))
            xz = (a_ + ZENITH_FRAC * (b_ - a_)) if sign < 0 else (b_ - ZENITH_FRAC * (b_ - a_))
            ys = cerv_y + (amp / 2.0) * np.abs(xs - xz) ** p_anchor / max(1e-6, (0.5 * (b_ - a_)) ** p_anchor)
            cerv_pts = [[int(round(x)), round(float(y), 1)] for x, y in zip(xs, ys)]
            poly = cerv_pts + [[b_, round(inc_y, 1)], [a_, round(inc_y, 1)], cerv_pts[0]]
            t = dict(status="proposed", name=name, side=side, span_px=[a_, b_], width_px=int(round(wpx)),
                     width_mm=(round(wpx * mmpp, 2) if mmpp else None),
                     incisal_y=round(inc_y, 1), cervical_y=round(cerv_y, 1),
                     height_px=round(abs(inc_y - cerv_y), 1),
                     height_mm=(round(abs(inc_y - cerv_y) * mmpp, 2) if mmpp else None),
                     contour=poly,
                     anchor_px=[x0, x1], anchor_how=how, exponent=round(p_anchor, 2),
                     basis=("width %.2f of the anchor's apparent width; incisal edge shorter by %.2f of the anchor's height; "
                            "cervical margin %s than the anchor's by %.2f of its height; scallop carried from the anchor's "
                            "fitted exponent %.2f" % (frac, short[name], "lower" if cerv_off[name] > 0 else "level",
                                                      cerv_off[name], p_anchor)))
            if mmpp:
                t["incisal_short_mm"] = round(short[name] * h_anchor * mmpp, 2)
                t["cervical_offset_mm"] = round(cerv_off[name] * h_anchor * mmpp, 2)
            out["teeth"].append(t)
            prev = contact
    if not out["teeth"]:
        out["available"] = False
        out["reason"] = "no proposed tooth fits inside the photograph"
        return out
    out["anchors"] = anchors
    measured = len(teeth)
    out["summary"] = ("%d measured %s and %d proposed: a proposal built on %s anchor%s, not a set of measurements"
                      % (measured, "tooth" if measured == 1 else "teeth", len(out["teeth"]),
                         "one" if len(anchors) == 1 else "%d" % len(anchors), "" if len(anchors) == 1 else "s"))
    out["notes"].append("a proposed tooth carries the anchor's scallop form resampled to its own width and a straight "
                        "proposed incisal edge: carried, not fitted, and no proposed tooth is reported as measured")
    if any(a["how"].startswith("mirrored") for a in anchors.values()):
        out["notes"].append("a side with no measured tooth of its own was mirrored from the other side; that is the "
                            "fallback, and it is named here because a mirrored side is one anchor doing two jobs")
    return out
