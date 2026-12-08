"""Synthetic anterior frames with exact boundary geometry.

Research fixture generator for research/clause3/run.ts. It draws six maxillary anterior
teeth (FDI 13, 12, 11, 21, 22, 23) with the image evidence a real intraoral photograph
carries for each of the four boundaries clause 3 names: a luminance trough at the
interproximal contact, a brightness step at the incisal edge, and a chroma change at the
gingival margin. The exact geometry of those four curves is written next to the image.

This is a controlled test world, not a photograph. A method that passes here has passed
this world; it has not been shown to work on a patient. Every frame carries
"provenance": "synthetic" and the harness prints it.

Usage:  python3 research/clause3/synth_frames.py [--out research/clause3/frames]
"""

from __future__ import annotations

import argparse
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw

W, H = 480, 320
SS = 2  # supersample factor for rasterisation

FDIS = [13, 12, 11, 21, 22, 23]
# fdi: (mesiodistal width mm, crown height mm, incisal offset mm, kind)
SPEC = {
    13: (7.6, 10.0, 0.9, "canine"),
    12: (6.6, 9.0, 1.4, "lateral"),
    11: (8.5, 10.5, 0.0, "central"),
    21: (8.5, 10.5, 0.0, "central"),
    22: (6.6, 9.0, 1.4, "lateral"),
    23: (7.6, 10.0, 0.9, "canine"),
}

LIP = (170, 96, 100)
GINGIVA = (198, 136, 130)
CAVITY = (44, 32, 34)
ENAMEL = (236, 232, 223)


def smoothstep(x: float) -> float:
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def box_blur(a: np.ndarray, radius: int, passes: int = 3) -> np.ndarray:
    """Separable box blur; three passes approximate a gaussian."""
    if radius <= 0:
        return a
    out = a.astype(np.float32)
    for _ in range(passes):
        for axis in (0, 1):
            pad = [(0, 0), (0, 0), (0, 0)]
            pad[axis] = (radius + 1, radius)
            p = np.pad(out, pad, mode="edge")
            c = np.cumsum(p, axis=axis)
            n = out.shape[axis]
            if axis == 0:
                out = (c[2 * radius + 1:, :, :] - c[:n, :, :]) / (2 * radius + 1)
            else:
                out = (c[:, 2 * radius + 1:, :] - c[:, :n, :]) / (2 * radius + 1)
    return out


def tooth_curves(du_centre: float, hw: float, h: float, taper: float, dip: float, cusp: float, n: int = 40):
    """Four boundary curves in the tooth's own row coordinates (u across, v down, mm).

    v = 0 at the zenith (mid-facial, most apical point of the margin), v = h at the incisal edge.
    The cervical margin dips toward the interproximal (the papilla sits incisal to the zenith).
    """

    def v_cerv(du: float) -> float:
        return dip * (du / max(1e-6, hw)) ** 2

    def v_edge(du: float) -> float:
        return h + cusp * (du / max(1e-6, 0.9 * hw)) ** 2

    def prof(t: float) -> float:
        base = 1.0 - taper * (1.0 - smoothstep(t / 0.35)) if t < 0.35 else 1.0
        if t > 0.84:
            k = (t - 0.84) / 0.16
            base *= 0.12 + 0.88 * math.sqrt(max(0.0, 1.0 - k * k))
        return base

    right, left = [], []
    for t in np.linspace(0.0, 1.0, n):
        for sign, acc in ((1.0, right), (-1.0, left)):
            du = du_centre + sign * hw * prof(t)
            v0 = v_cerv(du - du_centre)
            acc.append((du, v0 + t * (v_edge(du - du_centre) - v0)))
    du_l = left[-1][0] - du_centre
    du_r = right[-1][0] - du_centre
    incisal = [(du_centre + du, v_edge(du)) for du in np.linspace(du_l, du_r, 16)]
    cervical = [(du_centre + du, v_cerv(du)) for du in np.linspace(du_l, du_r, 16)]
    return {"right": right, "left": left, "incisal": incisal, "cervical": cervical}


def build_layout(spec: dict):
    """Teeth along a row, in row coordinates (u mm from the dental midline, v mm down)."""
    scale = spec.get("scale", 1.0)
    ppm = 8.6 * scale
    crowd = spec.get("crowd", 0.0)
    gap = spec.get("gap_mm", 0.0)
    shape = spec.get("shape", "natural")

    widths = {f: SPEC[f][0] for f in FDIS}
    if shape == "varied":
        widths[11] = widths[21] = 8.9  # squarer centrals
        widths[12] = widths[22] = 6.1  # narrower laterals
        widths[13] = widths[23] = 8.1
    if shape == "tapered":
        widths[11] = widths[21] = 8.0
        widths[13] = widths[23] = 7.2

    # place from the midline outward; u grows to the image right
    centres = {}
    u_edge = gap / 2.0
    for f in [11, 12, 13]:
        w = widths[f] * (1 - crowd)
        centres[f] = u_edge - w / 2
        u_edge -= w
    u_edge = gap / 2.0
    for f in [21, 22, 23]:
        w = widths[f] * (1 - crowd)
        centres[f] = u_edge + w / 2
        u_edge += w

    teeth = []
    for f in FDIS:
        w_mm, h_mm, short, kind = SPEC[f]
        w_mm = widths[f]
        hw = w_mm / 2 * (1 - crowd)
        h = h_mm - short
        taper = 0.12
        dip = 0.10 * h
        cusp = 0.0
        if kind == "canine":
            cusp = 0.09 * h
            taper = 0.16
        if shape == "varied":
            taper = {"central": 0.07, "lateral": 0.17, "canine": 0.18}[kind]
        if shape == "tapered":
            taper = 0.19
        curves = tooth_curves(centres[f], hw, h, taper, dip, cusp)
        teeth.append({"fdi": f, "du": centres[f], "hw": hw, "h": h, "kind": kind, "curves": curves})
    return teeth, ppm


def render(spec: dict) -> tuple[np.ndarray, dict]:
    teeth, ppm = build_layout(spec)
    rot = math.radians(spec.get("rot", 0.0))
    cr, sr = math.cos(rot), math.sin(rot)
    # row origin: where (u=0, v=0) sits in the image, in px
    u0, v0 = W / 2 + spec.get("shift_x", 0.0), H * 0.36

    def to_px(du: float, dv: float):
        return (u0 + ppm * (du * cr - dv * sr), v0 + ppm * (du * sr + dv * cr))

    img = Image.new("RGB", (W * SS, H * SS), LIP)
    dr = ImageDraw.Draw(img)

    def quad(u_a, u_b, v_a, v_b, colour):
        pts = [to_px(u_a, v_a), to_px(u_b, v_a), to_px(u_b, v_b), to_px(u_a, v_b)]
        dr.polygon([(x * SS, y * SS) for x, y in pts], fill=colour)

    edge_max = max(t["h"] for t in teeth)
    v_lip = -2.6  # gingival display above the zenith, mm
    v_cavity = edge_max + 0.8
    v_lower_lip = edge_max + 3.4
    quad(-400, 400, v_lip, v_cavity, GINGIVA)
    quad(-400, 400, v_cavity, v_lower_lip, CAVITY)
    quad(-400, 400, v_lower_lip, 400, LIP)

    # ---- teeth ----
    mask_imgs = {}
    for t in teeth:
        c = t["curves"]
        loop = c["right"] + list(reversed(c["incisal"])) + list(reversed(c["left"])) + c["cervical"]
        pts = [to_px(du, dv) for du, dv in loop]
        dr.polygon([(x * SS, y * SS) for x, y in pts], fill=ENAMEL)
        m = Image.new("L", (W * SS, H * SS), 0)
        ImageDraw.Draw(m).polygon([(x * SS, y * SS) for x, y in pts], fill=255)
        mask_imgs[t["fdi"]] = m

    # ---- interproximal contact: a darker band on the shared boundary, plus an incisal embrasure ----
    contact = spec.get("contact", "trough")
    if contact != "none":
        wid = 2.4 if contact == "strong" else 1.5
        for a, b in zip(teeth, teeth[1:]):
            curve = a["curves"]["right"] if a["du"] < b["du"] else a["curves"]["left"]
            pts = [to_px(du, dv) for du, dv in curve]
            dr.line([(x * SS, y * SS) for x, y in pts], fill=(188, 178, 168), width=max(1, int(wid * SS)))
            # embrasure: the dark triangle between two crowns, apex at the contact point and
            # base at the incisal edge. It must not sit below either incisal edge, or it becomes a
            # falling edge that is not the incisal edge.
            du_a = a["curves"]["right"][-1][0] if a["du"] < b["du"] else a["curves"]["left"][-1][0]
            du_b = b["curves"]["left"][-1][0] if a["du"] < b["du"] else b["curves"]["right"][-1][0]
            mid = (du_a + du_b) / 2
            v_base = max(a["h"], b["h"])
            tri = [to_px(mid, v_base - 2.0), to_px(mid - 0.30, v_base), to_px(mid + 0.30, v_base)]
            dr.polygon([(x * SS, y * SS) for x, y in tri], fill=(120, 104, 100))

    # ---- occluders: the upper lip over the gingiva, optionally over the cervical third ----
    occ = spec.get("occlusion")
    occluder_mask = np.zeros((H * SS, W * SS), dtype=bool)
    if occ in ("lip_top", "lip_all"):
        # lip_top: the lip comes down over the cervical third of the centrals (v grows downward from
        # the zenith, so this must be positive); lip_all: over every incisal edge
        v_cut = 0.35 * teeth[2]["h"] if occ == "lip_top" else min(t["h"] for t in teeth) - 0.4
        layer = Image.new("RGB", (W * SS, H * SS), LIP)
        ml = Image.new("L", (W * SS, H * SS), 0)
        pts = [to_px(-400, -400), to_px(400, -400), to_px(400, v_cut), to_px(-400, v_cut)]
        poly = [(x * SS, y * SS) for x, y in pts]
        ImageDraw.Draw(ml).polygon(poly, fill=255)
        img.paste(layer, (0, 0), ml)
        occluder_mask |= np.array(ml) > 127

    small = img.resize((W, H), Image.LANCZOS)
    arr = np.asarray(small).astype(np.float32)

    # ---- shading, blur, noise ----
    light = spec.get("light", "flat")
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    if light == "side":
        arr *= (0.72 + 0.55 * (xx / W))[:, :, None]
        spec_bump = np.exp(-(((xx - W * 0.30) / (W * 0.10)) ** 2 + ((yy - H * 0.52) / (H * 0.16)) ** 2))
        arr += (46.0 * spec_bump)[:, :, None]
    elif light == "dim":
        arr = arr * 0.55 + 22.0
    elif light == "gradient":
        arr *= (1.05 - 0.25 * (yy / H))[:, :, None]

    r = int(round(spec.get("blur", 0.7) * SS / 2))
    arr = box_blur(arr, r)
    contrast = spec.get("contrast", 1.0)
    if contrast != 1.0:
        mean = arr.mean()
        arr = mean + (arr - mean) * contrast
    rng = np.random.default_rng(spec.get("seed", 1))
    arr += rng.normal(0.0, spec.get("noise", 3.0), arr.shape)
    arr = np.clip(arr, 0, 255).astype(np.uint8)

    # ---- visible geometry + boxes from the visible mask ----
    out_teeth = []
    for t in teeth:
        m = np.array(mask_imgs[t["fdi"]].resize((W, H), Image.BOX)) > 127
        visible = m & ~occluder_mask.reshape(H, SS, W, SS).max(axis=(1, 3))
        ys, xs = np.nonzero(visible)
        share = float(visible.sum()) / max(1, int(m.sum()))
        c = t["curves"]
        mesial_side = "right" if t["du"] < 0 else "left"
        distal_side = "left" if mesial_side == "right" else "right"
        out_teeth.append({
            "fdi": t["fdi"],
            "kind": t["kind"],
            "visibleShare": round(share, 3),
            "box": None if len(xs) == 0 else {
                "x": float(xs.min()), "y": float(ys.min()),
                "w": float(xs.max() - xs.min() + 1), "h": float(ys.max() - ys.min() + 1),
            },
            "boundaries": {
                name: [[round(x, 2), round(y, 2)] for x, y in (to_px(du, dv) for du, dv in c[key])]
                for name, key in (("mesial", mesial_side), ("distal", distal_side),
                                  ("incisal", "incisal"), ("cervical", "cervical"))
            },
        })
    meta = {
        "pxPerMm": ppm,
        "rowAngleDeg": spec.get("rot", 0.0),
        "gingivaVisible": occ != "lip_all",
        "lowerLipVisible": True,
        "params": {k: v for k, v in spec.items() if k != "seed"},
    }
    return arr, {"teeth": out_teeth, **meta}


FRAMES = [
    dict(id="01_base", seed=11),
    dict(id="02_far", seed=12, scale=0.62),
    dict(id="03_near", seed=13, scale=1.42),
    dict(id="04_side_light", seed=14, light="side"),
    dict(id="05_dim", seed=15, light="dim", noise=6.5, contrast=0.85),
    dict(id="06_rot8", seed=16, rot=8.0),
    dict(id="07_rot15", seed=17, rot=15.0),
    dict(id="08_crowded", seed=18, crowd=0.18, contact="none"),
    dict(id="09_contact_strong", seed=19, contact="strong"),
    dict(id="10_diastema", seed=20, gap_mm=0.9, contact="none"),
    dict(id="11_occluded_cervical", seed=21, occlusion="lip_top"),
    dict(id="12_gingiva_hidden", seed=22, occlusion="lip_all"),
    dict(id="13_shapes", seed=23, shape="varied"),
    dict(id="14_thin_gingiva", seed=24, shape="tapered"),
    dict(id="15_defocus", seed=25, blur=2.4, contrast=0.82, noise=2.0),
]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "frames"))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    manifest = []
    for spec in FRAMES:
        arr, gt = render(spec)
        Image.fromarray(arr).save(os.path.join(args.out, f"{spec['id']}.png"))
        frame = {
            "frame": spec["id"],
            "w": W,
            "h": H,
            "provenance": "synthetic",
            "generator": "research/clause3/synth_frames.py",
            "note": "synthetic render with exact boundary geometry; not a clinical photograph",
            **gt,
        }
        with open(os.path.join(args.out, f"{spec['id']}.json"), "w") as fh:
            json.dump(frame, fh, indent=1)
        manifest.append({"frame": spec["id"], "file": f"{spec['id']}.png", "provenance": "synthetic",
                         "teeth": len(gt["teeth"]), "pxPerMm": gt["pxPerMm"]})
        print(f"{spec['id']:22s} {W}x{H}  {len(gt['teeth'])} teeth  {gt['pxPerMm']:.2f} px/mm")
    with open(os.path.join(args.out, "manifest.json"), "w") as fh:
        json.dump({"provenance": "synthetic", "frames": manifest,
                   "clinicalFrames": 0,
                   "note": "No annotated clinical photograph is in this repository. Nothing here is clinical accuracy."},
                  fh, indent=1)
    print(f"\nwrote {len(FRAMES)} frames to {args.out}")


if __name__ == "__main__":
    main()
