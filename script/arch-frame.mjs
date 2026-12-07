/**
 * The arch frame: the row is levelled before anything is measured, positions come from the measured arch curve by arc
 * length, and the published ratios only ever set a tooth's width.
 *
 * 1. Fit the crown row from the page's enamel mask (per-column longest run, tallest cluster, robust quadratic).
 * 2. Rotate the frame so that row is horizontal and rotate the enamel mask with it, because the box prompt in this
 *    decoder is axis-aligned: levelling the image is how a box gets oriented to the arch.
 * 3. Fit a circle to the levelled enamel row. Place the six teeth along that circle by arc length from the midline,
 *    each tooth consuming its predicted width, so no ratio is ever summed into a straight-line distance.
 * 4. Prompt each tooth with a box plus three negatives placed along the arch normal, measure, map back.
 *
 * Usage: node script/arch-frame.mjs spec.json
 * spec: { frames: [{ tag, file, probe, centralL:[x,y], centralR:[x,y], notes?, teeth?: [{kind, cx, w}] }] }
 */
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const enc = await ort.InferenceSession.create("client/public/models/mobilesam_encoder.onnx");
const dec = await ort.InferenceSession.create("client/public/models/mobilesam_decoder.onnx");
const SIDE = 1024, Q = 0.5;
const WFRAC = [0.576, 0.72, 1, 1, 0.72, 0.576];
const KIND = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"];
const pyFile = "/tmp/_archpy.py";
const py = (code, args) => { writeFileSync(pyFile, code); return execSync(`python3 ${pyFile} ${args}`, { maxBuffer: 1 << 28 }); };

function nearMidMedian(cols, midX, d) {
  const v = cols.filter((c) => Math.abs(c.x - midX) < 0.75 * d).map((c) => c.h).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
}
function rowFit(cols) {
  let keep = cols.map(() => true), coef = null;
  for (let pass = 0; pass < 6; pass++) {
    const idx = cols.map((_, i) => i).filter((i) => keep[i]);
    if (idx.length < 5) break;
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], T = [0, 0, 0];
    for (const i of idx) {
      const x = cols[i].x, v = [1, x, x * x];
      for (let r = 0; r < 3; r++) { T[r] += v[r] * cols[i].y; for (let c = 0; c < 3; c++) S[r][c] += v[r] * v[c]; }
    }
    for (let c = 0; c < 3; c++) {
      let p = c;
      for (let r = c + 1; r < 3; r++) if (Math.abs(S[r][c]) > Math.abs(S[p][c])) p = r;
      [S[c], S[p]] = [S[p], S[c]]; [T[c], T[p]] = [T[p], T[c]];
      for (let r = 0; r < 3; r++) if (r !== c) { const f = S[r][c] / S[c][c]; for (let k = 0; k < 3; k++) S[r][k] -= f * S[c][k]; T[r] -= f * T[c]; }
    }
    coef = [T[0] / S[0][0], T[1] / S[1][1], T[2] / S[2][2]];
    const res = cols.map((c) => c.y - (coef[0] + coef[1] * c.x + coef[2] * c.x * c.x));
    const med = [...res].sort((a, b) => a - b)[Math.floor(res.length / 2)];
    const mad = [...res.map((r) => Math.abs(r - med))].sort((a, b) => a - b)[Math.floor(res.length / 2)];
    const cut = Math.max(3 * 1.4826 * mad, 12);
    const next = res.map((r) => Math.abs(r - med) <= cut);
    if (next.every((v, i) => v === keep[i])) break;
    keep = next;
  }
  return { coef, fit: (x) => coef[0] + coef[1] * x + coef[2] * x * x, keep };
}

/** Algebraic circle fit through the row points, then two rejection passes. */
function circleFit(cols) {
  let keep = cols.map(() => true), c = null;
  for (let pass = 0; pass < 4; pass++) {
    const pts = cols.filter((_, i) => keep[i]);
    if (pts.length < 8) break;
    // x^2 + y^2 + D x + E y + F = 0
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
    for (const p of pts) {
      const v = [p.x, p.y, 1], rhs = -(p.x * p.x + p.y * p.y);
      for (let r = 0; r < 3; r++) { b[r] += v[r] * rhs; for (let k = 0; k < 3; k++) A[r][k] += v[r] * v[k]; }
    }
    for (let i = 0; i < 3; i++) {
      let p = i;
      for (let r = i + 1; r < 3; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
      for (let r = 0; r < 3; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let k = 0; k < 3; k++) A[r][k] -= f * A[i][k]; b[r] -= f * b[i]; }
    }
    const D = b[0] / A[0][0], E = b[1] / A[1][1], F = b[2] / A[2][2];
    const cx = -D / 2, cy = -E / 2, R = Math.sqrt(Math.max(cx * cx + cy * cy - F, 1));
    c = { cx, cy, R };
    const res = cols.map((p) => Math.abs(Math.hypot(p.x - cx, p.y - cy) - R));
    const med = [...res].sort((a, b) => a - b)[Math.floor(res.length / 2)];
    const mad = [...res.map((r) => Math.abs(r - med))].sort((a, b) => a - b)[Math.floor(res.length / 2)];
    const cut = Math.max(3 * 1.4826 * mad, 10);
    const next = res.map((r) => r <= med + cut);
    if (next.every((v, i) => v === keep[i])) break;
    keep = next;
  }
  return { ...c, keep };
}

function maskCols(mask) {
  const { w, h, step, data } = mask;
  const cols = [];
  for (let x = 0; x < w; x++) {
    let run = -1, best = [0, -1];
    for (let y = 0; y < h; y++) {
      const on = data[y * w + x] > 0;
      if (on && run < 0) run = y;
      if ((!on || y === h - 1) && run >= 0) { const end = on ? y : y - 1; if (end - run > best[1] - best[0]) best = [run, end]; run = -1; }
    }
    if (best[1] > best[0]) cols.push({ x: x * step, y: (best[0] + best[1]) / 2 * step, h: (best[1] - best[0]) * step });
  }
  return cols;
}

const out = {};
for (const f of spec.frames) {
  const probe = JSON.parse(readFileSync(f.probe, "utf8"));
  const W = probe.w, H = probe.h;
  writeFileSync("/tmp/_masksrc.py", `import json,sys
from PIL import Image
import numpy as np
d=json.load(open(sys.argv[1]))
ms=d['maskSmall']
a=np.array(ms['data'],dtype=np.uint8).reshape(ms['h'],ms['w'])*255
Image.fromarray(a).save('/tmp/arch-mask-src.png')`);
  execSync(`python3 /tmp/_masksrc.py ${f.probe}`);

  const cols0 = maskCols(probe.maskSmall);
  const plaus = cols0.filter((c) => c.h > 0.03 * H && c.h < 0.4 * H);
  const tall = [...plaus].sort((a, b) => b.h - a.h).slice(0, Math.max(8, Math.round(0.25 * plaus.length)));
  const fit0 = rowFit(tall);
  // Tilt from the incisal boundary: the lowest enamel pixel in each column traces the incisal edge, and a robust line
  // through it is the one tilt estimate that does not depend on the per-column band read that fails on a turned head.
  const incisal = (mask) => {
    const { w, h, step, data } = mask;
    const pts = [];
    for (let x = 0; x < w; x++) {
      let last = -1;
      for (let y = h - 1; y >= 0; y--) if (data[y * w + x] > 0) { last = y; break; }
      if (last >= 0) pts.push({ x: x * step, y: last * step });
    }
    let keep = pts.map(() => true), m = 0, b = 0;
    for (let pass = 0; pass < 5; pass++) {
      const q = pts.filter((_, i) => keep[i]);
      if (q.length < 10) break;
      const mx = q.reduce((s2, p) => s2 + p.x, 0) / q.length, my = q.reduce((s2, p) => s2 + p.y, 0) / q.length;
      let num = 0, den = 0;
      for (const p of q) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) * (p.x - mx); }
      m = den ? num / den : 0; b = my - m * mx;
      const res = pts.map((p) => p.y - (b + m * p.x));
      const med = [...res].sort((a2, b2) => a2 - b2)[Math.floor(res.length / 2)];
      const mad = [...res.map((r) => Math.abs(r - med))].sort((a2, b2) => a2 - b2)[Math.floor(res.length / 2)];
      const cut = Math.max(3 * 1.4826 * mad, 10);
      const next = res.map((r) => Math.abs(r - med) <= cut);
      if (next.every((v, i) => v === keep[i])) break;
      keep = next;
    }
    return { m, b };
  };
  const inc0 = incisal(probe.maskSmall);
  const angleDeg = Math.atan(inc0.m) * 180 / Math.PI;

  let best = { resid: Infinity };
  for (const sign of [1, -1]) {
    const deg = sign * angleDeg;
    const sz = py(`import numpy as np
from PIL import Image
im=Image.open('/tmp/arch-mask-src.png')
im=im.rotate(${deg}, resample=Image.NEAREST, expand=True, fillcolor=0)
a=(np.asarray(im)>128).astype(np.uint8)
a.tofile('/tmp/arch-mask.bin')
print(a.shape[1], a.shape[0])`, "").toString().trim().split(" ").map(Number);
    const buf = readFileSync("/tmp/arch-mask.bin");
    const mask = { w: sz[0], h: sz[1], step: probe.maskSmall.step, data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
    const cs = maskCols(mask).filter((c) => c.h > 0.03 * H && c.h < 0.4 * H);
    if (cs.length < 8) continue;
    const resid = Math.abs(incisal(mask).m);
    if (resid < best.resid) best = { resid, deg, mask, cols: cs };
  }
  const deg = best.deg, mask = best.mask;
  const size = py(`import sys
from PIL import Image, ImageOps
im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB')
im=im.rotate(${deg}, resample=Image.BICUBIC, expand=True, fillcolor=(0,0,0))
im.save('/tmp/arch-frame.png')
print(im.size[0], im.size[1])`, f.file).toString().trim().split(" ").map(Number);
  const RW = size[0], RH = size[1];

  const sc = SIDE / Math.max(RW, RH), sw = Math.round(RW * sc), sh = Math.round(RH * sc);
  const raw = execSync(`python3 -c "from PIL import Image;import sys;im=Image.open('/tmp/arch-frame.png').convert('RGB').resize((int(sys.argv[1]),int(sys.argv[2])),Image.BILINEAR);sys.stdout.buffer.write(im.tobytes())" ${sw} ${sh}`, { maxBuffer: 1 << 28 });
  const img = new Float32Array(sw * sh * 3);
  for (let i = 0; i < sw * sh * 3; i++) img[i] = raw[i];
  const emb = (await enc.run({ input_image: new ort.Tensor("float32", img, [sh, sw, 3]) })).image_embeddings;
  const ow = Math.round(sw * Q), oh = Math.round(sh * Q), sx = RW / ow, sy = RH / oh;
  const full = execSync(`python3 -c "from PIL import Image;im=Image.open('/tmp/arch-frame.png').convert('RGB');import sys;sys.stdout.buffer.write(im.tobytes())"`, { maxBuffer: 1 << 28 });
  const isGum = (x, y) => { const i = (Math.round(y) * RW + Math.round(x)) * 3; const r = full[i], g = full[i + 1], b = full[i + 2]; return r - g > 18 && r > 85 && r - b > 12; };

  const mapPt = (x, y) => py(`import sys, math
from PIL import Image, ImageOps
im=ImageOps.exif_transpose(Image.open(sys.argv[1]))
w,h=im.size
cx,cy=w/2,h/2
a=math.radians(${deg})
dx,dy=float(sys.argv[2])-cx, float(sys.argv[3])-cy
rx= dx*math.cos(a)+dy*math.sin(a)
ry=-dx*math.sin(a)+dy*math.cos(a)
print(rx+${RW}/2, ry+${RH}/2)`, `${f.file} ${x} ${y}`).toString().trim().split(" ").map(Number);
  const c1 = mapPt(f.centralXL, fit0.fit(f.centralXL)), c2 = mapPt(f.centralXR, fit0.fit(f.centralXR));
  const d = c2[0] - c1[0], midX = (c1[0] + c2[0]) / 2, midY = (c1[1] + c2[1]) / 2;

  const TILE = process.argv.includes("--tile");
  const TILE_SCALE = Number((process.argv.find((a) => a.startsWith("--tile-scale=")) || "--tile-scale=1").split("=")[1]);
  const rowCols = best.cols.filter((c) => Math.abs(c.y - midY) < 0.75 * Math.max(...best.cols.map((q) => q.h)));
  // SUFFICIENCY GATE, before anything is seeded: a six-tooth row needs six crowns worth of column data. If the enamel
  // row cannot supply that, refuse and name the stage instead of measuring off a partial row.
  if (rowCols.length < 24) { console.log(`== ${f.tag}: REFUSE (band stage: ${rowCols.length} usable enamel columns, a row of six needs more)`); continue; }
  const rowFit2 = rowFit(rowCols);
  const circ = circleFit(rowCols);
  // THE SCALE COMES FROM THE ENAMEL BAND, NOT FROM THE PAIR. The pair decides the midline and the order only. The
  // central width is the median enamel column height across the middle third of the row, measured on this frame.
  const nearMid = rowCols.filter((c) => Math.abs(c.x - midX) < 0.75 * d).map((c) => c.h).sort((a, b) => a - b);
  const tallPool = (nearMid.length ? nearMid : rowCols.map((c) => c.h).sort((a, b) => a - b));
  const bandScale = tallPool.length ? tallPool[Math.min(tallPool.length - 1, Math.floor(0.9 * tallPool.length))] : d;
  console.log(`   visible enamel column height near the midline: median ${Math.round(nearMidMedian(rowCols, midX, d))} px, p90 ${Math.round(bandScale)} px, columns in row ${rowCols.length}`);
  // arc length from the midline along the fitted circle, each tooth consuming its predicted width
  const theta = (x) => Math.asin(Math.max(-0.999, Math.min(0.999, (x - circ.cx) / circ.R)));
  const xFromTheta = (t) => circ.cx + circ.R * Math.sin(t);
  const t0 = theta(midX);
  // Even tiling: the row's own horizontal extent divided into one equal box per expected tooth. No per-tooth width is
  // assumed, so the seed cannot bias a lateral-to-central ratio in either direction. The pair sets the order only.
  const xs = rowCols.map((c) => c.x).sort((a, b) => a - b);
  const rowX0 = xs[Math.floor(0.02 * xs.length)], rowX1 = xs[Math.min(xs.length - 1, Math.floor(0.98 * xs.length))];
  const tw = ((rowX1 - rowX0) / 6) * TILE_SCALE;
  const widths = TILE ? new Array(6).fill(tw) : WFRAC.map((r) => r * bandScale);
  const pos = []; // x along the arch for each tooth
  if (TILE) { for (let i = 0; i < 6; i++) pos[i] = rowX0 + (i + 0.5) * tw; }
  else {
    let sL = 0, sR = 0;
    for (let k = 0; k < 3; k++) {
      sL += widths[2 - k] / 2; pos[2 - k] = xFromTheta(t0 - sL / circ.R); sL += widths[2 - k] / 2;
      sR += widths[3 + k] / 2; pos[3 + k] = xFromTheta(t0 + sR / circ.R); sR += widths[3 + k] / 2;
    }
  }
  const teeth = [], planes = [];
  for (let i = 0; i < 6; i++) {
    const x = pos[i], y = rowFit2.fit(x);
    const Wpred = widths[i], side = 0.9 * Wpred;
    const X0 = x - side / 2, X1 = x + side / 2, Y0 = y - side / 2, Y1 = y + side / 2, negs = [];
    for (const dx of [-0.32, 0, 0.32]) {
      const nx = x + dx * Wpred;
      let ny = Y0 - 0.15 * Wpred;
      for (let yy = Y0 - 2; yy >= Y0 - 0.4 * Wpred; yy--) if (isGum(nx, yy)) { ny = yy; break; }
      negs.push([nx, ny]);
    }
    const coords = [X0 * sw / RW, Y0 * sh / RH, X1 * sw / RW, Y1 * sh / RH, ...negs.flatMap((q) => [q[0] * sw / RW, q[1] * sh / RH])];
    const o = await dec.run({
      image_embeddings: emb,
      point_coords: new ort.Tensor("float32", Float32Array.from(coords), [1, 5, 2]),
      point_labels: new ort.Tensor("float32", Float32Array.from([2, 3, 0, 0, 0]), [1, 5]),
      mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
      has_mask_input: new ort.Tensor("float32", Float32Array.from([0]), [1]),
      orig_im_size: new ort.Tensor("float32", Float32Array.from([oh, ow]), [2]),
    });
    const md = o.masks.data, m = new Uint8Array(ow * oh);
    let area = 0, x0 = ow, x1 = -1, yy0 = oh, yy1 = -1;
    for (let yy = 0; yy < oh; yy++) for (let xx = 0; xx < ow; xx++) if (md[yy * ow + xx] > 0) { m[yy * ow + xx] = 1; area++; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < yy0) yy0 = yy; if (yy > yy1) yy1 = yy; }
    planes.push(m);
    teeth.push({ kind: KIND[i], predicted: { x: Math.round(x), y: Math.round(y), w: Math.round(Wpred), box: [X0, Y0, X1, Y1].map(Math.round) }, mask: area ? { x0: Math.round(x0 * sx), x1: Math.round((x1 + 1) * sx), w: Math.round((x1 - x0 + 1) * sx), h: Math.round((yy1 - yy0 + 1) * sy), cx: Math.round(((x0 + x1 + 1) / 2) * sx), cy: Math.round(((yy0 + yy1 + 1) / 2) * sy) } : null });
  }
  const back = (x, y) => py(`import sys, math
from PIL import Image, ImageOps
im=ImageOps.exif_transpose(Image.open(sys.argv[1]))
w,h=im.size
cx,cy=w/2,h/2
a=math.radians(${deg})
rx,ry=float(sys.argv[2])-${RW}/2, float(sys.argv[3])-${RH}/2
dx= rx*math.cos(-a)+ry*math.sin(-a)
dy=-rx*math.sin(-a)+ry*math.cos(-a)
print(dx+cx, dy+cy)`, `${f.file} ${x} ${y}`).toString().trim().split(" ").map(Number);
  for (const t of teeth) if (t.mask) { const b = back(t.mask.cx, t.mask.cy); t.mask.cxOrig = Math.round(b[0]); t.mask.cyOrig = Math.round(b[1]); }
  const arch = { tag: TILE_SCALE === 1 ? f.tag : `${f.tag}-s${TILE_SCALE}`, bandScale: Math.round(bandScale), file: f.file, RW, RH, deg: +deg.toFixed(2), d: +d.toFixed(1), midX: +midX.toFixed(1), midY: +midY.toFixed(1), circle: { cx: Math.round(circ.cx), cy: Math.round(circ.cy), R: Math.round(circ.R) }, teeth, truth: f.teeth || null };
  writeFileSync(`/tmp/arch-${arch.tag}.json`, JSON.stringify(arch));
  execSync(`cp /tmp/arch-frame.png /downloads/arch-${arch.tag}-rot.png`);
  const bin = planes.map((p) => Buffer.from(p.buffer));
  writeFileSync(`/tmp/arch-${arch.tag}.bin`, Buffer.concat(bin));
  out[f.tag] = arch;
  console.log(`== ${f.tag}: rotated ${deg.toFixed(2)} deg, ${RW}x${RH}, d ${d.toFixed(1)}, mid ${midX.toFixed(1)}, circle R ${Math.round(circ.R)} at (${Math.round(circ.cx)},${Math.round(circ.cy)})`);
  console.log("   width  ", teeth.map((t) => `${t.kind.split(" ")[0]}${t.mask ? Math.round(t.mask.w) : "-"}`).join(" "));
  console.log("   centre ", teeth.map((t) => (t.mask ? Math.round(t.mask.cx) : "-")).join(" "));
  console.log("   back   ", teeth.map((t) => (t.mask ? t.mask.cxOrig : "-")).join(" "));
  if (f.teeth) {
    console.log("   truth  ", f.teeth.map((t) => `${t.kind.split(" ")[0]}${t.w}@${Math.round(t.cx)}`).join(" "));
    const errs = [];
    for (const tr of f.teeth) {
      const m = teeth.find((t) => t.kind === tr.kind);
      if (m && m.mask) errs.push(`${tr.kind.split(" ")[0]} dCx ${m.mask.cxOrig - tr.cx >= 0 ? "+" : ""}${Math.round(m.mask.cxOrig - tr.cx)} dW ${m.mask.w - tr.w >= 0 ? "+" : ""}${m.mask.w - tr.w}(${Math.round(100 * (m.mask.w - tr.w) / tr.w)}%)`);
    }
    console.log("   err    ", errs.join(" | "));
  }
}
writeFileSync("/tmp/arch-report.json", JSON.stringify(out, null, 1));
