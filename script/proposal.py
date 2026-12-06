"""The proposal: a smile drawn on the photograph, anchored to whatever was measured.

The measured teeth give position, width, height and the incisal line. From the anchor the same
photographic rule the ladder uses places the teeth either side of it, so the proposal and the ladder are
one rule and not two:

  widths      the golden proportion of the visible widths in a frontal smile: lateral 0.62, canine 0.51
              of the central's apparent width (the perceived ratios, because a photograph is a projection)
  cervical    the anchor's own margin curve, carried outward at the level it sits at
  incisal     centrals longest, laterals about half a millimetre shorter, canines continuing the same
              curve. Half a millimetre is taken from the crown table's own central height (0.5 / 9.67 of
              the central's measured height), so the proposal does not need a millimetre calibration to
              exist; when a calibration is present the number is reported in millimetres too.
  zenith      Chu 2009, the scallop zenith at 0.375 of the width from the distal contact, as everywhere
              else in this chain

Three rules that make it honest:

  it is drawn in its own colour and labelled proposed, and nothing about it is reported as measured;
  it says what it is built on, in one sentence, because two measured centrals and five proposed teeth is
  a proposal built on one anchor and the picture must not imply six measured teeth;
  with no measured tooth there is no proposal at all, the same way there is no contour.

A proposal is allowed to be an opinion. It is not allowed to look like a measurement.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

RATIOS = (("lateral", 0.62), ("canine", 0.51))     # perceived, the same set the ladder locates with
LATERAL_SHORT_MM = 0.5                              # laterals about half a millimetre shorter than the centrals
CENTRAL_PAPER_H_MM = 9.67                           # the crown table's central height, the denominator for that 0.5
CANINE_SHORT_MM = 1.0                               # the canine continues the same curve
ZENITH_FRAC = 0.375


def build(run, mmpp=None):
    """Propose the teeth either side of the measured anchor, or say why there is no proposal."""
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
    # the anchor is the widest measured tooth that carries both a margin curve and an incisal line
    usable = [t for t in teeth if t.get("margin_curve") and any(v is not None for v in t["margin_curve"])]
    if not usable:
        out["reason"] = ("no measured tooth carries a margin curve, so there is nothing to hang a proposal on")
        return out
    anchor = max(usable, key=lambda t: t["w_px"])
    x0, x1 = anchor["x0"], anchor["x1"]
    w = float(anchor["w_px"])
    inc = np.array([np.nan if v is None else v for v in anchor["incisal"]], dtype=float)
    margin = np.array([np.nan if v is None else v for v in anchor["margin_curve"]], dtype=float)
    inc_mid = float(np.nanmedian(inc))
    cerv_mid = float(np.nanmedian(margin))
    h_anchor = abs(inc_mid - cerv_mid)
    upper = run.get("arch") == "upper"
    step = -1 if upper else 1                     # shorter tooth: the incisal edge moves toward the gum
    out.update(available=True,
               anchor=dict(span_px=[x0, x1], width_px=int(w), height_px=round(h_anchor, 1),
                           incisal_y=round(inc_mid, 1), cervical_y=round(cerv_mid, 1)),
               basis=["the measured tooth at x%d to x%d, %d px wide, is the anchor" % (x0, x1, int(w)),
                      "widths: golden proportion of the visible widths in a frontal smile, lateral 0.62 and canine 0.51 of the central's apparent width",
                      "cervical level: carried outward at the anchor's own margin level",
                      "incisal: centrals longest, laterals 0.5 mm shorter (0.5/%.2f of the anchor's height, so it needs no calibration), canines continuing the curve" % CENTRAL_PAPER_H_MM,
                      "scallop zenith at %.3f of the width from the distal contact (Chu 2009)" % ZENITH_FRAC])
    short_frac = dict(lateral=LATERAL_SHORT_MM / CENTRAL_PAPER_H_MM, canine=CANINE_SHORT_MM / CENTRAL_PAPER_H_MM)
    for side, sign in (("left", -1), ("right", 1)):
        prev = x0 if sign < 0 else x1
        for name, frac in RATIOS:
            wpx = frac * w
            contact = prev + sign * wpx
            a_, b_ = int(round(min(prev, contact))), int(round(max(prev, contact)))
            inc_y = inc_mid + step * short_frac[name] * h_anchor
            # the proposed contour: the cervical line at the anchor's level, the incisal edge at the proposed
            # height, closed at the two contacts. It is a shape, not a fitted margin, and it says so.
            poly = [[a_, round(cerv_mid, 1)], [b_, round(cerv_mid, 1)],
                    [b_, round(inc_y, 1)], [a_, round(inc_y, 1)], [a_, round(cerv_mid, 1)]]
            t = dict(status="proposed", name=name, side=side, span_px=[a_, b_], width_px=int(round(wpx)),
                     width_mm=(round(wpx * mmpp, 2) if mmpp else None),
                     incisal_y=round(inc_y, 1), cervical_y=round(cerv_mid, 1),
                     height_px=round(abs(inc_y - cerv_mid), 1),
                     height_mm=(round(abs(inc_y - cerv_mid) * mmpp, 2) if mmpp else None),
                     contour=poly,
                     basis=("width from the golden proportion (%.2f of the anchor); incisal edge %s than the anchor by %.2f of its height"
                            % (frac, "shorter" if step < 0 else "shorter", short_frac[name])))
            if mmpp:
                t["incisal_short_mm"] = round(short_frac[name] * h_anchor * mmpp, 2)
            out["teeth"].append(t)
            prev = contact
            if contact < 0 or contact > run.get("width_px_image", 10 ** 9):
                break
            if a_ < 0 or b_ > run.get("width_px_image", 10 ** 9):
                out["teeth"].pop()          # never place a tooth outside the frame
                out["notes"].append("the %s %s is not proposed: its span falls outside the photograph" % (side, name))
                break
    measured = len([t for t in (run.get("teeth") or []) if t.get("w_px")])
    out["summary"] = ("%d measured %s and %d proposed teeth: this is a proposal built on %s anchor%s, not a set of measurements"
                      % (measured, "tooth" if measured == 1 else "teeth", len(out["teeth"]),
                         "one" if measured == 1 else "%d" % measured, "" if measured == 1 else "s"))
    out["notes"].append("proposed teeth are drawn as rectangles at the anchor's cervical level: a shape, not a fitted "
                        "margin, and no proposed tooth is reported as measured")
    return out
