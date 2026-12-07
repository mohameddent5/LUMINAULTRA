/**
 * Run the page's MobileSAM path with one positive point per tooth, from a marks file, and report the masks.
 *
 * Usage: node script/sam-per-mark.mjs <marks.json>   (marks: { "<file>.jpg": { width, height, strokes: [{cx,cy,...}] } })
 *
 * This is a headless port of the page's own preprocessing in client/src/lib/samTeeth.ts - 1024 on the long side, the
 * exposure guard, the encoder input, the decoder's point/mask inputs, half-size masks - so that a mask measured here is
 * the mask the page would get from the same prompt. What it does NOT include is the page's gates and IoU dedupe, so
 * these are the raw masks before the app judges them.
 *
 * Needs onnxruntime-node, which is in node_modules from an earlier measurement and is not a project dependency.
 */
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const marksPath = process.argv[2];
if (!marksPath) { console.error("usage: node script/sam-per-mark.mjs marks.json"); process.exit(2); }
const marks = JSON.parse(readFileSync(marksPath, "utf8"));
const enc = await ort.InferenceSession.create("client/public/models/mobilesam_encoder.onnx");
const dec = await ort.InferenceSession.create("client/public/models/mobilesam_decoder.onnx");
const SIDE = 1024;

function loadRGB(file, sw, sh) {
  const raw = execSync(`python3 -c "from PIL import Image;import sys;im=Image.open(sys.argv[1]).convert('RGB').resize((int(sys.argv[2]),int(sys.argv[3])),Image.BILINEAR);sys.stdout.buffer.write(im.tobytes())" "${file}" ${sw} ${sh}`, { maxBuffer: 1 << 28 });
  return raw;
}

const report = {};
for (const [name, info] of Object.entries(marks)) {
  const file = `/downloads/${name}`;
  const W = info.width, H = info.height;
  const sc = SIDE / Math.max(W, H);
  const sw = Math.round(W * sc), sh = Math.round(H * sc);
  const raw = loadRGB(file, sw, sh);
  // the page's exposure guard: if more than 12 per cent of the crop is near-white, darken it by 0.65
  let sat = 0;
  for (let i = 0; i < sw * sh; i++) if (raw[i * 3] >= 245 && raw[i * 3 + 1] >= 245 && raw[i * 3 + 2] >= 245) sat++;
  const frac = sat / (sw * sh);
  const gain = frac > 0.12 ? 0.65 : 1;
  const img = new Float32Array(sw * sh * 3);
  for (let i = 0; i < sw * sh * 3; i++) img[i] = raw[i] * gain;
  const emb = (await enc.run({ input_image: new ort.Tensor("float32", img, [sh, sw, 3]) })).image_embeddings;
  const Q = 0.5;
  const ow = Math.round(sw * Q), oh = Math.round(sh * Q);
  const planes = [];
  const rows = [];
  for (const s of info.strokes) {
    const fx = s.cx / W, fy = s.cy / H;
    const out = await dec.run({
      image_embeddings: emb,
      point_coords: new ort.Tensor("float32", Float32Array.from([fx * sw, fy * sh]), [1, 1, 2]),
      point_labels: new ort.Tensor("float32", Float32Array.from([1]), [1, 1]),
      mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
      has_mask_input: new ort.Tensor("float32", Float32Array.from([0]), [1]),
      orig_im_size: new ort.Tensor("float32", Float32Array.from([oh, ow]), [2]),
    });
    const md = out.masks.data;
    const iou = out.iou_predictions.data[0];
    const m = new Uint8Array(ow * oh);
    let area = 0, x0 = ow, x1 = -1, y0 = oh, y1 = -1;
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
      if (md[y * ow + x] > 0) { m[y * ow + x] = 1; area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    planes.push(m);
    const sx = W / ow, sy = H / oh;
    rows.push({
      prompt: [Math.round(s.cx), Math.round(s.cy)],
      areaPx: area,
      iou: +iou.toFixed(3),
      boxImg: area ? [Math.round(x0 * sx), Math.round(y0 * sy), Math.round((x1 + 1) * sx), Math.round((y1 + 1) * sy)] : null,
      widthImg: area ? Math.round((x1 - x0 + 1) * sx) : 0,
      heightImg: area ? Math.round((y1 - y0 + 1) * sy) : 0,
      areaShare: +(area / (ow * oh)).toFixed(4),
    });
  }
  const bin = Buffer.concat(planes.map((p) => Buffer.from(p.buffer)));
  writeFileSync(`/tmp/masks-${name}.bin`, bin);
  writeFileSync(`/tmp/masks-${name}.json`, JSON.stringify({ name, W, H, sw, sh, ow, oh, exposureGain: gain, clippedShare: +frac.toFixed(3), rows }));
  report[name] = { W, H, sw, sh, ow, oh, gain, rows };
  console.log(`\n== ${name}  ${W}x${H} -> encoder ${sw}x${sh}, masks ${ow}x${oh}, exposure gain ${gain}`);
  rows.forEach((r, i) => console.log(`   prompt ${i + 1} at ${r.prompt.join(",")}  iou ${r.iou}  box ${r.boxImg ? r.boxImg.join(",") : "-"}  ${r.widthImg}x${r.heightImg} px  area share ${r.areaShare}`));
}
writeFileSync("/tmp/his-marks-report.json", JSON.stringify(report, null, 1));
