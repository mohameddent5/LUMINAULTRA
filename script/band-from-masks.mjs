/**
 * The central pair from masks, not from the page's intervals.
 *
 * The band from masks, by arrangement rather than by colour. Mode C proposals are swept as before and deduped by IoU;
 * then the row of crowns is taken as the largest set of masks that sit side by side with small gaps and similar heights,
 * every comparison against the frame's own distribution. The union of that run is the tooth band. A colour test at the
 * mask centre is printed as a cross-check but does not decide anything.
 *
 * Usage: node script/pair-from-masks.mjs spec.json
  * Status: NOT converged. The rule runs and the sweep is the same one the pair search uses, but the longest run it finds
 * is 2 to 6 masks, so the band comes out a fraction of the row (image-6314925c run 2 of 27 similar masks, new1 run 2 of
 * 20, image-1e006c25 run 6 but its band sits left of the teeth). The join test is not the problem: the proposal sweep is
 * too sparse at the scales that matter, so neighbouring crowns are often not both proposed. Next step is a denser sweep
 * (smaller step, more scales), not another rule.
*/
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const enc = await ort.InferenceSession.create("client/public/models/mobilesam_encoder.onnx");
const dec = await ort.InferenceSession.create("client/public/models/mobilesam_decoder.onnx");
const SIDE = 1024, Q = 0.5;
const SCALES = [0.06, 0.08, 0.10, 0.12, 0.14, 0.16];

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
  // Seeds from the enamel read's own column centres: a proposal inside every crown by construction, with the scale taken
  // from that column's enamel height rather than from a ladder of frame fractions.
  const seedCols = [];
  {
    const msx = probe.maskSmall;
    for (let c = 0; c < msx.w; c++) {
      let run = -1, best = [0, -1];
      for (let y2 = 0; y2 < msx.h; y2++) {
        const on = msx.data[y2 * msx.w + c] > 0;
        if (on && run < 0) run = y2;
        if ((!on || y2 === msx.h - 1) && run >= 0) { const e = on ? y2 : y2 - 1; if (e - run > best[1] - best[0]) best = [run, e]; run = -1; }
      }
      if (best[1] > best[0]) seedCols.push({ x: c * msx.step, y: (best[0] + best[1]) / 2 * msx.step, h: (best[1] - best[0]) * msx.step });
    }
  }
  const rowSeeds = seedCols.filter((c) => Math.abs(c.y - yMid) < 0.5 * crownH && c.h > 0.3 * crownH && c.h < 1.8 * crownH);
  const seeds = [];
  {
    let lastX = -1e9;
    for (const c of rowSeeds) {
      const side = 0.95 * c.h;
      if (c.x - lastX < 0.35 * side) continue;
      seeds.push({ x: c.x, y: c.y, w: side });
      lastX = c.x;
    }
  }
  // Union, not a choice: a sparse uniform ladder at 0.6 of a mask width fills in wherever the enamel read gives nothing,
  // and the containment dedup cleans up the overlap, so extra proposals cost little and cannot drop a crown.
  {
    const side = crownH, step = 0.6 * side;
    for (let x = xMin + side / 2; x <= xMax - side / 2; x += step) seeds.push({ x, y: yMid, w: side });
  }
  for (const seed of seeds) {
    const w = seed.w, x = seed.x, ySeed = seed.y;
    {
      const X0 = x - w / 2, X1 = x + w / 2, Y0 = ySeed - w / 2, Y1 = ySeed + w / 2;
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
  // Containment, applied both ways. A mask that largely contains two or more others is a merged blob, not a crown, and
  // is dropped; among the survivors a mask is dropped only when most of it sits inside another. Two adjacent crowns that
  // are both correct overlap a few pixels at the contact and neither contains the other.
  const frac = (a, b) => {
    if (a.box[0] > b.box[2] || a.box[2] < b.box[0] || a.box[1] > b.box[3] || a.box[3] < b.box[1]) return 0;
    let inter = 0;
    for (let i = 0; i < ow * oh; i += 2) if (a.m[i] && b.m[i]) inter++;
    return (2 * inter) / Math.max(1, a.area);
  };
  const containedCount = masks.map((m, i) => masks.reduce((s2, o, j) => (i === j ? s2 : s2 + (frac(o, m) > 0.85 ? 1 : 0)), 0));
  const survivors = masks.filter((m, i) => containedCount[i] < 2);
  const kept = [];
  for (const c of survivors) {
    let dup = false;
    for (const k of kept) if (frac(c, k) > 0.85) { dup = true; break; }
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

  // ---- the band, by arrangement -------------------------------------------------------------
  const heights = kept.map((k) => k.h).sort((a, b) => a - b);
  const modalH = heights[Math.floor(heights.length / 2)];
  const similar = kept.filter((k) => k.h >= 0.6 * modalH && k.h <= 1.6 * modalH);
  similar.sort((a, b) => a.cx - b.cx);
  const gapTo = (a, b) => (b.cx - b.w / 2) - (a.cx + a.w / 2);
  let bestRun = [], cur = [];
  for (let i = 0; i < similar.length; i++) {
    if (!cur.length) { cur = [similar[i]]; continue; }
    const a = cur[cur.length - 1], b = similar[i];
    // neighbours: centres about one tooth apart, measured against the frame's own modal width
    const dc = b.cx - a.cx;
    if (dc > 0.45 * Math.min(a.w, b.w) && dc < 1.45 * Math.max(a.w, b.w)) cur.push(b);
    else { if (cur.length > bestRun.length) bestRun = cur; cur = [b]; }
  }
  if (cur.length > bestRun.length) bestRun = cur;
  if (!bestRun.length) { console.log(`== ${f.tag}: no run of similar masks`); continue; }
  const bx0 = Math.min(...bestRun.map((k) => k.box[0])), bx1 = Math.max(...bestRun.map((k) => k.box[2]));
  const by0 = Math.min(...bestRun.map((k) => k.box[1])), by1 = Math.max(...bestRun.map((k) => k.box[3]));
  // union, and the inferior boundary per column from the union
  const uni = new Uint8Array(ow * oh);
  for (const k of bestRun) for (let i = 0; i < ow * oh; i++) if (k.m[i]) uni[i] = 1;
  const pts = [];
  for (let x = Math.round(bx0 / sx); x < Math.round(bx1 / sx); x++) {
    let last = -1;
    for (let y = oh - 1; y >= 0; y--) if (uni[y * ow + x]) { last = y; break; }
    if (last >= 0) pts.push([x * sx, last * sy]);
  }
  let slopeDeg = null;
  if (pts.length > 20) {
    const mx = pts.reduce((s2, p) => s2 + p[0], 0) / pts.length, my = pts.reduce((s2, p) => s2 + p[1], 0) / pts.length;
    let num = 0, den = 0;
    for (const p of pts) { num += (p[0] - mx) * (p[1] - my); den += (p[0] - mx) ** 2; }
    slopeDeg = +(Math.atan(den ? num / den : 0) * 180 / Math.PI).toFixed(1);
  }
  // colour cross-check at each mask centre: saturation and R-G at full resolution
  const colour = bestRun.map((k) => {
    const X = Math.round(k.cx), Y = Math.round(k.cy), i = (Y * W + X) * 3;
    const r = full[i], g = full[i + 1], b = full[i + 2], v = Math.max(r, g, b), mn = Math.min(r, g, b);
    return { S: Math.round(((v - mn) / Math.max(v, 1)) * 255), rg: r - g };
  });
  const out1 = { tag: f.tag, W, H, modalH: Math.round(modalH), masks: kept.length, similar: similar.length, run: bestRun.length,
    band: [Math.round(bx0), Math.round(bx1), Math.round(by0), Math.round(by1)], bandW: Math.round(bx1 - bx0), bandH: Math.round(by1 - by0),
    centralPx: Math.round((bx1 - bx0) / bestRun.length), slopeDeg, colour };
  out[f.tag] = out1;
  console.log(`\n== ${f.tag} ${W}x${H} | ${proposals} proposals -> ${kept.length} masks, ${similar.length} similar, run ${bestRun.length}`);
  console.log(`   band x ${out1.band[0]}-${out1.band[1]} y ${out1.band[2]}-${out1.band[3]} w ${out1.bandW} h ${out1.bandH} central ~${out1.centralPx} px slope ${slopeDeg}`);
  console.log(`   colour at centres S/R-G: ${colour.map((c) => c.S + "/" + c.rg).join(" ")}`);
  // Sufficiency, not a made-up threshold: a six-tooth row needs six adjacent crowns. If the longest run is shorter than
  // that, the chain refuses and names the stage that came up short instead of printing a number off a partial row.
  const NEED = 6;
  const verdict = bestRun.length >= NEED
    ? `MEASURE (run ${bestRun.length} of ${NEED})`
    : `REFUSE (band stage: ${bestRun.length} adjacent crowns of the ${NEED} the row needs, from ${kept.length} masks)`;
  out1.verdict = verdict;
  console.log(`   verdict: ${verdict}`);
}
writeFileSync("/tmp/band-from-masks.json", JSON.stringify(out, null, 1));
