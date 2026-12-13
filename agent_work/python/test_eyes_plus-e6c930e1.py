"""Tests for eyes_plus.py on SYNTHETIC mouths only."""
import sys
from pathlib import Path
import numpy as np
import pytest
sys.path.insert(0, str(Path(__file__).parent))
import synth_mouth as S
from dentalkb import eyes as E, eyes_plus as P


def mk(spec, sigma, bias, seed=2):
    img, t = S.render(spec)
    return img, t, S.landmark_polygon(t, sigma=sigma, bias=bias, seed=seed)


@pytest.mark.parametrize("bias,sigma", [(3.0, 3.0), (-3.0, 2.0), (0.0, 1.5)])
def test_refinement_removes_bias_and_never_hurts_accuracy(bias, sigma):
    img, t, poly = mk(S.Spec(gum_show=6), sigma, bias)
    cfg = E.EyesConfig(landmark_sigma_px=max(sigma, 1.0))
    r0 = E.analyze_mouth(img, poly, 180, cfg); r1 = P.analyze_refined(img, poly, 180, cfg)
    assert "polygon_refined" in r1["flags"]
    assert r1["refinement"]["shift_top"] == pytest.approx(-bias, abs=1.6)       # recovers the bias it was given
    for r in (r0, r1):
        ob = ~np.isnan(r["fgm_y"])
        if ob.any(): assert np.nanmax(np.abs(r["fgm_y"][ob] - t.fgm_y[ob])) < 5.0
    if abs(bias) >= 3 and bias > 0:                                             # biased into the gum: refinement must claim more
        assert (~np.isnan(r1["fgm_y"])).sum() > (~np.isnan(r0["fgm_y"])).sum()


def test_refinement_falls_back_when_lip_colour_unknown():
    img, t, poly = mk(S.Spec(), 1.5, 0)
    r = P.analyze_refined(img, poly, 180, E.EyesConfig(landmark_sigma_px=1.5, ring_w=0))
    assert r["ok"]


def test_fuse_polygons_reduces_jitter_not_bias():
    img, t, _ = mk(S.Spec(), 0, 0)
    polys = [S.landmark_polygon(t, sigma=2.0, bias=1.0, seed=k) for k in range(25)]
    mean, s = P.fuse_polygons(polys)
    truth = S.landmark_polygon(t, sigma=0, bias=0)
    assert s == pytest.approx(2.0 * np.sqrt(0.8) / 5, rel=0.4)   # 2 of 10 vertices per side are pinned (corners)
    assert np.abs(mean - truth)[:, 1].mean() == pytest.approx(1.0, abs=0.35)    # the shared bias remains
    with pytest.raises(ValueError): P.fuse_polygons(polys[:2])


def test_depth_separates_teeth_that_touch_with_no_seam():
    spec = S.Spec(gap=-3, seam_visible=False)
    img, t, poly = mk(spec, 1.5, 0)
    cfg = E.EyesConfig(landmark_sigma_px=1.5)
    lab = t.labels

    def lower_in_upper(r):
        tu = r["states"] == E.TOOTH_U
        return (tu & (lab == S.TOOTH_L)).sum() / (lab == S.TOOTH_L).sum()
    without = lower_in_upper(E.analyze_mouth(img, poly, 180, cfg))
    with_d = lower_in_upper(E.analyze_mouth(img, poly, 180, cfg, depth=S.depth_map(t)))
    assert without > 0.5                                   # colour alone cannot do it: this is the documented limit
    assert with_d < 0.10                                   # a depth step can
    assert "occlusal_seam_used" in E.analyze_mouth(img, poly, 180, cfg, depth=S.depth_map(t))["flags"]


def test_calibrate_asm_improves_a_bad_config_and_keeps_it_safe():
    cases = []
    for k, gs in enumerate((8, 6, 7)):
        img, t, poly = mk(S.Spec(gum_show=gs, seed=k), 2.0, 0.0, seed=k)
        cases.append(dict(img=img, poly=poly, midline=180, sigma=2.0, truth=dict(fgm_y=np.where(t.fgm_visible, t.fgm_y, np.nan), up_bounds=t.up_bounds)))
    bad = E.EyesConfig(tau=9.0, beta=0.5, min_dprime=0.5, valley_lambda=0.5, landmark_sigma_px=2.0)
    s_bad = sum(P.case_loss(E.analyze_mouth(c["img"], c["poly"], 180, bad), c["truth"]) for c in cases)
    best, hist = P.calibrate_asm(cases, bad, rounds=1, grid=4)
    s_best = sum(P.case_loss(E.analyze_mouth(c["img"], c["poly"], 180, best), c["truth"]) for c in cases)
    assert s_best <= s_bad and hist[-1][1] <= hist[0][1]


def test_case_loss_punishes_confident_wrong_more_than_silence():
    t = dict(fgm_y=np.full(360, 70.0), up_bounds=None)
    base = dict(ok=True)
    silent = dict(base, fgm_y=np.full(360, np.nan))
    wrong = dict(base, fgm_y=np.full(360, 80.0))
    right = dict(base, fgm_y=np.full(360, 70.5))
    assert P.case_loss(right, t) < P.case_loss(silent, t) < P.case_loss(wrong, t)
