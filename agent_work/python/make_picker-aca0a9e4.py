"""make_picker.py scan.stl|obj [out.html]  -> gum-line picker page for ANY upper-arch scan.
Runs the autotuned pipeline, embeds per-tooth cross-sections + auto margins into the picker template."""
import sys, os, re, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dsd_pipeline as DP, dsd_fix as F
HERE = os.path.dirname(os.path.abspath(__file__))

def build_data(path):
    res = DP.analyze(path); D = res['D']; P, S, sg, e = D['P'], D['S'], D['signed'], D['edges']
    rng = np.random.default_rng(1); teeth = []
    for t in range(1, res['n'] - 1):
        r = res['rows'][t]; h, inf = F.gingival_height(D, t)
        if inf is None or r['width'] != r['width']: continue
        mid = (e[t] + e[t + 1]) / 2; sel = np.where((abs(S - mid) < 1.2) & (abs(sg) < 14))[0]
        sel = rng.choice(sel, min(260, len(sel)), replace=False)
        teeth.append(dict(id=t, name=r['tooth'], W=round(float(r['width']), 2), ztip=round(float(inf['ztip']), 2),
                          auto=round(float(r['height']), 2), cands=[round(float(c[0]), 2) for c in inf['cands']],
                          pts=[[round(float(sg[i]), 1), round(float(P[i, 2]), 1)] for i in sel]))
    return teeth, res

if __name__ == "__main__":
    src = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else os.path.splitext(os.path.basename(src))[0] + "_picker.html"
    teeth, res = build_data(src)
    tpl = open(os.path.join(HERE, "gumline_picker.html")).read()
    html = re.sub(r"const T=\[.*?\]; const st=", lambda m: "const T=" + json.dumps(teeth) + "; const st=", tpl, count=1, flags=re.S)
    open(out, "w").write(html); print("wrote", out, "-", len(teeth), "teeth;", res.get("warnings", []))
