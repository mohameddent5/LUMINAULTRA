"""Where the mouth is, before anything is measured.

The band detector that the contact finder uses looks for a bright, low-red-excess horizontal run
anywhere in the frame. On a close-up plate that run is the teeth. On a phone photograph it is the
forehead, and the enamel mask calls skin and lip enamel, so the finder searched the wrong pixels
and reported nothing. This module fixes the search region rather than the thresholds: a face
landmark model (MediaPipe Face Mesh, Apache 2.0) gives the inner lip contour, everything outside
it is masked out, and the tooth row is then located inside the lip.

Measured limit, not a guess: the landmark model needs a whole face in the frame. On
image-d3384b8b.jpg it finds one; on the three closest photographs he sent (image-e8bf96e4,
image-c8ec4373, image-9afee1fd) it returns nothing at any detection confidence down to 0.15,
because those frames are mouth only. So a close frame cannot be localised from itself and has to
be positioned relative to a wide frame.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw

# the inner lip contour, as a closed loop of Face Mesh indices
INNER_LIP = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]


def inner_lip(im, conf=0.5):
    """The inner lip contour in image pixels, or None when no face is found in this frame."""
    try:
        import mediapipe as mp
    except Exception:
        return None
    W, H = im.size
    with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, max_num_faces=1,
                                         refine_landmarks=True, min_detection_confidence=conf) as fm:
        r = fm.process(np.asarray(im.convert("RGB")))
    if not r.multi_face_landmarks:
        return None
    lm = r.multi_face_landmarks[0].landmark
    pts = [(lm[i].x * W, lm[i].y * H) for i in INNER_LIP]
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return {"polygon": [(round(x, 1), round(y, 1)) for x, y in pts],
            "box": [int(min(xs)), int(min(ys)), int(max(xs)), int(max(ys))],
            "width_px": int(max(xs) - min(xs)), "height_px": int(max(ys) - min(ys))}


def masked(im, poly, shrink=0.0):
    """The frame with everything outside the lip polygon blacked out, so skin and lip cannot read as enamel."""
    W, H = im.size
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    if shrink:
        cx = sum(p[0] for p in poly) / len(poly)
        cy = sum(p[1] for p in poly) / len(poly)
        poly = [(cx + (x - cx) * (1 - shrink), cy + (y - cy) * (1 - shrink)) for x, y in poly]
    d.polygon(poly, fill=255)
    out = Image.new("RGB", (W, H), (0, 0, 0))
    out.paste(im, (0, 0), m)
    return out


def mouth(im, conf=0.5):
    """The mouth region for the finder: the lip contour, a masked frame, and the crop to search in."""
    lip = inner_lip(im, conf)
    if lip is None:
        return {"found": False, "reason": ("no face in this frame: the landmark model needs a whole face, and this "
                                          "frame holds only the mouth, so it cannot be localised from itself")}
    x0, y0, x1, y1 = lip["box"]
    pad = max(4, int(0.02 * max(x1 - x0, y1 - y0)))
    box = [max(0, x0 - pad), max(0, y0 - pad), min(im.size[0], x1 + pad), min(im.size[1], y1 + pad)]
    m = masked(im, lip["polygon"])
    return {"found": True, "lip": lip, "box": box, "masked": m, "crop": m.crop(tuple(box)),
            "basis": ("the inner lip contour from the face landmark model; nothing outside it is searched, so the "
                      "forehead cannot be chosen and the lip cannot be read as enamel")}


if __name__ == "__main__":
    import final_inv as FI
    from contact_finder import clean_image
    from finder5 import find5
    for name in sys.argv[1:]:
        p = name if os.path.exists(name) else "/downloads/" + name
        im = Image.open(p).convert("RGB")
        r = mouth(im)
        print("==", os.path.basename(p), im.size)
        if not r["found"]:
            print("   ", r["reason"]); continue
        print("    lip box", r["box"], "width", r["lip"]["width_px"], "height", r["lip"]["height_px"])
        fc = find5(r["crop"])
        print("    find5 in the mouth crop: band", fc["band"], "split", fc.get("split"),
              "contacts", [round(c["x"] + r["box"][0], 1) for ar in fc["arches"] for c in ar["contacts"]])
