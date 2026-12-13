"""
LuminaUltra adaptive DSD core  (numpy only; needs lumina_dsd_algorithms.py beside it)

Goal: give a usable, labelled result on as many mouths as the evidence allows,
without ever drawing from an unstated guess.  "Force" here means: the pipeline never
stops at a refusal.  It degrades through tiers and says exactly what each tier covers:

  FULL         measured edge, pitch ok, move inside limit
  PROVISIONAL  move clamped to the limit; the remainder is stated, not drawn
  LENGTH_FREE  no pitch trust -> only axis / midline moves (no length claim)
  NO_DRAW      no tooth/edge evidence at all -> says what capture is needed

What it adapts to (all derived from the frame itself, so exposure and colour cast cancel):
  * lighting: gray-world / reference-patch white balance, then CLUSTER-RELATIVE thresholds
  * tissues: k-means in CIELAB labels tooth / lip+gum / cavity / other per photo
  * bite: closed bites use the contact-valley edge model, open bites the step model
  * lip pigment, worn or restored edges, missing teeth: set in OralProfile
  * tooth shape: target is a BAND, move goes to the nearest band edge (or the
    contralateral tooth's own ratio), never to a single universal number
Nothing here can promise zero mistakes.  It promises every output states its
uncertainty and what it does not cover.  L here is CIELAB 0-100 (not OpenCV 0-255).
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from lumina_dsd_algorithms import find_incisal_edge, tooth_frame, ToothFrame

# ------------------------------------------------------------------ config
@dataclass
class OralProfile:
    bite: str = "auto"                 # auto | open | edge | closed
    lip_pigment: str = "auto"          # auto | light | medium | dark
    gingival_display: str = "auto"     # auto | low | average | high | gummy (reported, not forced)
    worn_teeth: tuple = ()             # e.g. ("t11",): wear/chip -> never blame target for W/L
    missing_teeth: tuple = ()          # excluded from mirroring
    white_ref_patch: Optional[tuple] = None   # (x0,y0,x1,y1) of a white/grey reference in the frame
    n_rays: int = 7


@dataclass
class Targets:
    """DECLARED defaults; replace with own-cohort values (derive_target in part 2)."""
    band: tuple = (0.65, 1.00)
    limit_frac: float = 0.30
    source: str = "DECLARED band, not measured"


LIP_A_PRIOR = {"light": 22.0, "medium": 16.0, "dark": 11.0}   # a* priors, blended 30% only
MIRROR = {"t11": "t21", "t21": "t11", "t12": "t22", "t22": "t12", "t13": "t23", "t23": "t13"}


# --------------------------------------------------------- colour + light
def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    c = rgb.astype(float) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = (lin @ M.T) / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]),
                     200 * (f[..., 1] - f[..., 2])], -1)


def white_balance(rgb: np.ndarray, patch: Optional[tuple] = None) -> np.ndarray:
    """Gains so the reference patch (if given) or the trimmed frame mean is neutral.
    Patch beats gray-world: a mouth is mostly red, gray-world alone over-corrects."""
    x = rgb.astype(float)
    if patch:
        x0, y0, x1, y1 = patch
        ref = x[y0:y1, x0:x1].reshape(-1, 3).mean(0)
    else:
        lum = x.mean(2)
        lo, hi = np.percentile(lum, [10, 90])
        ref = x[(lum >= lo) & (lum <= hi)].mean(0)
    gains = ref.mean() / np.maximum(ref, 1e-6)
    return np.clip(x * gains, 0, 255)


def kmeans_tissues(lab: np.ndarray, iters: int = 15, max_px: int = 20000):
    """4 clusters in Lab, deterministic init.  Returns labels map and named centres."""
    h, w, _ = lab.shape
    X = lab.reshape(-1, 3)
    idx = np.linspace(0, len(X) - 1, min(max_px, len(X))).astype(int)
    S = X[idx]
    C = np.stack([S[np.argmin(S[:, 0])], S[np.argmax(S[:, 0])], S[np.argmax(S[:, 1])],
                  S[np.argsort(S[:, 0])[len(S) // 2]]])
    for _ in range(iters):
        a = np.argmin(((S[:, None] - C[None]) ** 2).sum(2), 1)
        for k in range(4):
            if (a == k).any():
                C[k] = S[a == k].mean(0)
    lab_all = np.argmin(((X[:, None] - C[None]) ** 2).sum(2), 1).reshape(h, w)
    order = list(range(4))
    cav = min(order, key=lambda k: C[k, 0]); order.remove(cav)
    lip = max(order, key=lambda k: C[k, 1]); order.remove(lip)
    tooth = max(order, key=lambda k: C[k, 0]); order.remove(tooth)
    other = order[0]
    names = {"cavity": cav, "lip": lip, "tooth": tooth, "other": other}
    return lab_all, {n: C[k] for n, k in names.items()}, {n: float((lab_all == k).mean()) for n, k in names.items()}


@dataclass
class AdaptiveThresholds:
    a_lip: float
    L_dark: float
    min_drop: float
    valley_depth: float
    cavity_frac: float
    bite: str


def derive_thresholds(centres: dict, fracs: dict, profile: OralProfile) -> AdaptiveThresholds:
    """Everything is a fraction of THIS photo's own tooth-vs-tissue contrast, so exposure
    and colour cast scale out.  Lip-pigment prior is blended at 30% only."""
    t, l, c = centres["tooth"], centres["lip"], centres["cavity"]
    a_lip = 0.5 * (t[1] + l[1])
    if profile.lip_pigment in LIP_A_PRIOR:
        a_lip = 0.7 * a_lip + 0.3 * LIP_A_PRIOR[profile.lip_pigment]
    span_c, span_l = t[0] - c[0], t[0] - l[0]
    bite = profile.bite
    if bite == "auto":
        bite = "closed" if fracs["cavity"] < 0.03 else ("edge" if fracs["cavity"] < 0.10 else "open")
    return AdaptiveThresholds(
        a_lip=float(a_lip),
        L_dark=float(c[0] + 0.35 * span_c),
        min_drop=float(max(4.0, 0.4 * min(span_c, span_l))),
        valley_depth=float(max(4.0, (0.25 if bite == "closed" else 0.35) * span_c)),
        cavity_frac=fracs["cavity"], bite=bite)


# ------------------------------------------------------------ measurement
def bilinear(img: np.ndarray, xs, ys):
    h, w = img.shape
    xs, ys = np.clip(xs, 0, w - 1.001), np.clip(ys, 0, h - 1.001)
    x0, y0 = np.floor(xs).astype(int), np.floor(ys).astype(int)
    fx, fy = xs - x0, ys - y0
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy) +
            img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)


@dataclass
class Measure:
    tooth: str
    width: float
    mask_len: float
    edge_len: Optional[float]      # gingival end -> detected edge, px
    sigma: float                   # robust spread of edge across rays, px
    conf: float
    kinds: list = field(default_factory=list)
    frame: Optional[ToothFrame] = None

    @property
    def length(self) -> float:
        return self.edge_len if (self.edge_len is not None and self.conf >= 0.5) else self.mask_len

    @property
    def wl(self) -> float:
        return self.width / self.length


def measure_tooth(name, mask, Limg, aimg, th: AdaptiveThresholds, n_rays=7,
                  down_hint=(0.0, 1.0)) -> Optional[Measure]:
    """Edge from several rays parallel to the TOOTH axis (median, MAD spread), so one
    bad ray (reflection, hair, floss line) cannot move the edge."""
    if mask.sum() < 50:
        return None
    tf = tooth_frame(mask, down_hint)
    start = tf.centroid - tf.long_axis * (tf.length / 2)
    s = np.arange(int(tf.length * 1.6), dtype=float)
    pos, kinds = [], []
    for off in np.linspace(-0.3, 0.3, n_rays) * tf.width:
        p = start + tf.wide_axis * off
        xs, ys = p[0] + tf.long_axis[0] * s, p[1] + tf.long_axis[1] * s
        e = find_incisal_edge(bilinear(Limg, xs, ys), bilinear(aimg, xs, ys),
                              min_drop=th.min_drop, a_lip=th.a_lip, L_dark=th.L_dark,
                              valley_depth=th.valley_depth)
        if e is not None:
            pos.append(float(e.pos)); kinds.append(e.kind)
    if not pos:
        return Measure(name, tf.width, tf.length, None, float("inf"), 0.0, [], tf)
    pos = np.array(pos)
    med = float(np.median(pos))
    sigma = max(0.5, 1.4826 * float(np.median(np.abs(pos - med))))
    conf = (len(pos) / n_rays) * (1.0 - min(1.0, sigma / (0.1 * tf.length)))
    return Measure(name, tf.width, tf.length, med, sigma, float(conf), kinds, tf)


# ------------------------------------------------------------ proposals
@dataclass
class Result:
    tooth: str
    tier: str
    move_px: float = 0.0
    move_mm: Optional[float] = None
    uncertainty_mm: Optional[float] = None
    target_wl: Optional[float] = None
    target_source: str = ""
    does_not_cover: list = field(default_factory=list)
    reason: str = ""


def choose_ratio(m: Measure, partner: Optional[Measure], band: tuple, profile: OralProfile):
    """Nearest-in-band ratio (minimum intervention).  If the contralateral tooth is
    well measured, plausible and not worn, match ITS ratio: the patient's own symmetry
    beats any population number."""
    lo, hi = band
    if (partner and partner.tooth not in profile.worn_teeth and partner.conf >= 0.6
            and lo <= partner.wl <= hi):
        return partner.wl, f"contralateral {partner.tooth}"
    return float(np.clip(m.wl, lo, hi)), "nearest edge of declared band"


def propose(m: Optional[Measure], partner, tg: Targets, profile: OralProfile,
            length_ok: bool, px_per_mm: Optional[float], tooth: str) -> Result:
    if m is None:
        return Result(tooth, "NO_DRAW", reason=f"{tooth}: no tooth mask. Needs: tooth visible and segmented "
                      "(retake with lip retracted until the whole crown shows).")
    unit = (1 / px_per_mm) if px_per_mm else None
    notcov = ["shade", "occlusion function", "root/periodontal status"]
    if not length_ok:
        return Result(tooth, "LENGTH_FREE", does_not_cover=notcov + ["any length / W-L claim (pitch not trusted)"],
                      reason=f"{tooth}: pitch unverified: only axis and midline moves are offered; "
                      "attest or check pitch to unlock length.")
    if m.edge_len is None and m.conf == 0.0:
        notcov.append("incisal edge position (no edge found; mask length used)")
    r, src = choose_ratio(m, partner, tg.band, profile)
    move = m.width / r - m.length
    frac = abs(move) / m.length
    unc = m.sigma * unit if unit and np.isfinite(m.sigma) else None
    if tooth in profile.worn_teeth:
        notcov.append("W/L is not a valid target for a worn/chipped crown; edge restoration is a clinical decision")
    if frac <= tg.limit_frac and m.conf >= 0.5:
        return Result(tooth, "FULL", move, move * unit if unit else None, unc, r, src, notcov,
                      f"move {frac:.0%} of length, conf {m.conf:.2f}")
    clamped = math.copysign(min(abs(move), tg.limit_frac * m.length), move)
    rest = abs(move) - abs(clamped)
    why = (f"needs {frac:.0%} of length" if frac > tg.limit_frac else f"edge conf {m.conf:.2f} < 0.5")
    return Result(tooth, "PROVISIONAL", clamped, clamped * unit if unit else None, unc, r, src,
                  notcov + [f"remaining {rest:.1f} px not drawn"], f"{tooth}: {why}; clamped, not extrapolated")


def run_dsd(rgb: np.ndarray, teeth: dict, profile: OralProfile = OralProfile(),
            targets: Targets = Targets(), px_per_mm: Optional[float] = None,
            length_ok: bool = False) -> dict:
    """teeth: {'t11': bool mask, ...} from the engine's own tooth detector.
    length_ok: pass part2.length_claims_allowed(pitch_state)."""
    img = white_balance(rgb, profile.white_ref_patch)
    lab = rgb_to_lab(img)
    _, centres, fracs = kmeans_tissues(lab)
    th = derive_thresholds(centres, fracs, profile)
    ms = {t: measure_tooth(t, m, lab[..., 0], lab[..., 1], th, profile.n_rays)
          for t, m in teeth.items() if t not in profile.missing_teeth}
    res = {t: propose(m, ms.get(MIRROR.get(t)), targets, profile, length_ok, px_per_mm, t)
           for t, m in ms.items()}
    return {"results": res, "thresholds": th, "measures": ms, "centres": centres}


def report(out: dict) -> str:
    th = out["thresholds"]
    lines = [f"bite={th.bite} cavity={th.cavity_frac:.0%} a_lip={th.a_lip:.1f} L_dark={th.L_dark:.1f}"]
    for t, r in out["results"].items():
        mm = f"{r.move_mm:+.2f}mm" if r.move_mm is not None else f"{r.move_px:+.1f}px"
        lines.append(f"{t}: {r.tier} {mm} target={r.target_wl and round(r.target_wl, 2)} [{r.target_source}] {r.reason}")
    return "\n".join(lines)


# ---------------------------------------------------------------- self-test
def _synthetic(exposure=1.0, cast=(1, 1, 1), seed=0):
    rng = np.random.default_rng(seed)
    img = np.zeros((220, 220, 3))
    img[:] = (205, 120, 120)                       # lip
    img[40:130, 40:100] = (232, 218, 185)          # tooth A
    img[40:130, 110:170] = (232, 218, 185)         # tooth B
    img[130:190, 30:190] = (35, 18, 22)            # dark cavity below
    img = img * exposure * np.array(cast) + rng.normal(0, 3, img.shape)
    return np.clip(img, 0, 255)


if __name__ == "__main__":
    mA = np.zeros((220, 220), bool); mA[40:130, 40:100] = True
    mB = np.zeros((220, 220), bool); mB[40:130, 110:170] = True
    print("true edge distance from gingival end: 90 px, W=60 -> W/L 0.67\n")
    for name, kw in {"normal": {}, "dark exposure": dict(exposure=0.55),
                     "bright": dict(exposure=1.25), "warm cast": dict(cast=(1.15, 1.0, 0.8)),
                     "cool cast": dict(cast=(0.85, 1.0, 1.2))}.items():
        out = run_dsd(_synthetic(**kw), {"t11": mA, "t21": mB}, length_ok=True, px_per_mm=7.0)
        m = out["measures"]["t11"]
        print(f"{name:14s} edge={m.edge_len:.1f}px sigma={m.sigma:.2f} conf={m.conf:.2f} "
              f"-> {out['results']['t11'].tier}")
    print()
    print(report(run_dsd(_synthetic(), {"t11": mA, "t21": mB}, length_ok=False)))
    print()
    # wide worn crown (W/L 1.27): minimum move to band edge instead of a 0.80 claim
    img = _synthetic()
    img[40:130, 110:170] = (232, 218, 185)
    wide = np.zeros((220, 220), bool); wide[40:120, 20:122] = True   # 102 x 80 -> 1.27
    out = run_dsd(img, {"t11": wide}, profile=OralProfile(worn_teeth=("t11",)), length_ok=True, px_per_mm=7.0)
    print(report(out))
