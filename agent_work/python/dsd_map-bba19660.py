"""DSD_MAP: one map of the dentition built from many live frames (AR / MediaPipe), in arch coordinates.

Idea (new construction): the thing to map is not "pixels", it is the ARCH. Every tooth boundary j sits at an arc length
s_j along the dental arch, and s_{j+1} - s_j is that tooth's TRUE width. A photograph is an observation of the
boundaries through an unknown pose, so we solve all frames together (bundle adjustment on the arch):

  x_img[f, j] = scale_f * ( X(s_j) cos(psi_f) - Z(s_j) sin(psi_f) ) + x0_f          (orthographic, ASM)
  X(s) = a sin(phi),  Z(s) = b (1 - cos(phi)),  s = integral_0^phi sqrt(a^2 cos^2 + b^2 sin^2)   (half-ellipse arch)
  s_j  = cumulative sum of the true widths w_k from the midline boundary                (the unknown map)

Unknowns: widths w (K), arch size a, depth ratio r = b/a, and per frame (scale_f, psi_f yaw, x0_f).
Residuals: observed boundary x / sd, plus priors: widths ~ N(mu_w, 0.5 mm), a ~ N(24, 3), r ~ N(0.7, 0.1),
scale_f ~ N(measured, 2%), psi_f ~ N(MediaPipe yaw, 6 deg).   Posterior covariance = (J^T J)^-1.

Why multi-view matters: a frontal frame cannot separate arch curvature from canine width (they trade off). An oblique
frame sees the canine/premolar contacts along their depth and breaks that trade-off. The covariance says exactly how
much, so the AR guide can ask for the view that shrinks the most uncertain widths (next_best_view).

Outputs (the "map" the clinician works on): fused true widths +- sd, arch, per-frame yaw/scale, per-boundary
information (how well it has been seen), and a ranked capture instruction.

STATUS: EXPERIMENTAL (EXP). Orthographic camera, half-ellipse arch, assumed priors (ASM). Validated on simulated
multi-view captures only; not yet run on live MediaPipe video. Decision support, not diagnosis.
"""
from __future__ import annotations
import math
import numpy as np
from scipy.optimize import least_squares

try:
    from .dsd_extras import TRUE_W
except ImportError:
    from dsd_extras import TRUE_W

LABELS_6 = ["13", "12", "11", "21", "22", "23"]
LABELS_10 = ["15", "14", "13", "12", "11", "21", "22", "23", "24", "25"]


class _ArchTab:
    def __init__(self, a, b, n=1500):
        self.a, self.b = a, b; self.phi = np.linspace(0, 1.52, n)
        ds = np.sqrt((a * np.cos(self.phi)) ** 2 + (b * np.sin(self.phi)) ** 2)
        self.s = np.r_[0, np.cumsum(0.5 * (ds[1:] + ds[:-1]) * np.diff(self.phi))]

    def xz(self, s):
        ph = np.interp(np.abs(s), self.s, self.phi)
        return np.sign(s) * self.a * np.sin(ph), self.b * (1 - np.cos(ph))


def boundary_arclengths(w: np.ndarray, mid: int) -> np.ndarray:
    s = np.zeros(len(w) + 1)
    for j in range(mid, len(w)):
        s[j + 1] = s[j] + w[j]
    for j in range(mid - 1, -1, -1):
        s[j] = s[j + 1] - w[j]
    return s


def project(w, a, r, mid, scale, yaw, x0):
    X, Z = _ArchTab(a, a * r).xz(boundary_arclengths(np.asarray(w, float), mid))
    return scale * (X * math.cos(yaw) - Z * math.sin(yaw)) + x0


class ArchMap:
    def __init__(self, labels=LABELS_6, prior_sd_w=0.5, a_prior=(24.0, 3.0), r_prior=(0.7, 0.1)):
        self.labels = list(labels); self.K = len(labels); self.mid = labels.index("21")
        self.mu_w = np.array([TRUE_W[l] for l in labels]); self.sd_w = prior_sd_w
        self.a_prior, self.r_prior = a_prior, r_prior; self.frames = []; self.sol = None

    # ---- data in
    def add_frame(self, x_px: dict, scale_px_per_mm: float, scale_rel_sd: float = 0.02, yaw_prior_deg=None,
                  yaw_sd_deg: float = 6.0, name: str = "") -> int:
        """x_px: {boundary_index: (x_px, sd_px)}; boundary j lies between tooth j-1 and j (0..K)."""
        self.frames.append({"x": dict(x_px), "scale": scale_px_per_mm, "scale_rel_sd": scale_rel_sd,
                            "yaw_prior": None if yaw_prior_deg is None else math.radians(yaw_prior_deg),
                            "yaw_sd": math.radians(yaw_sd_deg), "name": name})
        self.sol = None; return len(self.frames) - 1

    # ---- model
    def _unpack(self, th):
        K = self.K; w, a, r = th[:K], th[K], th[K + 1]; fr = th[K + 2:].reshape(-1, 3); return w, a, r, fr

    def _resid(self, th, frames=None):
        frames = self.frames if frames is None else frames
        w, a, r, fr = self._unpack(th); out = []
        out += list((w - self.mu_w) / self.sd_w); out.append((a - self.a_prior[0]) / self.a_prior[1])
        out.append((r - self.r_prior[0]) / self.r_prior[1])
        for f, (sc, yaw, x0) in zip(frames, fr):
            X, Z = _ArchTab(a, a * r).xz(boundary_arclengths(w, self.mid))
            xp = sc * (X * math.cos(yaw) - Z * math.sin(yaw)) + x0
            for j, (xo, sd) in f["x"].items():
                out.append((xp[j] - xo) / sd)
            out.append((sc - f["scale"]) / (f["scale"] * f["scale_rel_sd"]))
            if f["yaw_prior"] is not None:
                out.append((yaw - f["yaw_prior"]) / f["yaw_sd"])
            else:
                out.append(yaw / math.radians(45.0))                  # weak: frames are mostly near-frontal
        return np.array(out)

    def _init(self):
        th = list(self.mu_w) + [self.a_prior[0], self.r_prior[0]]
        for f in self.frames:
            xm = f["x"].get(self.mid, (np.mean([v[0] for v in f["x"].values()]), 1))[0]
            th += [f["scale"], f["yaw_prior"] or 0.0, xm]
        return np.array(th, float)

    def solve(self) -> dict:
        th0 = self._init(); F = len(self.frames); K = self.K
        lo = [2.0] * K + [14.0, 0.35] + [1.0, -1.2, -1e6] * F; hi = [15.0] * K + [40.0, 1.2] + [1e4, 1.2, 1e6] * F
        r = least_squares(self._resid, th0, bounds=(lo, hi), x_scale="jac")
        J = r.jac; cov = np.linalg.pinv(J.T @ J); self.sol = {"theta": r.x, "cov": cov, "cost": r.cost}
        w, a, rr, fr = self._unpack(r.x); sd = np.sqrt(np.diag(cov))
        return {"widths_mm": w, "widths_sd": sd[:K], "arch_a": a, "arch_r": rr,
                "frames": [{"scale": s, "yaw_deg": math.degrees(y), "x0": x0} for s, y, x0 in fr],
                "labels": self.labels, "rms_resid": float(np.sqrt(2 * r.cost / max(len(r.fun), 1)))}

    # ---- guidance
    def next_best_view(self, candidate_yaw_deg=range(-45, 46, 5), sd_px: float = 1.0, scale=None, visible=None) -> dict:
        """Add a hypothetical frame at each candidate yaw; pick the one that minimises the summed posterior variance
        of the widths (information gain). The hypothetical frame sees the boundaries whose arch surface faces the
        camera (cos of the angle between the radial direction and the view axis > 0.35) unless `visible` is given."""
        assert self.sol is not None, "solve() first"
        th = self.sol["theta"]; K = self.K; w, a, r, fr = self._unpack(th); sc = scale or self.frames[0]["scale"]
        base = self._resid(th); J0 = self._numjac(th, self.frames)
        best = []
        for yd in candidate_yaw_deg:
            psi = math.radians(yd); s_b = boundary_arclengths(w, self.mid); tab = _ArchTab(a, a * r)
            ph = np.interp(np.abs(s_b), tab.s, tab.phi); vis = []
            for j in range(K + 1):                                   # surface normal of the labial arch at phi
                nx, nz = math.sin(ph[j]) * np.sign(s_b[j]) * 1.0, math.cos(ph[j])
                cosv = nz * math.cos(psi) + (nx * math.sin(psi))     # view axis after yaw
                vis.append(cosv > 0.35)
            idx = [j for j in range(K + 1) if (visible is None or j in visible) and vis[j]]
            fake = {"x": {j: (0.0, sd_px) for j in idx}, "scale": sc, "scale_rel_sd": 0.02, "yaw_prior": psi, "yaw_sd": math.radians(6)}
            th2 = np.r_[th, [sc, psi, 0.0]]; fr2 = self.frames + [fake]
            J = self._numjac(th2, fr2); cov = np.linalg.pinv(J.T @ J)
            best.append((float(np.trace(cov[:K, :K])), yd, len(idx)))
        best.sort()
        cur = float(np.trace(self.sol["cov"][:K, :K]))
        return {"best_yaw_deg": best[0][1], "variance_after": best[0][0], "variance_now": cur,
                "gain_pct": 100 * (1 - best[0][0] / cur), "boundaries_seen": best[0][2], "ranked": best[:5]}

    def _numjac(self, th, frames, eps=1e-5):
        f0 = self._resid(th, frames); J = np.zeros((len(f0), len(th)))
        for i in range(len(th)):
            t = th.copy(); h = eps * max(1.0, abs(th[i])); t[i] += h; J[:, i] = (self._resid(t, frames) - f0) / h
        return J

    def instruction(self, **kw) -> str:
        r = self.next_best_view(**kw)
        if r["gain_pct"] < 5:
            return "map is well constrained: no further view needed"
        d = r["best_yaw_deg"]; side = "left" if d > 0 else "right"
        return (f"capture a view rotated {abs(d)} deg to the patient's {side} (camera yaw {d:+d} deg): "
                f"expected width uncertainty falls {r['gain_pct']:.0f}%")


# ------------------------------------------------------------------------------------------------ self-test

def _simulate(rng, truth_w, a, r, yaw_deg, scale, x0, sd_px=1.0, labels=LABELS_6, visible=None):
    mid = labels.index("21"); x = project(truth_w, a, r, mid, scale, math.radians(yaw_deg), x0)
    idx = range(len(x)) if visible is None else visible
    return {j: (float(x[j] + rng.normal(0, sd_px)), sd_px) for j in idx}


def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(21)
    errs = {"single": [], "multi": []}; sds = {"single": [], "multi": []}; yaw_err = []
    for trial in range(12):
        truth = np.array([TRUE_W[l] for l in LABELS_6]) + rng.normal(0, 0.45, 6)
        a, r = rng.uniform(21, 27), rng.uniform(0.6, 0.8)
        views = [(0.0, 15.0, 700.0), (-28.0, 14.0, 640.0), (30.0, 16.0, 760.0)]
        m1 = ArchMap(); m1.add_frame(_simulate(rng, truth, a, r, *views[0][:1], views[0][1], views[0][2]), 15.0, yaw_prior_deg=0.0)
        s1 = m1.solve()
        m3 = ArchMap()
        for k, (yw, sc, x0) in enumerate(views):
            # off-axis frames only see the contacts that face the camera: drop the far canine/premolar side
            vis = None if yw == 0 else ([0, 1, 2, 3, 4] if yw < 0 else [2, 3, 4, 5, 6])
            m3.add_frame(_simulate(rng, truth, a, r, yw, sc, x0, visible=vis), sc, yaw_prior_deg=yw + rng.normal(0, 3))
        s3 = m3.solve()
        errs["single"] += list(np.abs(s1["widths_mm"] - truth)); errs["multi"] += list(np.abs(s3["widths_mm"] - truth))
        sds["single"].append(s1["widths_sd"].mean()); sds["multi"].append(s3["widths_sd"].mean())
        yaw_err += [abs(f["yaw_deg"] - v[0]) for f, v in zip(s3["frames"], views)]
    me = {k: float(np.mean(v)) for k, v in errs.items()}
    assert me["multi"] < me["single"], me                                           # more views, smaller error
    assert np.mean(sds["multi"]) < np.mean(sds["single"])                           # and smaller stated uncertainty
    assert np.mean(yaw_err) < 4.0, np.mean(yaw_err)                                 # pose is recovered from the teeth
    # honesty: stated sd must not be wildly optimistic (error within ~3 sd on average)
    assert me["multi"] < 3 * np.mean(sds["multi"]), (me["multi"], np.mean(sds["multi"]))
    # guidance: with only a frontal frame the best next view is oblique and gains a lot; with 3 views the gain is small
    truth = np.array([TRUE_W[l] for l in LABELS_6]); mf = ArchMap()
    mf.add_frame(_simulate(rng, truth, 24, 0.7, 0.0, 15.0, 700.0), 15.0, yaw_prior_deg=0.0); mf.solve()
    nb = mf.next_best_view(); assert abs(nb["best_yaw_deg"]) >= 15 and nb["gain_pct"] > 10, nb
    mf.add_frame(_simulate(rng, truth, 24, 0.7, -30.0, 14.0, 640.0, visible=[0, 1, 2, 3, 4]), 14.0, yaw_prior_deg=-30.0)
    mf.add_frame(_simulate(rng, truth, 24, 0.7, 30.0, 16.0, 760.0, visible=[2, 3, 4, 5, 6]), 16.0, yaw_prior_deg=30.0); mf.solve()
    nb2 = mf.next_best_view(); assert nb2["gain_pct"] < nb["gain_pct"], (nb["gain_pct"], nb2["gain_pct"])
    if verbose:
        print(f"map self-test passed: mean width error single frame {me['single']:.2f} mm (sd {np.mean(sds['single']):.2f}) -> "
              f"3 views {me['multi']:.2f} mm (sd {np.mean(sds['multi']):.2f}); yaw error {np.mean(yaw_err):.1f} deg")
        print("guidance after 1 frame:", ArchMap.instruction(mf) if False else f"best yaw {nb['best_yaw_deg']:+d} deg, gain {nb['gain_pct']:.0f}%;"
              f" after 3 frames gain {nb2['gain_pct']:.0f}%")


if __name__ == "__main__":
    selftest()
