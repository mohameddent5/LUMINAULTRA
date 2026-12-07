/**
 * Constrain the page's MobileSAM prompt three ways and measure what the masks do.
 *
 * MODE A: box only (labels 2,3), centred on his mark, width = s * expected crown width, height = f * box width,
 *         s in 0.7/0.9/1.1/1.3, f in 1.0/1.4.
 * MODE B: his mark as the positive point plus three negative points in the gingiva above the crown.
 * MODE C: the same box as A plus the same three negatives.
 *
 * Reference: point only (what was run last time). Ground truth proxy: his stroke bounding boxes.
 * Expected crown widths come from the papers (central 8.13, lateral 5.91, canine 4.91 mm) with px/mm from the
 * frame's intercentral distance (template file), since the two central marks are 8.13 mm apart.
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

function loadRGB(file, sw, sh) {
  return execSync(`python3 -c "from PIL import Image,ImageOps;import sys;im=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB').resize((int(sys.argv[2]),int(sys.argv[3])),Image.BILINEAR);sys.stdout.buffer.write(im.tobytes())" "${file}" ${sw} ${sh}`, { maxBuffer: 1 << 28 });
}

const out = { frames: {} };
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

  // full-res RGB for finding gingiva pixels
  const full = loadRGB(file, W, H);
  const px = (x, y) => { const i = (Math.round(y) * W + Math.round(x)) * 3; return [full[i], full[i + 1], full[i + 2]]; };
  const isGum = (x, y) => { const [r, g, b] = px(x, y); return r - g > 18 && r > 85 && r - b > 12; };

  async function run(coords, labels) {
    const o = await dec.run({
      image_embeddings: emb,
      point_coords: new ort.Tensor("float32", Float32Array.from(coords), [1, coords.length / 2, 2]),
      point_labels: new ort.Tensor("float32", Float32Array.from(labels), [1, labels.length]),
      mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
      has_mask_input: new ort.Tensor("float32", Float32Array.from([0]), [1]),
      orig_im_size: new ort.Tensor("float32", Float32Array.from([oh, ow]), [2]),
    });
    const md = o.masks.data, m = new Uint8Array(ow * oh);
    let area = 0, x0 = ow, x1 = -1, y0 = oh, y1 = -1;
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) if (md[y * ow + x] > 0) {
      m[y * ow + x] = 1; area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const box = area ? [Math.round(x0 * sx), Math.round(y0 * sy), Math.round((x1 + 1) * sx), Math.round((y1 + 1) * sy)] : null;
    return { m, area, iou: +o.iou_predictions.data[0].toFixed(3), box, w: area ? Math.round((x1 - x0 + 1) * sx) : 0, h: area ? Math.round((y1 - y0 + 1) * sy) : 0 };
  }

  const teeth = [];
  for (let k = 0; k < info.strokes.length; k++) {
    const s = info.strokes[k], kind = ORDER[k];
    const [bx, by, bw, bh] = s.box;
    const Wexp = MM[kind] * ppm;
    // three negative points in the gingiva above the crown, spread across the tooth
    const negs = [];
    for (const dx of [-0.32, 0, 0.32]) {
      const nx = bx + bw / 2 + dx * Wexp;
      let ny = by - 20;
      for (let y = by - 3; y >= by - 45; y--) if (isGum(nx, y)) { ny = y; break; }
      negs.push([nx, ny]);
    }
    const t = { index: k + 1, kind, strokeBox: s.box, strokeW: bw, strokeH: bh, strokeTop: by, strokeCx: s.cx, strokeCy: s.cy, Wexp: +Wexp.toFixed(1), negs: negs.map((p) => p.map(Math.round)), modes: {} };

    // reference: point only
    const ref = await run([s.cx * sw / W, s.cy * sh / H], [1]);
    // box label support check: same box as two positive corners instead of labels 2,3
    const bA = [s.cx * sw / W, s.cy * sh / H];
    const testBox = (widthImg, heightImg) => {
      const x0 = (s.cx - widthImg / 2) * sw / W, x1 = (s.cx + widthImg / 2) * sw / W;
      const y0 = (s.cy - heightImg / 2) * sh / H, y1 = (s.cy + heightImg / 2) * sh / H;
      return [x0, y0, x1, y1];
    };
    const tb = testBox(Wexp * 0.9, Wexp * 0.9);
    const boxL23 = await run([tb[0], tb[1], tb[2], tb[3]], [2, 3]);
    const boxL11 = await run([tb[0], tb[1], tb[2], tb[3]], [1, 1]);

    const modes = {};
    modes["P:point"] = ref;
    for (const sc2 of [0.7, 0.9, 1.1, 1.3]) for (const f of [1.0, 1.4]) {
      const bwid = Wexp * sc2, bhei = bwid * f;
      const b = testBox(bwid, bhei);
      const tag = `A:box w${sc2} h${f}`;
      modes[tag] = await run([b[0], b[1], b[2], b[3]], [2, 3]);
      const c = await run([b[0], b[1], b[2], b[3], ...negs.flatMap((p) => [p[0] * sw / W, p[1] * sh / H])], [2, 3, 0, 0, 0]);
      modes[`C:box w${sc2} h${f}+neg`] = c;
    }
    modes["B:point+neg"] = await run([s.cx * sw / W, s.cy * sh / H, ...negs.flatMap((p) => [p[0] * sw / W, p[1] * sh / H])], [1, 0, 0, 0]);
    modes["chk:box as 2 positives"] = boxL11;
    modes["chk:box labels 2,3 (0.9/0.9)"] = boxL23;

    for (const [tag, r] of Object.entries(modes)) {
      t.modes[tag] = {
        iou: r.iou, box: r.box, w: r.w, h: r.h,
        dW: r.w ? r.w - bw : null, dH: r.h ? r.h - bh : null,
        topOver: r.box ? by - r.box[1] : null, // px the mask reaches ABOVE his stroke top; positive = into the gum
      };
    }
    teeth.push(t);
  }
  // keep the raw planes for the picture of the chosen config later
  out.frames[name] = { W, H, sw, sh, ow, oh, gain, ppm: +ppm.toFixed(2), teeth };
  console.log(`\n== ${name} ${W}x${H} ppm ${ppm.toFixed(2)} px/mm  expected widths: canine ${(MM.canine * ppm).toFixed(0)} lateral ${(MM.lateral * ppm).toFixed(0)} central ${(MM.central * ppm).toFixed(0)} px`);
}
writeFileSync("/tmp/sam-constrain.json", JSON.stringify(out));
console.log("\nwrote /tmp/sam-constrain.json");
