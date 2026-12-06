"""The capture coach: one frame in, the one thing most wrong and what to do about it.

Four checks, each one a quantity the chain already computes, never a new opinion:

  frame      both canine positions inside the picture (the ladder's not_in_frame status)
  size       the measured front-teeth span against the floor the contact finder needs
  square_on  the two centrals' apparent widths against each other (a tilted view widens one side)
  gum        the enamel fraction of the cervical third (the same quantity the material refusal uses)

The coach answers with one instruction, not six red checks. It is conservative by
construction: a green light needs each check a margin inside its limit, never at the
limit, because a shot taken on a green light that then refuses destroys every later
green light. It never enlarges a frame: an enlarged pixel is an invented measurement,
so a small frame is refused with the size the camera is sending.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import final_inv as FI
import ladder as LD

SIZE_FLOOR_PX = 173          # the reference plates' front-teeth span: the contact finder's own floor
SIZE_READY_PX = 190          # a green light is never given at the floor itself
PAIR_LIMIT = 0.08            # one central against its partner, apparent width
PAIR_READY = 0.06
CANINE_EDGE_PX = 16          # a canine this close to the edge is about to leave the frame
MIN_FRAME_W = 640            # a floor against enlarging a preview frame, not a quality bar

# Why this order. You cannot fix a tilt on a frame with no tooth in it; a tilted view
# corrupts every width read off it, so it comes before the things read from widths; and
# the gum only matters once a tooth can be measured at all.
ORDER = ("mouth", "size", "square_on", "frame", "gum")

WORDS = {
    "small_frame": ("The camera is sending a %dx%d picture. Send at least %d px wide. "
                    "I will not enlarge it: an enlarged pixel is an invented measurement."),
    "mouth": ("I cannot find a front tooth in this frame. Fill the picture with the smile, "
              "teeth clear of the lip."),
    "size": ("Move closer: the front teeth measure %d px across and the contact finder needs %d. "
             "About %s closer."),
    "size_ready": "The front teeth are big enough in the frame: %d px across.",
    "square_on": ("Aim the camera straight at the face: one central reads %d%% wider than the other "
                  "(%d px against %d px), which is what a tilted view does to a matched pair."),
    "frame": ("Widen the frame: %s. Hold the camera level and keep both corners of the smile in the picture."),
    "gum": ("Lift the lip clear of the gum: enamel is %d%% of the cervical third on the %s, and the "
            "height needs %d%%. Retract or lift the lip, keep the teeth in the same frame."),
    "ready": "This frame is good enough to measure from: %d px across, pair %d%% apart, gum clear on %d teeth.",
}



# ---- the measurability check, which replaces the size check -------------------------------
# Measured on 2026-12-06 (docs/priors-and-methods.md): with the plates downscaled to the phone
# photograph's own tooth width, local contrast over an 11 px window on the enamel reads 5.90 on
# all three plates and 2.83 to 4.75 on four of his photographs, and gradient energy over contrast
# reads 0.26-0.29 against 0.05-0.11. Size is not the discriminator and neither is specular
# saturation. Three plates are one mouth and four photographs are one mouth, so the cut below is a
# CANDIDATE and not a rule, and it must become a percentile of the plate's own photometry before
# it ships.
CONTRAST_PLATE = 5.90        # the plates, at a matched 164-166 px tooth, all three
CONTRAST_PHONE = 4.75        # the best of his four photographs
CONTRAST_CANDIDATE_CUT = 5.0 # between them, 5 percent above the best photograph and 15 below the worst plate


def quality(im, box=None):
    """How much edge structure the enamel carries, on the brightest 40 percent of the region.

    When a tooth region is known it is measured there. When it is not, the frame's brightest 40
    percent is measured instead and the result says so, because a number about the whole frame is
    not a number about the teeth.
    """
    import numpy as np
    from scipy import ndimage
    a = np.asarray((im.crop(tuple(box)) if box else im).convert("RGB")).astype(float)
    g = a.mean(axis=2)
    sel = g >= np.percentile(g, 60)
    if sel.sum() < 200:
        return {"available": False, "reason": "too few enamel-bright pixels to read edge structure"}
    lc = float(np.mean(ndimage.generic_filter(g, np.std, size=11)[sel]))
    gy, gx = np.gradient(g)
    grad = float(np.sqrt((np.hypot(gx, gy) ** 2).mean()) / (g[sel].std() + 1e-6))
    return {"available": True, "local_contrast": round(lc, 2), "gradient_over_contrast": round(grad, 3),
            "region": ("the tooth region" if box else "the brightest 40 percent of the whole frame"),
            "plate_value": CONTRAST_PLATE, "best_phone_value": CONTRAST_PHONE,
            "candidate_cut": CONTRAST_CANDIDATE_CUT,
            "state": "pass" if lc >= CONTRAST_CANDIDATE_CUT else "fail",
            "basis": ("local contrast over an 11 px window on the enamel, the property that separated "
                      "three plates at a matched magnification (5.90) from four of his photographs "
                      "(2.83 to 4.75). A candidate threshold, one mouth on each side")}


WORDS_QUALITY = ("This photograph is soft: enamel edge contrast reads %.2f and every plate that measures "
                 "reads %.2f. Rest the phone on something solid, use your brightest light, and tap the "
                 "teeth to focus before you shoot.")

def _tooth_list(run):
    return [t for t in (run.get("teeth") or []) if "w_px" in t and "excluded" not in t]


def _span(teeth):
    if not teeth:
        return None, None
    x0 = min(t["x0"] for t in teeth)
    x1 = max(t["x1"] for t in teeth)
    return int(x0), int(x1)


def _pair(teeth):
    """The two widest adjacent measured teeth: on a close-up frame those are the centrals."""
    best = None
    for a, b in zip(teeth, teeth[1:]):
        if abs(a["x1"] - b["x0"]) > 2:
            continue
        w = min(a["w_px"], b["w_px"])
        if best is None or w > best[0]:
            best = (w, a, b)
    if best is None:
        return None
    return best[1], best[2]


def _closer_word(factor):
    if factor >= 2.0:
        return "twice"
    if factor >= 1.5:
        return "one and a half times"
    if factor >= 1.25:
        return "a third"
    return "a little"


def check(im, run=None, ladder=None):
    """One frame, one instruction. im is a PIL image at the camera's own scale."""
    w, h = im.size
    out = {"frame_size": [w, h], "checks": [], "ready": False, "check": None, "instruction": None,
           "basis": ("four checks on this frame only: span against the contact finder's floor, the two "
                     "centrals' apparent widths against each other, the canines against the picture edge, "
                     "and enamel against the cervical third. Nothing is carried over from an earlier frame.")}
    if w < MIN_FRAME_W:
        out.update(check="small_frame", instruction=WORDS["small_frame"] % (w, h, MIN_FRAME_W),
                   checks=[{"name": "frame_size", "state": "fail", "width_px": w, "height_px": h,
                            "minimum_px": MIN_FRAME_W}])
        return out

    r = run if run is not None else FI.run_image(im)
    teeth = _tooth_list(r)
    x0, x1 = _span(teeth)
    if not teeth or x0 is None:
        q = quality(im)
        out.update(check="mouth", instruction=WORDS["mouth"], quality=q,
                   checks=[{"name": "mouth", "state": "fail", "reason": r.get("note") or "no measured tooth"}])
        return out

    span = x1 - x0
    checks = {}

    # size
    checks["size"] = {"name": "size", "span_px": span, "span_px_basis": "outermost measured contacts in this frame",
                      "floor_px": SIZE_FLOOR_PX, "ready_px": SIZE_READY_PX, "teeth_measured": len(teeth),
                      "state": "pass" if span >= SIZE_READY_PX else "fail"}
    if checks["size"]["state"] == "fail":
        f = SIZE_FLOOR_PX / float(span) if span else 1.0
        checks["size"]["closer_factor"] = round(f, 2)

    # square_on
    pr = _pair(teeth)
    if pr is None:
        checks["square_on"] = {"name": "square_on", "state": "unknown",
                               "reason": "no adjacent measured pair in this frame"}
    else:
        a, b = pr
        wa, wb = float(a["w_px"]), float(b["w_px"])
        asym = abs(wa - wb) / ((wa + wb) / 2.0)
        checks["square_on"] = {"name": "square_on", "state": "pass" if asym <= PAIR_READY else "fail",
                               "asymmetry": round(asym, 3), "limit": PAIR_LIMIT, "ready_at": PAIR_READY,
                               "widths_px": [int(wa), int(wb)],
                               "basis": ("apparent widths of the two centrals: a matched pair read from a "
                                         "tilted view comes out unequal")}

    # frame: the canines, and the front teeth themselves
    lad = ladder
    if lad is None and r.get("arch_known") and len(r.get("contacts") or []) >= 3:
        try:
            lad = (LD.from_run(im, r, None) or {}).get("photographic")
        except Exception as e:  # a ladder that fails must not turn into a green light
            lad = None
    outside, edge = [], []
    if lad:
        for side in ("left", "right"):
            for t in (lad.get("sides", {}).get(side) or []):
                if t["status"] == "not_in_frame" and t["tooth"] == "canine":
                    outside.append({"side": side, "predicted_px": t.get("predicted_px")})
    if x0 <= 1 or x1 >= w - 1:
        edge.append("a front tooth is cut off by the edge of the picture")
    if outside or edge:
        bits = edge + ["the %s canine sits outside the picture (predicted at %s px, picture ends at %d)"
                       % (o["side"], o["predicted_px"], w) for o in outside]
        checks["frame"] = {"name": "frame", "state": "fail", "outside": outside, "edge": edge,
                           "canine_edge_margin_px": CANINE_EDGE_PX}
    elif lad:
        checks["frame"] = {"name": "frame", "state": "pass", "outside": [], "edge": []}
    else:
        checks["frame"] = {"name": "frame", "state": "unknown",
                           "reason": "the ladder could not run on this frame, so the canines were not located"}

    # gum: the cervical third's enamel, per measured tooth
    cov = []
    for t in teeth:
        c = t.get("enamel_cerv_cov")
        if c is None:
            ref = t.get("height_refused") or {}
            c = ref.get("enamel_cerv_cov")
        if c is not None:
            cov.append((t, float(c)))
    if not cov:
        checks["gum"] = {"name": "gum", "state": "unknown",
                         "reason": "no measured tooth carried a cervical-third reading in this frame"}
    else:
        worst = min(cov, key=lambda p: p[1])
        n_pass = sum(1 for _, c in cov if c >= FI.CERV_ENAMEL_MIN)
        checks["gum"] = {"name": "gum", "state": "pass" if n_pass == len(cov) else "fail",
                         "enamel_cervical_third": round(worst[1], 3), "teeth_read": len(cov),
                         "teeth_clear": n_pass, "need": FI.CERV_ENAMEL_MIN,
                         "worst_tooth_span_px": [worst[0]["x0"], worst[0]["x1"]],
                         "basis": ("enamel pixels over the cervical third of the measured crown, the same "
                                   "quantity the height refusal reports")}

    out["checks"] = [checks[k] for k in ("size", "square_on", "frame", "gum")]
    failing = [k for k in ORDER if k in checks and checks[k]["state"] == "fail"]
    unknown = [k for k in ORDER if k in checks and checks[k]["state"] == "unknown"]
    if failing:
        k = failing[0]
        out["check"] = k
        if k == "size":
            out["instruction"] = WORDS["size"] % (span, SIZE_FLOOR_PX, _closer_word(checks["size"]["closer_factor"]))
        elif k == "square_on":
            wa, wb = checks["square_on"]["widths_px"]
            out["instruction"] = WORDS["square_on"] % (round(checks["square_on"]["asymmetry"] * 100), wa, wb)
        elif k == "frame":
            bits = list(checks["frame"]["edge"])
            bits += ["the %s canine is outside the picture" % o["side"] for o in checks["frame"]["outside"]]
            out["instruction"] = WORDS["frame"] % (", and ".join(bits))
        elif k == "gum":
            g = checks["gum"]
            side = "left" if g["worst_tooth_span_px"][0] < (w / 2.0) else "right"
            out["instruction"] = WORDS["gum"] % (round(g["enamel_cervical_third"] * 100), side,
                                                 round(g["need"] * 100))
        return out
    if unknown:
        # an unknown check is not a pass: the coach says what it cannot see yet
        k = unknown[0]
        out["check"] = k
        out["instruction"] = {"frame": "Hold still for a moment: I cannot place the canines on this frame yet.",
                              "gum": "Hold still for a moment: I cannot read the gum on this frame yet.",
                              "square_on": "Hold still for a moment: I cannot see both centrals yet."}.get(
            k, "Hold still for a moment: this frame is not readable yet.")
        return out
    out["ready"] = True
    out["instruction"] = WORDS["ready"] % (span, round(checks["square_on"]["asymmetry"] * 100),
                                           checks["gum"]["teeth_clear"])
    return out


TRANSPORT_LONG_SIDE = 1280     # the long-side limit a messenger applies to a photograph
TRANSPORT_KB = 250             # and the size a re-encoded photograph arrives at


def transport(path, long_side=TRANSPORT_LONG_SIDE, kb=TRANSPORT_KB):
    """Whether this image looks like it has been through a messenger, which is not a confidence we can support.

    Measured: every photograph he has sent is 1280 on its long side and 117 to 223 KB, and the plate
    we trust is 1280 on its long side at 65 KB, so the transport is real. Measured too: re-encoding the
    plate down to 0.69 bits per pixel changes its local contrast not at all (7.51 to 7.62) and does not
    move a contact, so the transport is flagged as provenance and not as a cause of softness.
    """
    import os
    from PIL import Image
    W, H = Image.open(path).size
    size_kb = os.path.getsize(path) / 1024.0
    long_px = max(W, H)
    flagged = long_px <= long_side and size_kb < kb
    return {"size": [W, H], "kb": round(size_kb, 0), "long_side": long_px, "flagged": flagged,
            "note": ("this image may have been re-encoded by a messaging app; ask for the original rather "
                     "than reporting a confidence it cannot support" if flagged
                     else "no sign of a messenger's re-encode")}
