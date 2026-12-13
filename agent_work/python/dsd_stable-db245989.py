"""DSD_STABLE: make the traces hold still, frame after frame, whatever the lip, gum, light or angle does.

Four mechanisms (numpy + scipy only):

 1. ILLUMINATION / SPECULAR NORMALISATION  (so cues mean the same thing in every frame)
      - specular highlights (v > 0.96 and s < 0.12) are masked and inpainted;
      - shading is flattened:  L' = L / G_sigma(L) * mean(G_sigma(L)),  sigma ~ a tooth width;
      - Reinhard colour transfer on the TOOTH pixels to the map's reference tooth colour (mean, sd of Lab).
 2. CROWN CHART  (the same coordinates on every tooth in every frame)
      A tooth is its four borders: mesial/distal walls x_L(y), x_R(y), cervical y_C(x), incisal y_I(x). Map a pixel to
         mu = (x - x_L(y)) / (x_R(y) - x_L(y))      0 = left wall, 1 = right wall   (mesial/distal by side)
         nu = (y - y_C(x)) / (y_I(x) - y_C(x))      0 = cervical margin, 1 = incisal edge
      The inverse is solved by fixed-point iteration. Every frame therefore yields an n x n crown patch in chart
      coordinates, independent of scale, tilt, yaw and where the borders happened to be drawn.
 3. CROWN HEAT MAP (per tooth, per chart cell, accumulated over frames)
      weighted Welford:  n += w;  m += (w/n)(x - m);  M2 += w (x - m_old)(x - m_new)
      w = sharpness * cos(view angle) * border confidence * (1 - specular);  outputs: coverage 1 - exp(-n/2),
      detail sqrt(M2/n), colour-anomaly score (robust z of the cell vs the tooth median, NOT a diagnosis), and the
      needs-capture mask (coverage < 0.6): this is what the AR guide should ask the user to re-capture.
 4. BORDER TRACKER (temporal filter, anti-glitch)
      Each border = 5 control values along its axis, each a scalar Kalman filter (random walk):
         x_k = x_{k-1} + w, Q;   z_k = x_k + v,  R = R0 / clip(stat/stat0, 0.2, 5)^2   (evidence-weighted)
      Gate: innovation d^2 = nu^T S^-1 nu > chi2_{0.999}(5)  =>  measurement rejected (lip occlusion, flash, mis-trace);
      three rejects in a row => re-initialise (the scene really changed). State machine per border:
         TRACKING (updated this frame) -> COASTING (no/weak/rejected evidence: last state held, P grows) ->
         LOST (coasted longer than T_max: output withheld, never a stale guess drawn as fact).
      Frame registration: robust 2-D similarity (Huber IRLS Procrustes) between this frame's tooth centres and the
      tracker's, so camera motion is removed before filtering instead of being filtered as signal.

STATUS: EXPERIMENTAL (EXP). Own construction; validated on simulated video (jitter, outliers, glare, dropouts) and on
single real frames for the chart. ASM = assumed constants to tune on live AR captures.
"""
from __future__ import annotations
import math
import numpy as np
from scipy import ndimage as ndi
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.stats import chi2

# ------------------------------------------------------------------------------------------------ 1. normalisation

def specular_mask(rgb: np.ndarray, grow: int = 2) -> np.ndarray:
    mx, mn = rgb.max(-1), rgb.min(-1); s = (mx - mn) / np.maximum(mx, 1)
    m = (mx / 255.0 > 0.96) & (s < 0.12)
    return ndi.binary_dilation(m, np.ones((2 * grow + 1, 2 * grow + 1)))


def flatten_illumination(L: np.ndarray, sigma: float) -> np.ndarray:
    G = gaussian_filter(L, sigma); return L / np.maximum(G, 1.0) * G.mean()


def reinhard_match(lab: np.ndarray, tooth: np.ndarray, ref_mean: np.ndarray, ref_sd: np.ndarray) -> np.ndarray:
    """Shift/scale Lab so the tooth pixels have the reference mean and sd (per channel)."""
    px = lab[tooth]; m, s = px.mean(0), px.std(0) + 1e-6
    return (lab - m) / s * ref_sd + ref_mean


# ------------------------------------------------------------------------------------------------ 2. crown chart

class ToothBorders:
    """The four borders of one tooth in image coordinates. y_init: a row inside the crown (fixed-point start)."""
    def __init__(self, wall_l, wall_r, cervical, incisal, y_init: float | None = None):
        self.xl, self.xr, self.yc, self.yi, self.y_init = wall_l, wall_r, cervical, incisal, y_init

    def to_xy(self, mu, nu, iters: int = 8):
        mu, nu = np.asarray(mu, float), np.asarray(nu, float)
        y = np.full(mu.shape, 0.0 if self.y_init is None else float(self.y_init))
        x = self.xl(y) + mu * (self.xr(y) - self.xl(y))
        for _ in range(iters):
            y = self.yc(x) + nu * (self.yi(x) - self.yc(x)); x = self.xl(y) + mu * (self.xr(y) - self.xl(y))
        return x, y

    def to_chart(self, x, y):
        x, y = np.asarray(x, float), np.asarray(y, float)
        return (x - self.xl(y)) / (self.xr(y) - self.xl(y)), (y - self.yc(x)) / (self.yi(x) - self.yc(x))


def sample_chart(img: np.ndarray, b: ToothBorders, n: int = 24, margin: float = 0.03) -> tuple:
    """img (H,W,C) -> crown patch (n,n,C) in chart coordinates (rows: cervical -> incisal, cols: left -> right wall)."""
    mu = np.linspace(margin, 1 - margin, n); nu = np.linspace(margin, 1 - margin, n)
    MU, NU = np.meshgrid(mu, nu); X, Y = b.to_xy(MU, NU)
    H, W = img.shape[:2]; valid = (X >= 0) & (X <= W - 1) & (Y >= 0) & (Y <= H - 1)
    patch = np.stack([map_coordinates(img[..., c], [np.clip(Y, 0, H - 1), np.clip(X, 0, W - 1)], order=1) for c in range(img.shape[2])], -1)
    return patch, valid


# ------------------------------------------------------------------------------------------------ 3. heat map

class CrownHeatMap:
    def __init__(self, n: int = 24, channels: int = 3):
        self.n = n; self.W = np.zeros((n, n)); self.mean = np.zeros((n, n, channels)); self.M2 = np.zeros((n, n, channels))
        self.frames = 0

    def update(self, patch: np.ndarray, valid: np.ndarray, spec: np.ndarray | None, quality: float):
        """quality in [0,1]: sharpness * cos(view) * border confidence. spec: boolean (n,n) highlight cells."""
        w = quality * valid * (1.0 if spec is None else (~spec)); self.frames += 1
        w = w.astype(float); self.W += w; k = np.where(self.W > 0, w / np.maximum(self.W, 1e-9), 0.0)[..., None]
        d = patch - self.mean; self.mean += k * d; self.M2 += (w[..., None]) * d * (patch - self.mean)

    def coverage(self) -> np.ndarray:
        return 1 - np.exp(-self.W / 2.0)

    def detail(self) -> np.ndarray:
        return np.sqrt(self.M2.sum(-1) / np.maximum(self.W, 1e-9)) * (self.W >= 2)

    def anomaly(self, min_cov: float = 0.5) -> np.ndarray:
        """Robust z of each cell's colour distance from the tooth's median colour. A colour anomaly, NOT a diagnosis."""
        ok = self.coverage() >= min_cov
        if ok.sum() < 20:
            return np.zeros((self.n, self.n))
        med = np.median(self.mean[ok], 0); d = np.linalg.norm(self.mean - med, axis=-1)
        mad = 1.4826 * np.median(np.abs(d[ok] - np.median(d[ok]))) + 1e-6
        return np.where(ok, (d - np.median(d[ok])) / mad, 0.0)

    def needs_capture(self, thr: float = 0.6) -> np.ndarray:
        return self.coverage() < thr


def frame_quality(L_patch: np.ndarray, view_cos: float, border_conf: float) -> float:
    lap = ndi.laplace(L_patch); sharp = float(np.clip(np.var(lap) / 40.0, 0.05, 1.0))
    return sharp * float(np.clip(view_cos, 0.0, 1.0)) * float(np.clip(border_conf, 0.0, 1.0))


# ------------------------------------------------------------------------------------------------ 4. temporal tracker

def robust_similarity(src: np.ndarray, dst: np.ndarray, iters: int = 10, k: float = 1.5):
    """Huber-IRLS similarity (s, R, t) with dst ~ s * R @ src + t. src,dst: (n,2)."""
    w = np.ones(len(src))
    for _ in range(iters):
        ws = w / w.sum(); ms, md = ws @ src, ws @ dst; A, B = src - ms, dst - md
        U, S, Vt = np.linalg.svd((A * w[:, None]).T @ B); d = np.sign(np.linalg.det(U @ Vt)); R = (U @ np.diag([1, d]) @ Vt).T
        s = (S[0] + d * S[1]) / (w @ (A ** 2).sum(1)); t = md - s * R @ ms
        res = np.linalg.norm(dst - (s * (R @ src.T).T + t), axis=1); c = k * 1.4826 * np.median(res) + 1e-9
        w = np.where(res <= c, 1.0, c / np.maximum(res, 1e-12))
    return s, R, t


class BorderTracker:
    """Kalman tracker for ONE border (n control values), evidence-weighted, gated, with TRACKING/COASTING/LOST."""
    def __init__(self, n: int = 5, q: float = 0.15, r0: float = 4.0, stat0: float = 3.0, gate_p: float = 0.999,
                 reject_reinit: int = 3, coast_max: int = 15, stat_min: float = 1.0):
        self.n, self.q, self.r0, self.stat0 = n, q, r0, stat0; self.gate = chi2.ppf(gate_p, n)
        self.reject_reinit, self.coast_max, self.stat_min = reject_reinit, coast_max, stat_min
        self.x = None; self.P = None; self.state = "LOST"; self.coast = 0; self.rejects = 0

    def step(self, z: np.ndarray | None, stat: float = 0.0) -> dict:
        if self.x is None:
            if z is not None and stat >= self.stat_min:
                self.x = np.array(z, float); self.P = np.full(self.n, self.r0); self.state = "TRACKING"; self.coast = 0
            return self.output()
        self.P = self.P + self.q                                                            # predict (random walk)
        if z is None or stat < self.stat_min:                                               # nothing trustworthy this frame
            self.coast += 1; self.state = "COASTING"
        else:
            R = self.r0 / np.clip(stat / self.stat0, 0.2, 5.0) ** 2
            nu = np.asarray(z, float) - self.x; S = self.P + R; d2 = float(np.sum(nu ** 2 / S))
            if d2 > self.gate:                                                              # gated: lip occlusion, flash, mis-trace
                self.rejects += 1; self.coast += 1; self.state = "COASTING"
                if self.rejects >= self.reject_reinit:                                      # the scene really changed
                    self.x = np.array(z, float); self.P = np.full(self.n, R); self.rejects = 0; self.coast = 0; self.state = "TRACKING"
            else:
                K = self.P / S; self.x = self.x + K * nu; self.P = (1 - K) * self.P; self.rejects = 0; self.coast = 0; self.state = "TRACKING"
        if self.coast > self.coast_max:
            self.state = "LOST"
        return self.output()

    def output(self) -> dict:
        if self.x is None or self.state == "LOST":
            return {"state": "LOST", "x": None, "sd": None, "stale": True}
        return {"state": self.state, "x": self.x.copy(), "sd": np.sqrt(self.P), "stale": self.state == "COASTING"}


# ------------------------------------------------------------------------------------------------ self-test

def _poly_borders(cx=0.0, w=80.0, h=100.0, tilt=0.05, ycerv=0.0, curv=0.0004):
    xl = lambda y, c=cx - w / 2: c + tilt * (np.asarray(y, float) - h / 2)
    xr = lambda y, c=cx + w / 2: c + tilt * (np.asarray(y, float) - h / 2)
    yc = lambda x, c=ycerv: c - curv * (np.asarray(x, float) - cx) ** 2
    yi = lambda x, c=ycerv + h: c + h * 0 + 0.0003 * (np.asarray(x, float) - cx) ** 2 + (c - ycerv) * 0
    return ToothBorders(xl, xr, yc, yi)


def selftest(verbose: bool = True) -> None:
    rng = np.random.default_rng(13)
    # --- chart: round trip, and a synthetic crown texture seen under different scale/tilt/shift lands in the SAME cells
    b = _poly_borders(cx=200, w=80, h=100, ycerv=50); b.y_init = 100.0
    mu, nu = rng.uniform(0.05, 0.95, 200), rng.uniform(0.05, 0.95, 200); x, y = b.to_xy(mu, nu); mu2, nu2 = b.to_chart(x, y)
    assert np.allclose(mu, mu2, atol=1e-6) and np.allclose(nu, nu2, atol=1e-6)
    def crown_texture(mu_, nu_):                                  # truth in chart coords: gradient + dark defect + highlight
        L = 70 + 10 * nu_ - 6 * mu_; L = L - 30 * np.exp(-(((mu_ - 0.7) / 0.1) ** 2 + ((nu_ - 0.35) / 0.1) ** 2))
        return np.stack([L, 4 + 0 * L, 18 + 0 * L], -1)
    def render(b_, H=260, W=420, glare=None, noise=1.5):
        yy, xx = np.mgrid[0:H, 0:W]; mu_, nu_ = b_.to_chart(xx, yy); img = crown_texture(mu_, nu_)
        inside = (mu_ >= 0) & (mu_ <= 1) & (nu_ >= 0) & (nu_ <= 1); img = np.where(inside[..., None], img, 25.0)
        if glare: img[(xx - glare[0]) ** 2 + (yy - glare[1]) ** 2 < glare[2] ** 2] = 100.0
        return img + rng.normal(0, noise, img.shape), inside
    hm = CrownHeatMap(24); n_cov = []
    for k, (cx, w_, h_, tilt) in enumerate([(200, 80, 100, 0.05), (210, 96, 118, -0.08), (190, 70, 88, 0.02), (205, 88, 108, 0.10)]):
        bk = _poly_borders(cx=cx, w=w_, h=h_, tilt=tilt, ycerv=50); bk.y_init = 100.0
        img, _ = render(bk, glare=(cx - 10, 90, 14) if k == 1 else None)
        patch, valid = sample_chart(img, bk); spec = patch[..., 0] > 95
        hm.update(patch, valid, spec, quality=0.9); n_cov.append(float(hm.coverage().mean()))
    truth = crown_texture(*np.meshgrid(np.linspace(0.03, 0.97, 24), np.linspace(0.03, 0.97, 24)))
    good = hm.coverage() > 0.5
    err = np.abs(hm.mean[..., 0] - truth[..., 0])[good]; assert np.mean(err) < 2.5, np.mean(err)       # chart colours agree across frames
    assert not np.any((hm.mean[..., 0] > 95) & good)                                                      # highlight never entered the map
    z = hm.anomaly(); iy, ix = np.unravel_index(np.argmax(np.abs(z)), z.shape)
    assert abs(ix / 23 - 0.7) < 0.12 and abs(iy / 23 - 0.35) < 0.12, (ix / 23, iy / 23)                  # the dark defect is found
    assert n_cov[-1] > n_cov[0]
    # --- tracker: jitter, outliers (lip occlusion), dropouts, then a real scene change
    truth_b = np.array([120.0, 118.0, 117.0, 118.0, 121.0]); T = 160; raw, filt, states = [], [], []
    tr = BorderTracker(); raw_err, f_err, jit_raw, jit_f = [], [], [], []
    last_raw = last_f = None
    for t in range(T):
        tb = truth_b + (25.0 if t >= 120 else 0.0)                                       # frame 120: the tooth really moves
        z, stat = tb + rng.normal(0, 2.0, 5), 3.5
        if t in (30, 31, 55, 77):  z = tb + 22; stat = 3.0                                # outliers: lip over the margin
        if 90 <= t < 96:           z, stat = None, 0.0                                    # glare: no detection
        if t in (100, 101, 102):   z, stat = tb + rng.normal(0, 2.0, 5), 0.4              # weak evidence: do not trust
        o = tr.step(z, stat); states.append(o["state"])
        if z is not None and stat >= 1.0:
            raw_err.append(np.abs(z - tb).mean())
            if last_raw is not None: jit_raw.append(np.abs(z - last_raw).mean())
            last_raw = z
        if o["x"] is not None:
            f_err.append(np.abs(o["x"] - tb).mean() if t not in (121, 122) else np.nan)
            if last_f is not None and t not in (120, 121, 122, 123): jit_f.append(np.abs(o["x"] - last_f).mean())
            last_f = o["x"]
    assert np.nanmean(jit_f) < 0.5 * np.mean(jit_raw), (np.nanmean(jit_f), np.mean(jit_raw))            # steadier than raw
    assert np.nanmax([e for t, e in zip(range(T), f_err) if t < 118]) < 6.0                              # outliers never reached the output
    assert "COASTING" in states[90:96] and states[110] == "TRACKING"                                      # holds through glare, then resumes
    assert abs(tr.x.mean() - (truth_b.mean() + 25)) < 4.0, tr.x.mean()                                    # follows a real change after 3 rejects
    # coasting too long -> LOST, never a stale line drawn as fact
    tr2 = BorderTracker(coast_max=10); tr2.step(truth_b, 3.5)
    for _ in range(14): o = tr2.step(None, 0.0)
    assert o["state"] == "LOST" and o["x"] is None
    # --- registration removes camera motion before filtering
    src = rng.uniform(0, 400, (10, 2)); ang = math.radians(7); R0 = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    dst = 1.12 * (R0 @ src.T).T + np.array([30.0, -12.0]) + rng.normal(0, 0.4, (10, 2)); dst[3] += [60, -40]   # one wrong correspondence
    s, R, t_ = robust_similarity(src, dst); assert abs(s - 1.12) < 0.02 and abs(math.degrees(math.atan2(R[1, 0], R[0, 0])) - 7) < 1.0
    if verbose:
        print(f"stable self-test passed: heat-map colour error {np.mean(err):.2f} L, defect cell found at ({ix / 23:.2f},{iy / 23:.2f}) "
              f"(truth 0.70,0.35); jitter raw {np.mean(jit_raw):.2f} px -> tracked {np.nanmean(jit_f):.2f} px; "
              f"coasting through glare, LOST after long dropout, re-initialises on a real move")


if __name__ == "__main__":
    selftest()
