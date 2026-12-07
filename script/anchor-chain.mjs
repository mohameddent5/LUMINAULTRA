/**
 * The end-to-end chain, with no marks from him anywhere: a central pair, four predicted teeth, six mode-C prompts,
 * six masks, six widths.
 *
 * The central pair comes from either
 *   page - the seven boundaries the page's own detector and width search printed for this frame (middle two intervals)
 *   ref  - the annotated central contacts (diagnostic only: it isolates the geometry question from the detection one)
 *
 * Arms differ only in where the four outer boxes go, never in how wide they are:
 *   arm1  published ratios: lateral centre at 1.36 d, canine at 2.008 d, both on the intercentral line
 *   arm1b same x, plus his template's arch height (laterals -0.053 d, canines -0.258 d)
 *   arm2  his template's x and y for all six
 *
 * d is the intercentral distance in px. Widths: central d, lateral 0.72 d, canine 0.576 d (0.80 of the lateral).
 * Boxes are square at 0.9 x width, centred on the predicted centre. Negatives: three points above the box top, snapped
 * up to the first gingiva-coloured pixel within 0.4 x width, else 0.15 x width above it.
 *
 * Usage: node script/anchor-chain.mjs spec.json
 */
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const enc = await ort.InferenceSession.create("client/public/models/mobilesam_encoder.onnx");
const dec = await ort.InferenceSession.create("client/public/models/mobilesam_decoder.onnx");
const SIDE = 1024, Q = 0.5;
const VERIFIED = spec.verified ?? null; // seven boundaries, left to right

const ARMS = {
  arm1: { x: [-0.5, 0.5, -1.36, 1.36, -2.008, 2.008], y: [0, 0, 0, 0, 0, 0] },
  arm1b: { x: [-0.5, 0.5, -1.36, 1.36, -2.008, 2.008], y: [0, 0, -0.053, -0.053, -0.258, -0.258] },
  arm2: { x: [-0.5, 0.5, -1.311, 1.292, -1.935, 1.877], y: [0, 0, -0.053, -0.145, -0.258, -0.366] },
};
const KIND = ["central L", "central R", "lateral L", "lateral R", "canine L", "canine R"];

function loadRGB(file, sw, sh) {
  return execSync(`python3 -c "from PIL import Image,ImageOps;import sys;im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB').resize((int(sys.argv[2]),int(sys.argv[3])),Image.BILINEAR);sys.stdout.buffer.write(im.tobytes())" "${file}" ${sw} ${sh}`, { maxBuffer: 1 << 28 });
}

const out = {};
for (const f of spec.frames) {
  const probe = JSON.parse(readFileSync(f.probe, "utf8"));
  const W = probe.w, H = probe.h;
  const ms = probe.maskSmall;
  // the enamel row in one column, from the page's own quarter-res enamel mask
  const enamelRun = (x) => {
    const cx = Math.round(x / ms.step);
    let best = [0, -1], run = -1;
    for (let y = 0; y < ms.h; y++) {
      const on = ms.data[y * ms.w + cx] > 0;
      if (on && run < 0) run = y;
      if ((!on || y === ms.h - 1) && run >= 0) {
        const end = on ? y : y - 1;
        if (end - run > best[1] - best[0]) best = [run, end];
        run = -1;
      }
    }
    return best[1] > best[0] ? [(best[0] + best[1]) / 2 * ms.step, (best[1] - best[0]) * ms.step] : [NaN, NaN];
  };

  let pair;
  if (f.pair === "page") {
    const six = probe.reply?.best;
    if (!six) { out[f.tag] = { refused: "the page's width search returned no arrangement for this frame" }; continue; }
    pair = { left: [six[2], six[3]], right: [six[3], six[4]], six };
  } else {
    pair = { left: [f.refCentrals[0], f.refCentrals[1]], right: [f.refCentrals[1], f.refCentrals[2]] };
  }
  const cxL = (pair.left[0] + pair.left[1]) / 2, cxR = (pair.right[0] + pair.right[1]) / 2;
  const d = cxR - cxL, mid = (cxL + cxR) / 2;
  const [ycL] = enamelRun(cxL), [ycR] = enamelRun(cxR);
  const yMid = (ycL + ycR) / 2;
  const k = d / 8.13;

  const sc = SIDE / Math.max(W, H);
  const sw = Math.round(W * sc), sh = Math.round(H * sc);
  const raw = loadRGB(f.file, sw, sh);
  let sat = 0;
  for (let i = 0; i < sw * sh; i++) if (raw[i * 3] >= 245 && raw[i * 3 + 1] >= 245 && raw[i * 3 + 2] >= 245) sat++;
  const gain = sat / (sw * sh) > 0.12 ? 0.65 : 1;
  const img = new Float32Array(sw * sh * 3);
  for (let i = 0; i < sw * sh * 3; i++) img[i] = raw[i] * gain;
  const emb = (await enc.run({ input_image: new ort.Tensor("float32", img, [sh, sw, 3]) })).image_embeddings;
  const ow = Math.round(sw * Q), oh = Math.round(sh * Q);
  const sx = W / ow, sy = H / oh;
  const full = loadRGB(f.file, W, H);
  const isGum = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 3; const r = full[i], g = full[i + 1], b = full[i + 2]; return r - g > 18 && r > 85 && r - b > 12; };

  const frameOut = { W, H, d: +d.toFixed(1), midPx: +mid.toFixed(1), yMid: +yMid.toFixed(1), k: +k.toFixed(2), pair, arms: {} };
  for (const [armName, arm] of Object.entries(ARMS)) {
    const planes = [], teeth = [];
    for (let i = 0; i < 6; i++) {
      const Wpred = i < 2 ? d : KIND[i].startsWith("lateral") ? 0.72 * d : 0.576 * d;
      const x = mid + arm.x[i] * d, y = yMid + arm.y[i] * d;
      const side = 0.9 * Wpred;
      const X0 = x - side / 2, X1 = x + side / 2, Y0 = y - side / 2, Y1 = y + side / 2;
      const negs = [];
      for (const dx of [-0.32, 0, 0.32]) {
        const nx = x + dx * Wpred;
        let ny = Y0 - 0.15 * Wpred;
        for (let yy = Y0 - 2; yy >= Y0 - 0.4 * Wpred; yy--) if (isGum(nx, yy)) { ny = yy; break; }
        negs.push([nx, ny]);
      }
      const coords = [X0 * sw / W, Y0 * sh / H, X1 * sw / W, Y1 * sh / H, ...negs.flatMap((p) => [p[0] * sw / W, p[1] * sh / H])];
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
      teeth.push({
        kind: KIND[i], predicted: { x: Math.round(x), y: Math.round(y), w: Math.round(Wpred), box: [X0, Y0, X1, Y1].map(Math.round), negs: negs.map((p) => p.map(Math.round)) },
        mask: area ? { x0: Math.round(x0 * sx), x1: Math.round((x1 + 1) * sx), y0: Math.round(y0 * sy), y1: Math.round((y1 + 1) * sy), w: Math.round((x1 - x0 + 1) * sx), h: Math.round((y1 - y0 + 1) * sy), cx: Math.round(((x0 + x1 + 1) / 2) * sx), iou: +o.iou_predictions.data[0].toFixed(3) } : null,
      });
    }
    const ordered = [teeth[4], teeth[2], teeth[0], teeth[1], teeth[3], teeth[5]];
    const b = [];
    for (let i = 0; i < 6; i++) {
      if (i === 0) b.push(ordered[0].mask?.x0 ?? null);
      else b.push(ordered[i].mask && ordered[i - 1].mask ? Math.round((ordered[i - 1].mask.x1 + ordered[i].mask.x0) / 2) : null);
    }
    b.push(ordered[5].mask?.x1 ?? null);
    const widths = ordered.map((t) => t.mask?.w ?? null);
    const errs = VERIFIED ? b.map((v, i) => (v == null ? null : v - VERIFIED[i])) : null;
    frameOut.arms[armName] = { teeth: ordered, boundaries: b, widthsPx: widths, widthsMm: widths.map((w) => (w == null ? null : +(w / k).toFixed(2))), errorsPx: errs, errorsMm: errs ? errs.map((e) => (e == null ? null : +(e / k).toFixed(2))) : null };
    writeFileSync(`/tmp/chain-${f.tag}-${armName}.bin`, Buffer.concat(planes.map((p) => Buffer.from(p.buffer))));
    writeFileSync(`/tmp/chain-${f.tag}-${armName}.json`, JSON.stringify({ W, H, ow, oh, order: ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"], teeth: ordered }));
  }
  out[f.tag] = frameOut;
  console.log(`\n== ${f.tag} ${W}x${H} pair=${f.pair} d=${frameOut.d} mid=${frameOut.midPx} yMid=${frameOut.yMid} k=${frameOut.k}`);
  for (const [armName, a] of Object.entries(frameOut.arms)) {
    console.log(`   ${armName.padEnd(6)} widths px [${a.widthsPx.join(",")}] mm [${a.widthsMm.join(",")}]`);
    console.log(`          boundaries [${a.boundaries.join(",")}]` + (a.errorsPx ? ` errors px [${a.errorsPx.join(",")}]` : ""));
  }
}
writeFileSync("/tmp/chain-report.json", JSON.stringify(out, null, 1));
