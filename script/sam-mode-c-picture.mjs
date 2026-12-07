/**
 * Render the best-mode picture: MODE C, a box at 0.9 x expected crown width (square) centred on his mark,
 * plus three negatives in the gingiva, one mask per tooth, drawn over the frame.
 *
 * Also draws the box prompt (dashed), the three negatives (crosses) and his stroke box (white) so the picture shows
 * what was asked and what came back.
 */
import ort from "onnxruntime-node";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const marks = JSON.parse(readFileSync("/downloads/his-marks-036457b4.json", "utf8"));
const tpl = JSON.parse(readFileSync("/downloads/prompt-template-1c0bb0f5.json", "utf8")).frames;
const enc = await ort.InferenceSession.create("client/public/models/mobilesam_encoder.onnx");
const dec = await ort.InferenceSession.create("client/public/models/mobilesam_decoder.onnx");
const SIDE = 1024, Q = 0.5;
const MM = { canine: 4.91, lateral: 5.91, central: 8.13 };
const ORDER = ["canine", "lateral", "central", "central", "lateral", "canine"];
const COLS = ["255,80,80", "80,200,120", "80,140,255", "255,200,60", "200,100,255", "60,220,220"];

function loadRGB(file, sw, sh) {
  return execSync(`python3 -c "from PIL import Image,ImageOps;import sys;im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB').resize((int(sys.argv[2]),int(sys.argv[3])),Image.BILINEAR);sys.stdout.buffer.write(im.tobytes())" "${file}" ${sw} ${sh}`, { maxBuffer: 1 << 28 });
}

const summary = {};
for (const [name, info] of Object.entries(marks)) {
  const file = `/downloads/${name}`;
  const W = info.width, H = info.height;
  const ppm = tpl[name].intercentral_px / MM.central;
  const sc = SIDE / Math.max(W, H);
  const sw = Math.round(W * sc), sh = Math.round(H * sc);
  const raw = loadRGB(file, sw, sh);
  let sat = 0;
  for (let i = 0; i < sw * sh; i++) if (raw[i * 3] >= 245 && raw[i * 3 + 1] >= 245 && raw[i * 3 + 2] >= 245) sat++;
  const gain = sat / (sw * sh) > 0.12 ? 0.65 : 1;
  const img = new Float32Array(sw * sh * 3);
  for (let i = 0; i < sw * sh * 3; i++) img[i] = raw[i] * gain;
  const emb = (await enc.run({ input_image: new ort.Tensor("float32", img, [sh, sw, 3]) })).image_embeddings;
  const ow = Math.round(sw * Q), oh = Math.round(sh * Q);
  const sx = W / ow, sy = H / oh;
  const full = loadRGB(file, W, H);
  const isGum = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 3; const r = full[i], g = full[i + 1], b = full[i + 2]; return r - g > 18 && r > 85 && r - b > 12; };

  const planes = [], rows = [];
  for (let k = 0; k < info.strokes.length; k++) {
    const s = info.strokes[k], kind = ORDER[k];
    const [bx, by, bw, bh] = s.box;
    const Wexp = MM[kind] * ppm;
    const negs = [];
    for (const dx of [-0.32, 0, 0.32]) {
      const nx = bx + bw / 2 + dx * Wexp;
      let ny = by - 20;
      for (let y = by - 3; y >= by - 45; y--) if (isGum(nx, y)) { ny = y; break; }
      negs.push([nx, ny]);
    }
    const bwid = Wexp * 0.9, bhei = bwid;
    const X0 = s.cx - bwid / 2, X1 = s.cx + bwid / 2, Y0 = s.cy - bhei / 2, Y1 = s.cy + bhei / 2;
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
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) if (md[y * ow + x] > 0) { m[y * ow + x] = 1; area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    planes.push(m);
    rows.push({ index: k + 1, kind, boxPrompt: [X0, Y0, X1, Y1].map(Math.round), negs: negs.map((p) => p.map(Math.round)), strokeBox: s.box, iou: +o.iou_predictions.data[0].toFixed(3), maskBox: [Math.round(x0 * sx), Math.round(y0 * sy), Math.round((x1 + 1) * sx), Math.round((y1 + 1) * sy)] });
  }
  writeFileSync(`/tmp/modeC-${name}.bin`, Buffer.concat(planes.map((p) => Buffer.from(p.buffer))));
  writeFileSync(`/tmp/modeC-${name}.json`, JSON.stringify({ W, H, ow, oh, rows }));
  summary[name] = rows;
  console.log(name, rows.map((r) => `t${r.index} ${r.kind} mask ${r.maskBox[2] - r.maskBox[0]}x${r.maskBox[3] - r.maskBox[1]}`).join("  "));
}
writeFileSync("/tmp/modeC-report.json", JSON.stringify(summary, null, 1));
