// Drop-in wrapper: createLiveMeasure(createSupervisor(autoDetect))
// Runs the detector on lighting variants, keeps only teeth the variants agree on and that pass
// anatomy rules, and learns which variants agree best for this camera. Never edits a measurement.
function createSupervisor(detect, opts = {}) {
  const { tolerance = 0.08, runs = 3 } = opts;
  const variants = [[1, 1], [0.75, 1], [1.3, 1], [1, 0.8], [1, 1.25]] // [gamma, saturation]
    .map(([gamma, sat]) => ({ gamma, sat, score: 1 }));
  let calls = 0;
  const apply = (im, { gamma, sat }) => {
    if (gamma === 1 && sat === 1) return im;
    const lut = Float32Array.from({ length: 256 }, (_, v) => 255 * (v / 255) ** gamma), d = new Uint8ClampedArray(im.data.length);
    for (let i = 0; i < d.length; i += 4) {
      const r = lut[im.data[i]], g = lut[im.data[i + 1]], b = lut[im.data[i + 2]], y = 0.3 * r + 0.59 * g + 0.11 * b;
      d[i] = y + sat * (r - y); d[i + 1] = y + sat * (g - y); d[i + 2] = y + sat * (b - y); d[i + 3] = 255;
    }
    return { data: d, width: im.width, height: im.height };
  };
  const median = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  return function supervised(im) {
    // Mostly use the best variants; every 10th call try all of them again.
    const order = [...variants].sort((a, b) => b.score - a.score);
    const used = calls++ % 10 === 0 ? variants : order.slice(0, runs);
    const results = used.map(v => ({ v, r: detect(apply(im, v)) }));
    const quorum = Math.floor(used.length / 2) + 1, teeth = {}, warnings = [];
    for (const fdi of ["11", "12", "13", "21", "22", "23"]) {
      const found = results.filter(x => x.r.ok && x.r.teeth[fdi]);
      if (found.length < quorum) continue;
      const consensus = [0, 1, 2, 3].map(i => ({
        x: median(found.map(f => f.r.teeth[fdi][i].x)), y: median(found.map(f => f.r.teeth[fdi][i].y))
      }));
      const [margin, edge, mesial, distal] = consensus;
      const size = Math.abs(edge.y - margin.y), off = p => Math.max(...[0, 1, 2, 3].map(i => Math.hypot(p[i].x - consensus[i].x, p[i].y - consensus[i].y)));
      const agree = found.filter(f => off(f.r.teeth[fdi]) <= tolerance * size);
      found.forEach(f => { f.v.score = 0.9 * f.v.score + 0.1 * (agree.includes(f) ? 1 : 0); });
      if (agree.length < quorum) { warnings.push(fdi + ": variants disagree, hidden"); continue; }
      const ratio = Math.abs(distal.x - mesial.x) / (edge.y - margin.y);
      if (!(ratio > 0.55 && ratio < 1.15)) { warnings.push(fdi + ": implausible shape, hidden"); continue; }
      teeth[fdi] = consensus;
    }
    const width = k => teeth[k] && Math.abs(teeth[k][3].x - teeth[k][2].x);
    const drop = (keys, why) => { keys.forEach(k => delete teeth[k]); warnings.push(why); };
    if (width("11") && width("21") && Math.abs(width("11") - width("21")) > 0.1 * width("11")) drop(["11", "21"], "centrals unequal, hidden");
    for (const [c, l] of [["11", "12"], ["21", "22"]])
      if (width(c) && width(l) && width(l) >= width(c)) drop([l], l + ": wider than central, hidden");
    return Object.keys(teeth).length ? { ok: true, teeth, warnings } : { ok: false, reason: "no tooth passed supervision", teeth, warnings };
  };
}
if (typeof module !== "undefined") module.exports = createSupervisor;
