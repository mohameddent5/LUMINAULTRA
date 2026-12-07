/**
 * The central pair from masks, not from the page's intervals.
 *
 * Proposals: mode C boxes (square, three negatives in the gingiva) swept across the visible enamel row at five tooth
 * scales, deduped by IoU. Selection: the adjacent pair of masks scored on how wide the two are relative to the rest,
 * how similar to each other, how long and straight the contact between them is, and how symmetric they sit about the
 * lowest point of the incisal arc.
 *
 * Usage: node script/pair-from-masks.mjs spec.json
 */
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const enc = await ort.InferenceSession.create("client/public/models/mobilesam_encoder.onnx");
const dec = await ort.InferenceSession.create("client/public/models/mobilesam_decoder.onnx");
const SIDE = 1024, Q = 0.5;
const SCALES = [0.075, 0.095, 0.115, 0.135, 0.155];

function loadRGB(file, sw, sh) {
  return execSync(`python3 -c "from PIL import Image,ImageOps;import sys;im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB').resize((int(sys.argv[2]),int(sys.argv[3])),Image.BILINEAR);sys.stdout.buffer.write(im.tobytes())" "${file}" ${sw} ${sh}`, { maxBuffer: 1 << 28 });
}

const out = {};
for (const f of spec.frames) {
  const probe = JSON.parse(readFileSync(f.probe, "utf8"));
  const W = probe.w, H = probe.h, ms = probe.maskSmall;
  // the crown row: per-column longest enamel run, then the median centre and median height of the runs that look
  // like a crown (the page's own row band is unusable on some frames, so this reads the mask column by column)
  const cols = [];
  for (let x = 0; x < ms.w; x++) {
    let run = -1, best = [0, -1];
    for (let y = 0; y < ms.h; y++) {
      const on = ms.data[y * ms.w + x] > 0;
      if (on && run < 0) run = y;
      if ((!on || y === ms.h - 1) && run >= 0) { const end = on ? y : y - 1; if (end - run > best[1] - best[0]) best = [run, end]; run = -1; }
    }
    if (best[1] > best[0]) cols.push({ x: x * ms.step, y: (best[0] + best[1]) / 2 * ms.step, h: (best[1] - best[0]) * ms.step });
  }
  const med = (v) => { const s2 = [...v].sort((a, b) => a - b); return s2[Math.floor(s2.length / 2)]; };
  const plausible = cols.filter((c) => c.h > 0.03 * H && c.h < 0.4 * H);
  const tall = [...plausible].sort((a, b) => b.h - a.h).slice(0, Math.max(6, Math.round(0.25 * plausible.length)));
  const yMid = med(tall.map((c) => c.y));
  const crownH = med(tall.map((c) => c.h));
  const nearRow = plausible.filter((c) => Math.abs(c.y - yMid) < 0.6 * crownH);
  const xMin = Math.min(...nearRow.map((c) => c.x));
  const xMax = Math.max(...nearRow.map((c) => c.x));
  const lowXs = nearRow.filter((c) => c.y > yMid + 0.25 * crownH).map((c) => c.x);
  const xStar = lowXs.length ? lowXs.reduce((s2, v) => s2 + v, 0) / lowXs.length : (xMin + xMax) / 2;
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

  const masks = [];
  let proposals = 0;
  for (const s of SCALES) {
    const w = s * W, step = 0.4 * w;
    for (let x = xMin + w / 2; x <= xMax - w / 2; x += step) {
      const X0 = x - w / 2, X1 = x + w / 2, Y0 = yMid - w / 2, Y1 = yMid + w / 2;
      const negs = [];
      for (const dx of [-0.32, 0, 0.32]) {
        const nx = x + dx * w;
        let ny = Y0 - 0.15 * w;
        for (let yy = Y0 - 2; yy >= Y0 - 0.4 * w; yy--) if (isGum(nx, yy)) { ny = yy; break; }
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
      proposals++;
      const md = o.masks.data, m = new Uint8Array(ow * oh);
      let area = 0, x0 = ow, x1 = -1, yy0 = oh, yy1 = -1;
      for (let yy = 0; yy < oh; yy++) for (let xx = 0; xx < ow; xx++) if (md[yy * ow + xx] > 0) { m[yy * ow + xx] = 1; area++; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < yy0) yy0 = yy; if (yy > yy1) yy1 = yy; }
      if (!area) continue;
      const box = [x0 * sx, yy0 * sy, (x1 + 1) * sx, (yy1 + 1) * sy];
      const bw = box[2] - box[0], bh = box[3] - box[1];
      // plausibility: a crown, not a sliver and not the whole frame
      if (bw < 0.3 * w || bw > 2.0 * w || bh < 0.3 * w || bh > 2.4 * w) continue;
      if (area / (ow * oh) > 0.3) continue;
      masks.push({ m, box, w: bw, h: bh, cx: (box[0] + box[2]) / 2, cy: (box[1] + box[3]) / 2, area, scale: w });
    }
  }
  // dedupe by IoU, keeping the larger
  masks.sort((a, b) => b.area - a.area);
  const kept = [];
  for (const c of masks) {
    let dup = false;
    for (const k of kept) {
      if (c.box[0] > k.box[2] || c.box[2] < k.box[0] || c.box[1] > k.box[3] || c.box[3] < k.box[1]) continue;
      let inter = 0;
      for (let i = 0; i < ow * oh; i += 2) if (c.m[i] && k.m[i]) inter++;
      if ((2 * inter) / (c.area + k.area - 2 * inter) > 0.45) { dup = true; break; }
    }
    if (!dup) kept.push(c);
  }
  kept.sort((a, b) => a.cx - b.cx);

  // contact between two masks: rows where both exist and their facing edges are close
  const contact = (a, b) => {
    const rows = [];
    for (let y = Math.max(a.box[1], b.box[1]); y < Math.min(a.box[3], b.box[3]); y++) {
      const yy = Math.round(y / sy);
      if (yy < 0 || yy >= oh) continue;
      let ax = -1, bx = -1;
      for (let xx = ow - 1; xx >= 0; xx--) if (a.m[yy * ow + xx]) { ax = xx; break; }
      for (let xx = 0; xx < ow; xx++) if (b.m[yy * ow + xx]) { bx = xx; break; }
      if (ax >= 0 && bx >= 0) rows.push([y, (bx - ax) * sx]);
    }
    if (!rows.length) return { len: 0, gap: Infinity, straight: 0 };
    const gaps = rows.map((r) => r[1]);
    const mean = gaps.reduce((s, v) => s + v, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((s, v) => s + (v - mean) ** 2, 0) / gaps.length);
    return { len: rows.length, gap: mean, straight: sd };
  };

  const maxW = Math.max(...kept.map((k) => k.w));
  const pairs = [];
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
    const a = kept[i], b = kept[j];
    // neighbouring teeth only: centres about one tooth apart
    const dxc = b.cx - a.cx;
    if (dxc < 0.5 * Math.min(a.w, b.w) || dxc > 1.7 * Math.max(a.w, b.w)) continue;
    const c = contact(a, b);
    const minW = Math.min(a.w, b.w), maxPair = Math.max(a.w, b.w);
    const sWidth = minW / maxW;
    const sSim = 1 - Math.abs(a.w - b.w) / (a.w + b.w);
    const sContact = Math.max(0, 1 - Math.abs(c.gap) / (0.4 * minW)) * (c.len > 0 ? Math.min(1, c.len / (0.6 * Math.min(a.h, b.h))) : 0);
    const mid = (a.cx + b.cx) / 2;
    const sSym = Math.exp(-Math.abs(mid - xStar) / (0.75 * maxPair));
    // the shared contact's own x, in frame coordinates: halfway between a's right edge and b's left edge
    const contactX = ((a.cx + a.w / 2) + (b.cx - b.w / 2)) / 2;
    pairs.push({ a, b, c, mid, contactX, d: b.cx - a.cx, score: sWidth * sWidth * sSim * (0.2 + 0.8 * sContact) * (0.2 + 0.8 * sSym), parts: { sWidth: +sWidth.toFixed(2), sSim: +sSim.toFixed(2), sContact: +sContact.toFixed(2), sSym: +sSym.toFixed(2) } });
  }
  pairs.sort((p, q) => q.score - p.score);
  // RULE C, the principled one: the midline is the most protruding point of the incisal boundary, so take the pair whose
  // shared contact contains it. No weights, no thresholds.
  const ruleC = [...pairs].sort((p, q) => Math.abs(p.contactX - xStar) - Math.abs(q.contactX - xStar))[0] ?? null;
  const truth = f.truths ?? null;
  const fmt = (p) => ({ d: +p.d.toFixed(1), mid: +p.mid.toFixed(1), widths: [Math.round(p.a.w), Math.round(p.b.w)], score: +p.score.toFixed(3), parts: p.parts, dErrPct: truth ? +((100 * (p.d - truth.d)) / truth.d).toFixed(1) : null, midErrPx: truth ? +(p.mid - truth.mid).toFixed(1) : null });
  // oracle: the adjacent pair closest to the truth, to show whether the masks contain the centrals at all
  let oracle = null;
  if (truth) {
    let best = Infinity;
    for (const p of pairs) {
      const s = Math.abs(p.d - truth.d) / truth.d + Math.abs(p.mid - truth.mid) / 200;
      if (s < best) { best = s; oracle = fmt(p); }
    }
  }
  out[f.tag] = { W, H, row: Math.round(yMid), crownH: Math.round(crownH), xRange: [Math.round(xMin), Math.round(xMax)], xStar: Math.round(xStar), proposals, masks: kept.length, pick: pairs[0] ? fmt(pairs[0]) : null, ruleC: ruleC ? { ...fmt(ruleC), contactX: Math.round(ruleC.contactX), xStar: Math.round(xStar) } : null, top: pairs.slice(0, 4).map(fmt), oracle };
  console.log(`\n== ${f.tag} ${W}x${H} row ${Math.round(yMid)} crownH ${Math.round(crownH)} x ${out[f.tag].xRange} xStar ${out[f.tag].xStar} | ${proposals} proposals -> ${kept.length} masks`);
  if (out[f.tag].ruleC) { const r = out[f.tag].ruleC; console.log(`   ruleC d ${r.d} mid ${r.mid} widths ${r.widths} contact ${r.contactX} vs xStar ${r.xStar}` + (truth ? ` | dErr ${r.dErrPct}% midErr ${r.midErrPx}` : "")); }
  if (out[f.tag].pick) console.log(`   pick  d ${out[f.tag].pick.d} mid ${out[f.tag].pick.mid} widths ${out[f.tag].pick.widths} score ${out[f.tag].pick.score} ${JSON.stringify(out[f.tag].pick.parts)}` + (truth ? ` | dErr ${out[f.tag].pick.dErrPct}% midErr ${out[f.tag].pick.midErrPx}` : ""));
  if (oracle) console.log(`   oracle d ${oracle.d} mid ${oracle.mid} widths ${oracle.widths} | dErr ${oracle.dErrPct}% midErr ${oracle.midErrPx}`);
}
writeFileSync("/tmp/pair-report.json", JSON.stringify(out, null, 1));
