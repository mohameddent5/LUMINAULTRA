"""Tests for eyes_audit.py on SYNTHETIC mouths only."""
import copy, sys
import xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np
import pytest
sys.path.insert(0, str(Path(__file__).parent))
import synth_mouth as S
from dentalkb import eyes as E, eyes_audit as A


@pytest.fixture(scope="module")
def gummy():
    img, t = S.render(S.Spec(gum_show=8)); poly = S.landmark_polygon(t, sigma=1.5)
    return E.analyze_mouth(img, poly, 180, E.EyesConfig(landmark_sigma_px=1.5)), t


def test_fdi_numbering_and_mirroring(gummy):
    r, t = gummy
    T = A.assign_teeth(r)
    assert [x["fdi"] for x in T] == [15, 14, 13, 12, 11, 21, 22, 23, 24, 25]
    assert [x["cls"] for x in T] == [None, None, "U3", "U2", "U1", "U1", "U2", "U3", None, None]
    Tm = A.assign_teeth(r, mirrored=True)
    assert [x["fdi"] for x in Tm] == [25, 24, 23, 22, 21, 11, 12, 13, 14, 15]
    c = [x for x in T if x["fdi"] == 11][0]; assert c["x_mesial"] == pytest.approx(180, abs=1)   # mesial edge is at the midline


def test_clean_detection_has_no_errors(gummy):
    r, _ = gummy
    a = A.audit_detection(r)
    assert a["ok"] and not [i for i in a["issues"] if i["severity"] in ("warn", "error")]


def test_merged_tooth_is_flagged_as_error(gummy):
    r, _ = gummy
    bad = copy.deepcopy(r); up = bad["upper"]
    i = up["bounds"].index(min(up["bounds"], key=lambda b: abs(b - 126.4)))        # delete a boundary between 12 and 13
    del up["bounds"][i]; del up["support"][i]
    a = A.audit_detection(bad)
    codes = {x["code"] for x in a["issues"]}
    assert "width_implausible" in codes and not a["ok"]


def test_asymmetry_and_split_flagged(gummy):
    r, _ = gummy
    bad = copy.deepcopy(r); up = bad["upper"]
    j = up["support"].index("midline")
    up["bounds"][j + 1] = up["bounds"][j] + 0.45 * (up["bounds"][j + 1] - up["bounds"][j])      # tooth 21 split too narrow
    codes = {x["code"] for x in A.audit_detection(bad)["issues"]}
    assert codes & {"width_implausible", "width_unusual", "asymmetry"}


def test_incisal_outliers_found_and_only_they_are_replaced(gummy):
    r, t = gummy
    bad = copy.deepcopy(r); inc = bad["columns"]["inc_u"]
    cols = [100, 101, 102, 220, 221]; orig = inc[cols].copy(); inc[cols] += 14
    out, n = A.incisal_outliers(bad)
    assert set(cols) <= set(out.tolist())
    new, nfix = A.clean_incisal_edge(bad)
    assert np.abs(new["columns"]["inc_u"][cols] - orig).max() < 2.5
    untouched = np.ones(360, bool); untouched[out] = False
    assert np.array_equal(np.nan_to_num(new["columns"]["inc_u"][untouched]), np.nan_to_num(bad["columns"]["inc_u"][untouched]))
    assert np.array_equal(np.nan_to_num(inc[cols]), np.nan_to_num(orig + 14))                # input not modified


def test_arch_drawing_matches_truth_and_does_not_overlap(gummy):
    r, t = gummy
    T = A.assign_teeth(r); d = A.draw_arch(r, T)
    drawn = [i for i in d["items"] if i["outline"] is not None]
    assert len(drawn) == 6 and sum(i["ok"] for i in drawn) >= 5
    assert not d["overlaps"]
    tr = t.labels == S.TOOTH_U
    for it in drawn:
        tt = [x for x in T if x["fdi"] == it["fdi"]][0]
        tm = np.zeros_like(tr); sl = slice(int(tt["x_left"]), int(tt["x_right"]) + 1); tm[:, sl] = tr[:, sl]
        m = A._mask(r["states"].shape, it["outline"])
        assert (m & tm).sum() / (m | tm).sum() > 0.7
    assert all(i["notes"] == ["no_template_for_this_position"] for i in d["items"] if i["outline"] is None)


def test_overlapping_outlines_are_rejected(gummy):
    r, _ = gummy
    bad = copy.deepcopy(r); up = bad["upper"]; j = up["support"].index("midline")
    # force two neighbours to share a wide strip by moving a boundary inside its neighbour
    T = A.assign_teeth(bad)
    T[4]["x_mesial"] = T[4]["x_mesial"] + 0   # keep
    T[5]["x_distal"] = T[5]["x_distal"]
    for t in T:
        if t["fdi"] == 11: t["x_distal"] -= 14; t["x_left"] -= 14      # 11 grows into 12
    d = A.draw_arch(bad, T)
    assert d["overlaps"] and any(i["trust"] == "rejected" for i in d["items"] if i["fdi"] in (11, 12))


def test_low_smile_drawing_is_marked_caveat_not_full():
    img, t = S.render(S.Spec(gum_show=-6)); poly = S.landmark_polygon(t, sigma=1.5)
    r = E.analyze_mouth(img, poly, 180, E.EyesConfig(landmark_sigma_px=1.5))
    d = A.draw_arch(r)
    shown = [i for i in d["items"] if i["outline"] is not None]
    assert shown and all(i["trust"] in ("caveat", "rejected") for i in shown)
    assert any("cervical_part_hidden_under_lip_not_drawn" in i["notes"] for i in shown)


def test_svg_is_well_formed(gummy):
    r, _ = gummy; T = A.assign_teeth(r); svg = A.to_svg(r, T, A.draw_arch(r, T))
    root = ET.fromstring(svg)
    assert root.tag.endswith("svg") and svg.count("<polygon") >= 7 and ">11<" in svg
