/**
 * The detector-free chain, second pass: pick the central pair out of the page's own candidate intervals (rule A or
 * rule B), place the four outer boxes from the published ratios, take the arch height from a robust quadratic fit
 * through the six enamel anchors, prompt each tooth with a box plus three negatives, measure the masks.
 *
 * Usage: node script/anchor-chain2.mjs spec.json
 *
 * spec: { verified?: number[], frames: [{ tag, file, probe, truths: {d, mid}, pairs: [{name, mode, refCentrals?}] }] }
 */
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const enc = await ort.InferenceSession.create("client/public/models/mobilesam_encoder.onnx");
const dec = await ort.InferenceSession.create("client/public/models/mobilesam_decoder.onnx");
const SIDE = 1024, Q = 0.5;
const KIND = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"];
// published x offsets from the intercentral midpoint, in units of the intercentral distance
const XOFF = [-2.008, -1.36, -0.5, 0.5, 1.36, 2.008];
const WFRAC = [0.576, 0.72, 1, 1, 0.72, 0.576];

function loadRGB(file, sw, sh) {
  return execSync(`python3 -c "from PIL import Image,ImageOps;import sys;im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB').resize((int(sys.argv[2]),int(sys.argv[3])),Image.BILINEAR);sys.stdout.buffer.write(im.tobytes())" "${file}" ${sw} ${sh}`, { maxBuffer: 1 << 28 });
}

/** RULE A: the widest adjacent pair, scored by how symmetric the two widths are about their shared contact. */
export function ruleA(intervals, dropSlivers = true) {
  const widest = Math.max(...intervals.map((t) => t.w));
  const list = dropSlivers ? intervals.filter((t) => t.w >= 0.25 * widest) : intervals;
  const ranked = [];
  for (let i = 0; i + 1 < list.length; i++) {
    const a = list[i], b = list[i + 1];
    const sym = 1 - Math.abs(a.w - b.w) / (a.w + b.w);
    ranked.push({ i, pair: [a, b], score: Math.min(a.w, b.w) * sym, sym, min: Math.min(a.w, b.w) });
  }
  ranked.sort((p, q) => q.score - p.score);
  return ranked;
}

/** RULE B: the lowest point of the incisal arc gives the midline; the nearest contact gives the pair. */
export function ruleB(intervals, maskSmall) {
  const { w, h, step, data } = maskSmall;
  const low = [];
  for (let c = 0; c < w; c++) {
    let last = -1;
    for (let y = h - 1; y >= 0; y--) if (data[y * w + c] > 0) { last = y; break; }
    if (last >= 0) low.push([c * step, last * step]);
  }
  if (!low.length) return null;
  // the lowest enamel point across the visible row; ties averaged
  let maxY = -Infinity;
  for (const [, y] of low) if (y > maxY) maxY = y;
  const near = low.filter(([, y]) => y >= maxY - 6);
  const xStar = near.reduce((s, [x]) => s + x, 0) / near.length;
  // the contact nearest that x, among the interior contacts
  const contacts = intervals.slice(1).map((t, i) => ({ x: (intervals[i].x1 + t.x0) / 2, i: i + 1 }));
  contacts.sort((p, q) => Math.abs(p.x - xStar) - Math.abs(q.x - xStar));
  const best = contacts[0];
  const pair = [intervals[best.i - 1], intervals[best.i]];
  return { xStar, contact: best.x, pair, low };
}

function robustQuad(xs, ys) {
  let keep = xs.map(() => true);
  let coef = null;
  for (let pass = 0; pass < 6; pass++) {
    const idx = xs.map((_, i) => i).filter((i) => keep[i]);
    if (idx.length < 4) break;
    // least squares for y = a + b x + c x^2
    let S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], T = [0, 0, 0];
    for (const i of idx) {
      const x = xs[i], v = [1, x, x * x];
      for (let r = 0; r < 3; r++) { T[r] += v[r] * ys[i]; for (let c = 0; c < 3; c++) S[r][c] += v[r] * v[c]; }
    }
    // gaussian elimination
    for (let c = 0; c < 3; c++) {
      let p = c;
      for (let r = c + 1; r < 3; r++) if (Math.abs(S[r][c]) > Math.abs(S[p][c])) p = r;
      [S[c], S[p]] = [S[p], S[c]]; [T[c], T[p]] = [T[p], T[c]];
      for (let r = 0; r < 3; r++) if (r !== c) {
        const f = S[r][c] / S[c][c];
        for (let k = 0; k < 3; k++) S[r][k] -= f * S[c][k];
        T[r] -= f * T[c];
      }
    }
    coef = [T[0] / S[0][0], T[1] / S[1][1], T[2] / S[2][2]];
    const res = xs.map((x, i) => ys[i] - (coef[0] + coef[1] * x + coef[2] * x * x));
    const med = [...res].sort((a, b) => a - b)[Math.floor(res.length / 2)];
    const mad = [...res.map((r) => Math.abs(r - med))].sort((a, b) => a - b)[Math.floor(res.length / 2)];
    const cut = Math.max(2.5 * 1.4826 * mad, 18);
    const next = res.map((r) => Math.abs(r - med) <= cut);
    if (next.every((v, i) => v === keep[i])) break;
    keep = next;
  }
  const fit = (x) => coef[0] + coef[1] * x + coef[2] * x * x;
  return { coef, fit, keep, residuals: xs.map((x, i) => +(ys[i] - fit(x)).toFixed(1)) };
}

const out = {};
for (const f of spec.frames) {
  const probe = JSON.parse(readFileSync(f.probe, "utf8"));
  const W = probe.w, H = probe.h, ms = probe.maskSmall;
  const intervals = probe.teeth.map((t) => ({ x0: t.x0, x1: t.x1, w: t.x1 - t.x0 })).filter((t) => t.w > 0);
  const enamelRun = (x) => {
    const cx = Math.min(ms.w - 1, Math.max(0, Math.round(x / ms.step)));
    let best = [0, -1], run = -1;
    for (let y = 0; y < ms.h; y++) {
      const on = ms.data[y * ms.w + cx] > 0;
      if (on && run < 0) run = y;
      if ((!on || y === ms.h - 1) && run >= 0) { const end = on ? y : y - 1; if (end - run > best[1] - best[0]) best = [run, end]; run = -1; }
    }
    return best[1] > best[0] ? { y: (best[0] + best[1]) / 2 * ms.step, h: (best[1] - best[0]) * ms.step } : { y: NaN, h: NaN };
  };
  const sc = SIDE / Math.max(W, H), sw = Math.round(W * sc), sh = Math.round(H * sc);
  const raw = loadRGB(f.file, sw, sh);
  let sat = 0;
  for (let i = 0; i < sw * sh; i++) if (raw[i * 3] >= 245 && raw[i * 3 + 1] >= 245 && raw[i * 3 + 2] >= 245) sat++;
  const gain = sat / (sw * sh) > 0.12 ? 0.65 : 1;
  const img = new Float32Array(sw * sh * 3);
  for (let i = 0; i < sw * sh * 3; i++) img[i] = raw[i] * gain;
  const emb = (await enc.run({ input_image: new ort.Tensor("float32", img, [sh, sw, 3]) })).image_embeddings;
  const ow = Math.round(sw * Q), oh = Math.round(sh * Q), sx = W / ow, sy = H / oh;
  const full = loadRGB(f.file, W, H);
  const isGum = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 3; const r = full[i], g = full[i + 1], b = full[i + 2]; return r - g > 18 && r > 85 && r - b > 12; };

  // the two rules
  const A = ruleA(intervals);
  const B = ruleB(intervals, ms);
  const pairs = [];
  const truth = f.truths;
  const describe = (name, pair) => {
    const d = (pair[1].x0 + pair[1].x1) / 2 - (pair[0].x0 + pair[0].x1) / 2;
    const mid = (pair[0].x0 + pair[0].x1 + pair[1].x0 + pair[1].x1) / 4;
    return { name, pair: pair.map((p) => [p.x0, p.x1]), widths: pair.map((p) => p.w), d: +d.toFixed(1), mid: +mid.toFixed(1), dErrPct: truth ? +((100 * (d - truth.d)) / truth.d).toFixed(1) : null, midErrPx: truth ? +(mid - truth.mid).toFixed(1) : null };
  };
  pairs.push(describe("rule A", A[0].pair));
  if (B) pairs.push(describe("rule B", B.pair));
  for (const p of f.pairs ?? []) if (p.mode === "ref") pairs.push(describe(p.name, [{ x0: p.refCentrals[0], x1: p.refCentrals[1], w: p.refCentrals[1] - p.refCentrals[0] }, { x0: p.refCentrals[1], x1: p.refCentrals[2], w: p.refCentrals[2] - p.refCentrals[1] }]));

  let oracle = null;
  if (truth) {
    const widest = Math.max(...intervals.map((t) => t.w));
    const list = intervals.filter((t) => t.w >= 0.25 * widest);
    let bestScore = Infinity;
    for (let i = 0; i + 1 < list.length; i++) {
      const d2 = (list[i + 1].x0 + list[i + 1].x1) / 2 - (list[i].x0 + list[i].x1) / 2;
      const mid2 = (list[i].x0 + list[i].x1 + list[i + 1].x0 + list[i + 1].x1) / 4;
      const score = Math.abs(d2 - truth.d) / truth.d + Math.abs(mid2 - truth.mid) / 200;
      if (score < bestScore) { bestScore = score; oracle = { pair: [[list[i].x0, list[i].x1], [list[i + 1].x0, list[i + 1].x1]], widths: [list[i].w, list[i + 1].w], d: +d2.toFixed(1), mid: +mid2.toFixed(1), dErrPct: +((100 * (d2 - truth.d)) / truth.d).toFixed(1), midErrPx: +(mid2 - truth.mid).toFixed(1) }; }
    }
  }
  const frameOut = { oracle, W, H, intervals: intervals.map((t) => [t.x0, t.x1]), ruleA: { top: A.slice(0, 3).map((r) => ({ pair: r.pair.map((p) => [p.x0, p.x1]), score: +r.score.toFixed(0), widths: r.pair.map((p) => p.w) })) }, ruleB: B ? { xStar: +B.xStar.toFixed(1), contact: +B.contact.toFixed(1), pair: B.pair.map((p) => [p.x0, p.x1]) } : null, pairs, runs: {} };

  for (const p of pairs) {
    const d = p.d, mid = p.mid;
    // six predicted centres, x only
    const xs = XOFF.map((o) => mid + o * d);
    const anchors = xs.map((x) => enamelRun(x));
    const fit = robustQuad(xs, anchors.map((a) => a.y));
    const ys = xs.map((x) => fit.fit(x));
    const planes = [], teeth = [];
    for (let i = 0; i < 6; i++) {
      const Wpred = WFRAC[i] * d, side = 0.9 * Wpred;
      const x = xs[i], y = ys[i];
      const X0 = x - side / 2, X1 = x + side / 2, Y0 = y - side / 2, Y1 = y + side / 2;
      const negs = [];
      for (const dx of [-0.32, 0, 0.32]) {
        const nx = x + dx * Wpred;
        let ny = Y0 - 0.15 * Wpred;
        for (let yy = Y0 - 2; yy >= Y0 - 0.4 * Wpred; yy--) if (isGum(nx, yy)) { ny = yy; break; }
        negs.push([nx, ny]);
      }
      const coords = [X0 * sw / W, Y0 * sh / H, X1 * sw / W, Y1 * sh / H, ...negs.flatMap((q) => [q[0] * sw / W, q[1] * sh / H])];
      const o = await dec.run({
        image_embeddings: emb,
        point_coords: new ort.Tensor("float32", Float32Array.from(coords), [1, 5, 2]),
        point_labels: new ort.Tensor("float32", Float32Array.from([2, 3, 0, 0, 0]), [1, 5]),
        mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
        has_mask_input: new ort.Tensor("float32", Float32Array.from([0]), [1]),
        orig_im_size: new ort.Tensor("float32", Float32Array.from([oh, ow]), [2]),
      });
      const md = o.masks.data, m = new Uint8Array(ow * oh);
      let area = 0, x0 = ow, x1 = -1, y0 = oh, y1 = -1;
      for (let yy = 0; yy < oh; yy++) for (let xx = 0; xx < ow; xx++) if (md[yy * ow + xx] > 0) { m[yy * ow + xx] = 1; area++; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      planes.push(m);
      teeth.push({ kind: KIND[i], predicted: { x: Math.round(x), y: Math.round(y), w: Math.round(Wpred), anchorY: Math.round(anchors[i].y), box: [X0, Y0, X1, Y1].map(Math.round), negs: negs.map((q) => q.map(Math.round)) }, mask: area ? { x0: Math.round(x0 * sx), x1: Math.round((x1 + 1) * sx), y0: Math.round(y0 * sy), y1: Math.round((y1 + 1) * sy), w: Math.round((x1 - x0 + 1) * sx), h: Math.round((y1 - y0 + 1) * sy), cx: Math.round(((x0 + x1 + 1) / 2) * sx) } : null });
    }
    const b = [teeth[0].mask?.x0 ?? null];
    for (let i = 1; i < 6; i++) b.push(teeth[i].mask && teeth[i - 1].mask ? Math.round((teeth[i - 1].mask.x1 + teeth[i].mask.x0) / 2) : null);
    b.push(teeth[5].mask?.x1 ?? null);
    const widths = teeth.map((t) => t.mask?.w ?? null);
    const errs = spec.verified ? b.map((v, i) => (v == null ? null : v - spec.verified[i])) : null;
    frameOut.runs[p.name] = { teeth, boundaries: b, widthsPx: widths, errorsPx: errs, arch: { anchors: anchors.map((a) => Math.round(a.y)), fitted: ys.map((y) => Math.round(y)), residuals: fit.residuals, kept: fit.keep } };
    const tag = `${f.tag}-${p.name.replace(/[^a-z0-9]+/gi, "")}`;
    writeFileSync(`/tmp/chain2-${tag}.bin`, Buffer.concat(planes.map((q) => Buffer.from(q.buffer))));
    writeFileSync(`/tmp/chain2-${tag}.json`, JSON.stringify({ W, H, ow, oh, teeth }));
    console.log(`   run ${p.name.padEnd(22)} d ${p.d} mid ${p.mid} | anchors [${frameOut.runs[p.name].arch.anchors}] fit [${frameOut.runs[p.name].arch.fitted}] | widths [${widths}]` + (errs ? ` | errs [${errs}]` : ""));
  }
  out[f.tag] = frameOut;
  console.log(`\n== ${f.tag} ${W}x${H}  ${intervals.length} candidate intervals`);
  if (frameOut.oracle) console.log(`   oracle (best adjacent pair) ${JSON.stringify(frameOut.oracle.pair)} widths ${frameOut.oracle.widths} d ${frameOut.oracle.d} mid ${frameOut.oracle.mid} dErr ${frameOut.oracle.dErrPct}% midErr ${frameOut.oracle.midErrPx}`);
  console.log(`   rule A picks ${JSON.stringify(A[0].pair.map((q) => [q.x0, q.x1]))} widths ${A[0].pair.map((q) => q.w)}; top three ${JSON.stringify(frameOut.ruleA.top.map((r) => r.widths))}`);
  if (B) console.log(`   rule B midline at ${frameOut.ruleB.contact} (arc low point ${frameOut.ruleB.xStar}), pair ${JSON.stringify(frameOut.ruleB.pair)}`);
  for (const p of pairs) console.log(`   pair ${p.name.padEnd(22)} ${JSON.stringify(p.pair)} d ${p.d} mid ${p.mid}  dErr ${p.dErrPct}% midErr ${p.midErrPx} px`);
}
writeFileSync("/tmp/chain2-report.json", JSON.stringify(out, null, 1));
