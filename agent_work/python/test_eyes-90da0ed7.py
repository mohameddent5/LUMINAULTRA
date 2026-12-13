"""Tests for eyes.py on SYNTHETIC mouths only. They verify the machinery, not clinical validity."""
import sys
from pathlib import Path
import numpy as np
import pytest
sys.path.insert(0, str(Path(__file__).parent))
import synth_mouth as S
from dentalkb import eyes as E
from dentalkb.measurement import Status


def run(spec, sigma=1.5, bias=0.0, seed=1, midline=180.0, cfg_sigma=None):
    img, t = S.render(spec)
    poly = S.landmark_polygon(t, sigma=sigma, bias=bias, seed=seed)
    r = E.analyze_mouth(img, poly, midline_x=midline, cfg=E.EyesConfig(landmark_sigma_px=cfg_sigma or max(sigma, 1.0)))
    return r, t


def match(found, true, tol):
    return all(min(abs(f - x) for x in true) <= tol for f in found)


def test_gummy_smile_fgm_and_teeth():
    r, t = run(S.Spec(gum_show=8))
    assert r["ok"] and r["gum_lip_separable"]
    obs = ~np.isnan(r["fgm_y"])
    assert obs.sum() > 60
    assert np.nanmean(np.abs(r["fgm_y"][obs] - t.fgm_y[obs])) < 2.5
    assert len(r["upper"]["bounds"]) == len(t.up_bounds) and match(r["upper"]["bounds"], t.up_bounds, 3)
    assert len(r["lower"]["bounds"]) == len(t.low_bounds) and match(r["lower"]["bounds"], t.low_bounds, 3)
    assert not r["upper"]["scale_ambiguous"]


def test_upper_never_mixed_with_lower():
    for spec in (S.Spec(gum_show=8), S.Spec(gap=-3), S.Spec(gap=0.5, gum_show=3)):
        r, t = run(spec)
        assert E.arch_separation_report(r)["ok"]
        st = r["states"]; tu = (st == E.TOOTH_U); tl = (st == E.TOOTH_L)
        # pixel-level: truth-upper pixels never labelled lower and vice versa (ignore 2 px at the contact)
        lab = t.labels
        assert ((tl) & (lab == S.TOOTH_U)).sum() / max((lab == S.TOOTH_U).sum(), 1) < 0.03
        assert ((tu) & (lab == S.TOOTH_L)).sum() / max((lab == S.TOOTH_L).sum(), 1) < 0.05


def test_low_smile_hidden_fgm_is_not_invented():
    r, t = run(S.Spec(gum_show=-6))
    assert np.isnan(r["fgm_y"]).all()                       # nothing claimed
    assert (r["fgm_class"] == "hidden_under_lip").sum() > 100
    m = E.crown_height(r, 149, 180)
    assert m.status is Status.CENSORED_LOWER and m.value is not None
    assert m.value < (t.inc_y[165] - t.fgm_y[165]) + 2      # a lower bound, never above the truth


def test_gum_lip_same_colour_refuses_fgm():
    r, t = run(S.Spec(gum_show=8, lip_gum_contrast=0.0))
    assert not r["gum_lip_separable"] and "gum_lip_not_separable" in r["flags"]
    assert np.isnan(r["fgm_y"]).all()
    assert E.crown_height(r, 149, 180).status is Status.NOT_OBSERVABLE


@pytest.mark.parametrize("bias", [0.0, 3.0, -3.0])
@pytest.mark.parametrize("seed", [1, 2, 3])
def test_landmark_bias_never_confidently_wrong(bias, seed):
    r, t = run(S.Spec(gum_show=3, seed=seed), sigma=2.0, bias=bias, seed=seed)
    obs = ~np.isnan(r["fgm_y"])
    if obs.any():                                           # claims are allowed to be rare, not wrong
        assert np.nanmax(np.abs(r["fgm_y"][obs] - t.fgm_y[obs])) < 5.0


@pytest.mark.parametrize("seed", [1, 2, 3, 4])
def test_boundaries_robust_to_landmark_jitter(seed):
    r, t = run(S.Spec(gum_show=8, seed=seed), sigma=3.0, seed=seed)
    assert match(r["upper"]["bounds"], t.up_bounds, 4)
    assert len(r["upper"]["bounds"]) == len(t.up_bounds)


def test_no_lower_teeth_visible():
    r, t = run(S.Spec(lower_visible=False))
    assert "lower" not in r or not r["lower"].get("ok")
    assert "no_lower_teeth_visible" in r["flags"]


def test_hands_outline_gummy_and_low():
    r, t = run(S.Spec(gum_show=8))
    f = E.fit_outline(r, 180.0, 149.0, "U1")
    assert f["ok"] and f["iou"] >= 0.75
    assert f["crown_height"].status is Status.MEASURED
    assert abs(f["crown_height"].value - (t.inc_y[165] - t.fgm_y[165])) < 3
    r2, _ = run(S.Spec(gum_show=-6))
    f2 = E.fit_outline(r2, 180.0, 149.0, "U1")
    assert "cervical_part_hidden_under_lip_not_drawn" in f2["notes"]


def test_estimate_landmark_sigma():
    rng = np.random.default_rng(0)
    base = rng.uniform(0, 100, (20, 2))
    frames = [base + rng.normal(0, 1.7, base.shape) for _ in range(40)]
    assert E.estimate_landmark_sigma(frames) == pytest.approx(1.7, rel=0.2)


def test_lab_conversion_known_values():
    lab = E.rgb_to_lab(np.array([[[255, 255, 255], [0, 0, 0], [255, 0, 0]]], np.uint8))[0]
    assert lab[0] == pytest.approx([100, 0, 0], abs=0.1)
    assert lab[1, 0] == pytest.approx(0, abs=0.1)
    assert lab[2] == pytest.approx([53.24, 80.09, 67.20], abs=0.3)
