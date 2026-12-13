"""Tests for eyes_robust.py on SYNTHETIC mouths only."""
import sys
from pathlib import Path
import numpy as np
import pytest
sys.path.insert(0, str(Path(__file__).parent))
import synth_mouth as S
from dentalkb import eyes as E, eyes_robust as R


def degrade(img, ramp=0.9, glare=90.0):
    H, W = img.shape[:2]; yy, xx = np.mgrid[0:H, 0:W]
    out = img.astype(float) * (0.55 + ramp * xx / W)[..., None]
    g = np.exp(-(((xx - 120) / 10) ** 2 + ((yy - 92) / 6) ** 2))
    return np.clip(out + glare * g[..., None], 0, 255).astype(np.uint8)


def test_normalize_leaves_clean_photo_nearly_unchanged_and_fixes_degraded():
    img, t = S.render(S.Spec(gum_show=7)); poly = S.landmark_polygon(t, sigma=1.0)
    clean, info = R.normalize_photo(img, poly)
    assert info["glare_px"] < 200
    assert np.abs(clean.astype(int) - img.astype(int)).mean() < 6
    bad = degrade(img); fixed, info2 = R.normalize_photo(bad, poly)
    assert info2["glare_px"] > 300
    assert np.abs(fixed.astype(int) - img.astype(int)).mean() < np.abs(bad.astype(int) - img.astype(int)).mean()


def test_robust_analysis_beats_plain_on_degraded_photo():
    img, t = S.render(S.Spec(gum_show=7)); poly = S.landmark_polygon(t, sigma=2.0, bias=2.0, seed=3)
    bad = degrade(img); cfg = E.EyesConfig(landmark_sigma_px=2.0)
    plain = E.analyze_mouth(bad, poly, 180, cfg); rob = R.analyze_robust(bad, poly, 180, cfg)
    n = lambda r: (~np.isnan(r["fgm_y"])).sum()
    assert n(rob) > n(plain)
    ob = ~np.isnan(rob["fgm_y"]); assert np.nanmax(np.abs(rob["fgm_y"][ob] - t.fgm_y[ob])) < 4.0
    assert len(rob["upper"]["bounds"]) == len(t.up_bounds)
    assert rob["sigma_floor_px"] >= 0.5


def test_split_half_sigma_grows_with_noise():
    vals = []
    for noise in (1.0, 25.0):
        img, t = S.render(S.Spec(gum_show=7, noise=noise)); poly = S.landmark_polygon(t, sigma=2.0, seed=1, bias=2)
        r = E.analyze_mouth(img, poly, 180, E.EyesConfig(landmark_sigma_px=2.0))
        vals.append(R.split_half_sigma(img, r))
    assert vals[0] is not None and vals[1] is not None and vals[1] > vals[0]


def test_fuse_results_agreement_and_disagreement():
    img, t = S.render(S.Spec(gum_show=7)); frames = []
    for k in range(5):
        poly = S.landmark_polygon(t, sigma=2.5, seed=10 + k)
        frames.append(E.analyze_mouth(img, poly, 180, E.EyesConfig(landmark_sigma_px=2.5)))
    f = R.fuse_results(frames)
    ob = ~np.isnan(f["fgm_y"])
    if ob.any(): assert np.nanmax(np.abs(f["fgm_y"][ob] - t.fgm_y[ob])) < 3.5
    # inject a contradicting frame set: two frames claim a different y
    fake = []
    for k, off in enumerate((0, 0, 0, 8, 8)):
        r = dict(ok=True, fgm_y=np.where(np.arange(360) < 200, 70.0 + off, np.nan)); fake.append(r)
    g = R.fuse_results(fake, min_frac=0.6, max_spread_px=2.0)
    assert g["disagree"][:200].all() and np.isnan(g["fgm_y"][:200]).all()    # not averaged to a fake 73
    with pytest.raises(ValueError): R.fuse_results(frames[:2])


def test_capture_advisor_gives_actionable_reasons():
    img, t = S.render(S.Spec(gum_show=8, lip_gum_contrast=0.0)); poly = S.landmark_polygon(t, sigma=1.5)
    r = E.analyze_mouth(img, poly, None, E.EyesConfig())
    codes = {x["code"] for x in R.capture_advisor(r)}
    assert {"gum_lip_not_separable", "sigma_guessed", "midline_guessed"} <= codes
    img2, t2 = S.render(S.Spec(gum_show=-6)); r2 = E.analyze_mouth(img2, S.landmark_polygon(t2, sigma=1.5), 180, E.EyesConfig(landmark_sigma_px=1.5))
    assert "gum_hidden" in {x["code"] for x in R.capture_advisor(r2)}
    assert R.capture_advisor(dict(ok=False, why="x"))[0]["code"] == "analysis_failed"


def test_cv_calibrate_never_returns_something_worse_than_base():
    cases = []
    for k, gs in enumerate((8, 6, 7, 5)):
        img, t = S.render(S.Spec(gum_show=gs, seed=k)); poly = S.landmark_polygon(t, sigma=2.0, seed=k)
        cases.append(dict(img=img, poly=poly, midline=180, sigma=2.0,
                          truth=dict(fgm_y=np.where(t.fgm_visible, t.fgm_y, np.nan), up_bounds=t.up_bounds)))
    base = E.EyesConfig(tau=9.0, beta=0.5, min_dprime=0.5, valley_lambda=0.5, landmark_sigma_px=2.0)
    out = R.cv_calibrate(cases, base, k=2, rounds=1, grid=3)
    assert out["accepted"] == (out["heldout_tuned"] < out["heldout_base"])
    if not out["accepted"]: assert out["cfg"] == base
    with pytest.raises(ValueError): R.cv_calibrate(cases[:3], base)
