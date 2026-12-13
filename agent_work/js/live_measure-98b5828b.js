// Live, hands-free measurement on top of MediaPipe face landmarks (478 points, with iris).
// const live = createLiveMeasure(autoDetect);  const out = live.push(imageData, landmarks);
// out.points and out.lip (frame pixels) feed planDesign/drawDesign.
// out = { message, teeth: { "11": { ratio, widthMm, lengthMm, frames, locked } } }
function createLiveMeasure(detect, opts = {}) {
  const { window = 30, need = 15, spread = 0.06, maxYaw = 10, maxRoll = 8 } = opts;
  const INNER_LIP = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];
  const history = {}; // fdi -> recent measurements
  const median = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const iqr = v => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(0.75 * (s.length - 1))] - s[Math.floor(0.25 * (s.length - 1))]; };
  const inside = (poly, x, y) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) hit = !hit;
    }
    return hit;
  };
  function summary() {
    const out = {};
    for (const [fdi, h] of Object.entries(history)) {
      const lengths = h.filter(m => m.length !== null);
      const ratios = lengths.map(m => m.width / m.length);
      const ratio = ratios.length ? median(ratios) : null;
      const mm = h.filter(m => m.mmPerPx).map(m => m.width * m.mmPerPx);
      const mmL = lengths.filter(m => m.mmPerPx).map(m => m.length * m.mmPerPx);
      out[fdi] = {
        ratio, widthMm: mm.length ? median(mm) : null, lengthMm: mmL.length ? median(mmL) : null,
        frames: ratios.length, locked: ratios.length >= need && iqr(ratios) / ratio <= spread
      };
    }
    return out;
  }
  function push(frame, lm) {
    const say = (message, extra) => ({ message, teeth: summary(), ...extra });
    if (!lm || lm.length < 468) return say("Look at the camera");
    const W = frame.width, H = frame.height, P = i => ({ x: lm[i].x * W, y: lm[i].y * H, z: lm[i].z * W });
    const le = P(33), re = P(263), cl = P(234), cr = P(454);
    const deg = 180 / Math.PI;
    if (Math.abs(Math.atan2(cr.z - cl.z, cr.x - cl.x) * deg) > maxYaw) return say("Face the camera straight on");
    if (Math.abs(Math.atan2(re.y - le.y, re.x - le.x) * deg) > maxRoll) return say("Keep your head level");

    const lip = INNER_LIP.map(P);
    const xs = lip.map(p => p.x), ys = lip.map(p => p.y);
    const mw = Math.max(...xs) - Math.min(...xs), mh = Math.max(...ys) - Math.min(...ys);
    if (mh / mw < 0.15) return say("Smile wide with teeth slightly apart");
    if (mw < 150) return say("Move closer");

    // Crop the mouth, upscale, and black out everything outside the inner lips.
    const x0 = Math.min(...xs) - 0.05 * mw, y0 = Math.min(...ys) - 0.25 * mh;
    const cw = 1.1 * mw, ch = 1.5 * mh, k = 600 / cw, w = 600, h = Math.round(ch * k);
    const poly = lip.map(p => ({ x: (p.x - x0) * k, y: (p.y - y0) * k }));
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4; data[o + 3] = 255;
      if (!inside(poly, x + 0.5, y + 0.5)) continue;
      const sx = Math.min(W - 1, Math.max(0, x0 + x / k)), sy = Math.min(H - 1, Math.max(0, y0 + y / k));
      const ax = Math.floor(sx), ay = Math.floor(sy), bx = Math.min(W - 1, ax + 1), by = Math.min(H - 1, ay + 1), fx = sx - ax, fy = sy - ay;
      for (let c = 0; c < 3; c++) {
        const at = (px, py) => frame.data[(py * W + px) * 4 + c];
        data[o + c] = (at(ax, ay) * (1 - fx) + at(bx, ay) * fx) * (1 - fy) + (at(ax, by) * (1 - fx) + at(bx, by) * fx) * fy;
      }
    }
    const res = detect({ data, width: w, height: h });
    if (!res.ok) return say("Show more of your upper teeth");

    // Scale from the iris (about 11.7 mm). An estimate: the iris sits deeper than the teeth.
    let mmPerPx = null;
    if (lm.length >= 478) {
      const d = (a, b) => Math.hypot(P(a).x - P(b).x, P(a).y - P(b).y);
      mmPerPx = 11.7 / ((d(469, 471) + d(474, 476)) / 2);
    }
    let hidden = 0;
    const toFrame = p => ({ x: x0 + p.x / k, y: y0 + p.y / k });
    const points = Object.fromEntries(Object.entries(res.teeth).map(([f, p]) => [f, p.map(toFrame)]));
    for (const [fdi, [margin, edge, mesial, distal]] of Object.entries(res.teeth)) {
      const covered = !inside(poly, margin.x, margin.y - 4); // lip, not gum, just above the tooth
      if (covered) hidden++;
      const list = history[fdi] || (history[fdi] = []);
      list.push({
        width: Math.abs(distal.x - mesial.x) / k,
        length: covered ? null : (edge.y - margin.y) / k, mmPerPx
      });
      if (list.length > window) list.shift();
    }
    const found = Object.keys(res.teeth).length;
    if (hidden > found / 2) return say("Lift your upper lip: smile bigger to show the gums");
    const t = summary();
    return say(t["11"]?.locked && t["21"]?.locked ? "Done" : "Hold still", { points, lip: INNER_LIP.map(P) });
  }
  return { push, reset: () => Object.keys(history).forEach(k => delete history[k]) };
}
if (typeof module !== "undefined") module.exports = createLiveMeasure;
