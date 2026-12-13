// Automatic points for retracted, straight-on photos. No model, no training data.
// Input: ImageData-like {data,width,height}. Output: {ok, teeth:{fdi:[margin,edge,mesial,distal]}, warnings}
function autoDetect(im) {
  const W = im.width, H = im.height, n = W * H;
  const L = new Float32Array(n), A = new Float32Array(n);
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  for (let i = 0; i < n; i++) {
    const r = lin(im.data[4 * i]), g = lin(im.data[4 * i + 1]), b = lin(im.data[4 * i + 2]);
    const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    L[i] = 116 * f(Y) - 16; A[i] = 500 * (f(X) - f(Y));
  }
  const fail = why => ({ ok: false, reason: why, teeth: {}, warnings: [] });

  // 1. Otsu split on redness (a*) among lit pixels: teeth are the less red class.
  const hist = new Array(256).fill(0); let total = 0, sum = 0;
  for (let i = 0; i < n; i++) if (L[i] > 35) { const k = Math.max(0, Math.min(255, Math.round(A[i]) + 128)); hist[k]++; total++; sum += k; }
  if (total < 0.02 * n) return fail("photo too dark");
  let w0 = 0, s0 = 0, best = -1, cut = 0;
  for (let k = 0; k < 256; k++) {
    w0 += hist[k]; s0 += k * hist[k];
    if (!w0 || w0 === total) continue;
    const d = s0 / w0 - (sum - s0) / (total - w0), v = w0 * (total - w0) * d * d;
    if (v > best) { best = v; cut = k - 128; }
  }
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = L[i] > 45 && A[i] <= cut ? 1 : 0;

  // 2. Connected blobs; the upper arch is the highest large blob in the central region.
  const id = new Int32Array(n), blobs = [];
  for (let s = 0; s < n; s++) {
    if (!mask[s] || id[s]) continue;
    const b = { id: blobs.length + 1, area: 0, sx: 0, sy: 0 }, stack = [s]; id[s] = b.id;
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p / W) | 0;
      b.area++; b.sx += x; b.sy += y;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W])
        if (q >= 0 && q < n && mask[q] && !id[q]) { id[q] = b.id; stack.push(q); }
    }
    blobs.push(b);
  }
  const central = blobs.filter(b => { const x = b.sx / b.area / W, y = b.sy / b.area / H; return x > 0.2 && x < 0.8 && y > 0.15 && y < 0.85; });
  if (!central.length) return fail("no teeth found near the centre");
  const biggest = Math.max(...central.map(b => b.area));
  if (biggest < 0.01 * n) return fail("teeth too small in frame");
  const arch = central.filter(b => b.area >= 0.35 * biggest).sort((a, b) => a.sy / a.area - b.sy / b.area)[0];

  // 3. Per column: longest run gives gum-side top, incisal bottom and brightness.
  const top = new Array(W).fill(null), bot = new Array(W).fill(null), lum = new Array(W).fill(0);
  for (let x = 0; x < W; x++) {
    let start = -1, len = 0;
    for (let y = 0; y <= H; y++) {
      const on = y < H && id[y * W + x] === arch.id;
      if (on && start < 0) start = y;
      if (!on && start >= 0) { if (y - start > len) { len = y - start; top[x] = start; bot[x] = y; } start = -1; }
    }
    if (top[x] === null) continue;
    let s = 0; for (let y = top[x]; y < bot[x]; y++) s += L[y * W + x];
    lum[x] = s / (bot[x] - top[x]);
  }
  const cols = [...Array(W).keys()].filter(x => top[x] !== null);
  const x0 = cols[0], x1 = cols[cols.length - 1];
  const q = (v, p) => { const s = [...v].sort((a, b) => a - b); return s[Math.round((s.length - 1) * p)]; };
  const Lc = q(cols.filter(x => x > x0 + 0.3 * (x1 - x0) && x < x1 - 0.3 * (x1 - x0)).map(x => bot[x] - top[x]), 0.8);
  if (!Lc) return fail("could not estimate tooth height");

  // 4. Contact score: papilla pushes the top down, embrasure pulls the bottom up, shadow darkens.
  const score = new Array(W).fill(0), r = Math.max(3, Math.round(0.3 * Lc));
  for (const x of cols) {
    const near = cols.filter(k => Math.abs(k - x) <= r);
    const mt = q(near.map(k => top[k]), 0.5), mb = q(near.map(k => bot[k]), 0.5), ml = q(near.map(k => lum[k]), 0.5);
    score[x] = Math.max(0, top[x] - mt) / Lc + Math.max(0, mb - bot[x]) / Lc + Math.max(0, ml - lum[x]) / 40;
  }
  const peak = (a, b, want) => {
    let bx = null, bv = 0.04;
    for (let x = Math.max(x0 + 1, Math.round(a)); x <= Math.min(x1 - 1, Math.round(b)); x++) {
      const v = score[x] * (1 - 0.3 * Math.abs(x - want) / Lc);
      if (v > bv) { bv = v; bx = x; }
    }
    return bx;
  };
  const mid0 = (x0 + x1) / 2, mid = peak(mid0 - 0.5 * Lc, mid0 + 0.5 * Lc, mid0);
  if (mid === null) return fail("midline contact not found");

  const teeth = {}, warnings = [];
  const add = (fdi, a, b) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), w = hi - lo;
    const inner = cols.filter(x => x >= lo + 0.2 * w && x <= hi - 0.2 * w);
    if (inner.length < 0.4 * w) return warnings.push(fdi + ": mask incomplete, skipped");
    const marginY = q(inner.map(x => top[x]), 0.05), edgeY = q(inner.map(x => bot[x]), 0.9);
    const mx = inner.find(x => top[x] <= marginY) ?? (lo + hi) / 2, cy = (marginY + edgeY) / 2;
    const ratio = w / (edgeY - marginY);
    if (ratio < 0.5 || ratio > 1.3) return warnings.push(fdi + ": implausible W/L " + ratio.toFixed(2) + ", skipped");
    const mesial = Math.abs(a - mid) < Math.abs(b - mid) ? a : b, distal = mesial === a ? b : a;
    teeth[fdi] = [{ x: mx, y: marginY }, { x: (lo + hi) / 2, y: edgeY }, { x: mesial, y: cy }, { x: distal, y: cy }];
  };
  // 5. Walk out from the midline: central, lateral, canine on each side.
  for (const [side, names] of [[-1, ["11", "12", "13"]], [1, ["21", "22", "23"]]]) {
    let from = mid;
    const ranges = [[0.6, 1.15, 0.85], [0.45, 0.95, 0.68], [0.45, 1.0, 0.7]];
    for (let i = 0; i < 3; i++) {
      const [lo, hi, want] = ranges[i].map(v => from + side * v * Lc);
      const next = peak(Math.min(lo, hi), Math.max(lo, hi), want);
      if (next === null) { warnings.push(names[i] + ": far contact not found, stopped"); break; }
      add(names[i], from, next); from = next;
    }
  }
  const w = k => teeth[k] && Math.abs(teeth[k][3].x - teeth[k][2].x);
  if (w("11") && w("21") && Math.abs(w("11") - w("21")) / ((w("11") + w("21")) / 2) > 0.1)
    warnings.push("centrals differ over 10% in width: check them");
  return Object.keys(teeth).length ? { ok: true, teeth, warnings } : fail("no tooth passed the checks");
}
if (typeof module !== "undefined") module.exports = autoDetect;
