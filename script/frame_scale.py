"""One k per frame, written once, so nothing can quote a second value for the same photograph.

k is pixels per millimetre, fitted by script/shape_select.py from the boundary set on each frame. Every consumer reads
shared/fixtures/frame-scale.json: the page fixture, the silhouette support script, the assignment script. The page's
width table prints the fit's own float widths at this k, so a width divided by an interval can differ in the second
decimal from k times the integer boundary columns; that difference is the fit's residual, not a second scale.
"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape_select as SS

FRAMES = [("wide", "/downloads/20261206_045504-33e2ed72.jpg", "shared/design-page-wide-frame.json"),
          ("smile3", "/downloads/smile3_annotated-067fb4df.jpg", None),
          ("smile_annotated", "/downloads/smile_annotated-e08a287e.jpg", None),
          ("smile2", "/downloads/smile2_annotated-faa05d5a.jpg", None)]

out = {"units": "pixels per millimetre", "source": "script/shape_select.py fit per frame; written by script/frame_scale.py",
       "frames": {}}
for name, path, fixture in FRAMES:
    full = SS.select(path)
    fit = full if full.get("k") else SS.select_partial(path)
    out["frames"][name] = {"k_px_per_mm": round(float(fit["k"]), 2),
                           "fit": "full" if full.get("k") else "partial",
                           "boundaries_px": fit.get("boundaries"),
                           "page_fixture": fixture}
    print(f"{name:16s} k {fit['k']:.2f} px/mm  {'full' if full.get('k') else 'partial'} fit")

out["note"] = ("The page's width table prints the fit's float widths at this k (wide frame 19.63). The interval "
               "derivation multiplies the integer boundary columns by the same k, so the two can differ by up to "
               "0.04 mm - the fit's residual, not a second scale. No number on the page changes.")
json.dump(out, open("shared/fixtures/frame-scale.json", "w"), indent=1)
print("wrote shared/fixtures/frame-scale.json")
