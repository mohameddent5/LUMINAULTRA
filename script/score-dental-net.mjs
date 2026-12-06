/**
 * Score lumina_dental_net.onnx on real photographs, headlessly.
 *
 * The net's card says "synthetic renders only - not validated on real photographs". This measures that claim on a set
 * of published clinical panels: it runs the exported graph at its own 192x128 input and reports, per frame, how many
 * separate regions each output head produces and how loud the 40 landmark channels are. It needs onnxruntime-node,
 * which is NOT a project dependency (the app uses onnxruntime-web): `npm install --no-save onnxruntime-node` first.
 *
 *   node script/score-dental-net.mjs /path/to/panel.png [more.png ...]
 *
 * Result over 20 full-resolution clinical panels: the seg head does not separate crowns. Its enamel classes come back as
 * one region covering the whole anterior sextant (on the one frame that reads, classes 1, 2 and 5 are single regions of
 * 5164, 6192 and 3947 px centred at x 88-94 of 192), the remaining classes fragment into 39-198 px patches, and the
 * landmark head is near silent: a median of 3 of its 40 channels peak above 0.5. It is not a crown segmenter on real
 * photographs and it is not the route to one. See docs/open-items.md.
 */
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";

const W = 192, H = 128, P = W * H;
const session = await ort.InferenceSession.create("client/public/models/lumina_dental_net.onnx");

function prep(png) {
  const raw = execSync(
    `python3 -c "from PIL import Image; import sys; im=Image.open(sys.argv[1]).convert('RGB').resize((192,128), Image.BILINEAR); sys.stdout.buffer.write(im.tobytes())" "${png}"`,
    { maxBuffer: 1 << 26 },
  );
  const chw = new Float32Array(3 * P);
  for (let i = 0, j = 0; i < P; i++, j += 3) {
    chw[i] = raw[j] / 255;
    chw[P + i] = raw[j + 1] / 255;
    chw[2 * P + i] = raw[j + 2] / 255;
  }
  return new ort.Tensor("float32", chw, [1, 3, H, W]);
}

function regions(arg, w, h, minArea) {
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let i = 0; i < w * h; i++) {
    const c = arg[i];
    if (!c || seen[i]) continue;
    let area = 0, sx = 0, sy = 0;
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop();
      const x = p % w, y = (p / w) | 0;
      area++; sx += x; sy += y;
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= w * h || seen[q] || arg[q] !== c) continue;
        if ((q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (area >= minArea) out.push({ c, area, cx: +(sx / area).toFixed(1), cy: +(sy / area).toFixed(1) });
  }
  return out.sort((a, b) => b.area - a.area);
}

for (const f of process.argv.slice(2)) {
  const out = await session.run({ image: prep(f) });
  const seg = out.seg.data;
  const arg = new Uint8Array(P);
  for (let i = 0; i < P; i++) {
    let best = 0, bv = -Infinity;
    for (let c = 0; c < 6; c++) {
      const v = seg[c * P + i];
      if (v > bv) { bv = v; best = c; }
    }
    arg[i] = best;
  }
  const ident = out.ident.data;
  const ia = new Uint8Array(P);
  for (let i = 0; i < P; i++) {
    let best = 0, bv = -Infinity;
    for (let c = 0; c < 8; c++) { const v = ident[c * P + i]; if (v > bv) { bv = v; best = c; } }
    ia[i] = best;
  }
  const iregs = regions(ia, W, H, 25);
  const kp = out.kp.data;
  const kpH = 32, kpW = 48;
  let peaks = 0; const peakVals = [];
  for (let c = 0; c < 40; c++) {
    let mx = -Infinity;
    for (let i = 0; i < kpH * kpW; i++) { const v = kp[c * kpH * kpW + i]; if (v > mx) mx = v; }
    peakVals.push(+mx.toFixed(2));
    if (mx > 0.5) peaks++;
  }
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < P; i++) counts[arg[i]]++;
  const regs = regions(arg, W, H, 25);
  const byClass = {};
  for (const r of regs) byClass[r.c] = (byClass[r.c] || 0) + 1;
  console.log(JSON.stringify({
    frame: f.split("/").pop(),
    classPixels: counts.map((n) => +(n / P).toFixed(3)),
    regions: regs.length,
    identRegions: iregs.length,
    identTop: iregs.slice(0, 6).map((r) => `${r.c}:${r.area}@${r.cx}`),
    kpPeaks: peaks,
    kpMedian: peakVals.sort((a, b) => a - b)[20],
    perClass: byClass,
    top: regs.slice(0, 8).map((r) => `${r.c}:${r.area}@${r.cx}`),
  }));
}
