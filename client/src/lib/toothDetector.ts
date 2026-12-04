/**
 * Optional tooth detector stage (DEFAULT OFF). Image in, per-tooth boxes out, ordered left to right.
 * Behind it: the existing per-tooth refine (samFitBox) and the row/snap refiner stay as they are.
 * Model: a YOLO-family segmentation ONNX served from models/tooth-detector.onnx (not in the repo; absent = stage unavailable).
 * LICENCE: the candidate checkpoints are Ultralytics derivatives (AGPL-3.0 or enterprise licence). TEST ONLY, not for release
 * until the licence decision is made. Flag: ?detector=1 in the URL, or globalThis.__detector = 1.
 */
import * as ort from "onnxruntime-web/wasm";

export interface DetBox { x0: number; y0: number; x1: number; y1: number; conf: number; cls: number; coef?: Float32Array }
export interface DetResult { proto?: { data: Float32Array; mh: number; mw: number; px: number; py: number; sc: number; IW: number; IH: number }; boxes: DetBox[]; ms: { load: number; pre: number; infer: number; post: number; total: number }; size: number }

import { detectorEnabled } from "./detectorFlag";
export { detectorEnabled };

const URL_DET = `${import.meta.env.BASE_URL}models/tooth-detector.onnx`;
let sess: Promise<ort.InferenceSession> | null = null;
let loadMs = 0;
function load(): Promise<ort.InferenceSession> {
  if (!sess) {
    sess = (async () => {
      const t0 = performance.now();
      const base = `${import.meta.env.BASE_URL}ort/`;
      ort.env.wasm.wasmPaths = base;
      const bytes = new Uint8Array(await (await fetch(URL_DET)).arrayBuffer());
      const s = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      loadMs = performance.now() - t0;
      return s;
    })();
    sess.catch(() => { sess = null; });
  }
  return sess;
}

function iou(a: DetBox, b: DetBox): number {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)), i = ix * iy;
  return i / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - i + 1e-9);
}

/** conf 0.25 and class-agnostic NMS at 0.7: the same defaults the model's own tooling uses. */
export async function detectTeeth(src: HTMLCanvasElement | OffscreenCanvas, size = 640, conf = 0.25, nmsIou = 0.7): Promise<DetResult> {
  const t0 = performance.now();
  const s = await load();
  const tLoaded = performance.now();
  const w = src.width, h = src.height, sc = Math.min(size / w, size / h), nw = Math.round(w * sc), nh = Math.round(h * sc), IW = Math.ceil(nw / 32) * 32, IH = Math.ceil(nh / 32) * 32, px = Math.floor((IW - nw) / 2), py = Math.floor((IH - nh) / 2);
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(IW, IH) : Object.assign(document.createElement("canvas"), { width: IW, height: IH });
  const g = (c as OffscreenCanvas).getContext("2d") as OffscreenCanvasRenderingContext2D;
  g.fillStyle = "rgb(114,114,114)"; g.fillRect(0, 0, IW, IH); g.drawImage(src as CanvasImageSource, px, py, nw, nh);
  const d = g.getImageData(0, 0, IW, IH).data, n = IW * IH, inp = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) { inp[i] = d[4 * i] / 255; inp[n + i] = d[4 * i + 1] / 255; inp[2 * n + i] = d[4 * i + 2] / 255; }
  const tPre = performance.now();
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", inp, [1, 3, IH, IW]) });
  const tInf = performance.now();
  const o = out[s.outputNames[0]], A = o.dims[2], C = o.dims[1], data = o.data as Float32Array, nc = C - 4 - 32;
  const cand: DetBox[] = [];
  for (let a = 0; a < A; a++) {
    let best = 0, bc = 0;
    for (let k = 0; k < nc; k++) { const v = data[(4 + k) * A + a]; if (v > best) { best = v; bc = k; } }
    if (best < conf) continue;
    const cx = data[a], cy = data[A + a], bw = data[2 * A + a], bh = data[3 * A + a];
    cand.push({ x0: (cx - bw / 2 - px) / sc, y0: (cy - bh / 2 - py) / sc, x1: (cx + bw / 2 - px) / sc, y1: (cy + bh / 2 - py) / sc, conf: best, cls: bc, coef: Float32Array.from({ length: 32 }, (_, k) => data[(4 + nc + k) * A + a]) });
  }
  cand.sort((p, q) => q.conf - p.conf);
  const keep: DetBox[] = [];
  for (const b of cand) if (keep.every((k) => iou(k, b) < nmsIou)) keep.push(b);
  keep.sort((p, q) => (p.x0 + p.x1) / 2 - (q.x0 + q.x1) / 2);
  const t1 = performance.now();
  const pr = out[s.outputNames[1]];
  return { proto: { data: pr.data as Float32Array, mh: pr.dims[2], mw: pr.dims[3], px, py, sc, IW, IH }, boxes: keep, size, ms: { load: loadMs, pre: tPre - tLoaded, infer: tInf - tPre, post: t1 - tInf, total: t1 - t0 } };
}

function dedupe(D: DetBox[]): DetBox[] {
  const ov = (a: DetBox, b: DetBox) => { const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)), i = ix * iy, A = (a.x1 - a.x0) * (a.y1 - a.y0), B = (b.x1 - b.x0) * (b.y1 - b.y0); return [i / (A + B - i + 1e-9), i / Math.min(A, B)]; };
  const keep: DetBox[] = [];
  for (const t of [...D].sort((p, q) => q.conf - p.conf)) if (keep.every((k) => { const [u, m] = ov(t, k); return u < 0.5 && m < 0.7; })) keep.push(t);
  return keep;
}
/** The largest cluster of box centres within k median box heights: the visible upper row. */
function rowOnly(D: DetBox[], k = 0.6): DetBox[] {
  if (D.length < 3) return D;
  const cy = D.map((t) => (t.y0 + t.y1) / 2), mh = [...D.map((t) => t.y1 - t.y0)].sort((a, b) => a - b)[Math.floor(D.length / 2)];
  let best: number[] = [];
  for (const c of cy) { const sel = D.map((_, i) => i).filter((i) => Math.abs(cy[i] - c) <= k * mh); if (sel.length > best.length) best = sel; }
  return best.map((i) => D[i]);
}
export interface DetTeeth { labels: Int32Array; w: number; h: number; count: number; boxes: { x0: number; x1: number; y0: number; y1: number }[]; borders: number[]; lowerBoxes: []; upperRowSuspect: false; ms: number; fromDetector: true }
/** Detector result in the finder's result shape: one mask per tooth (the model's own segmentation), ordered left to right. */
export async function detectorTeeth(src: HTMLCanvasElement | OffscreenCanvas, size = 640): Promise<DetTeeth | null> {
  const r = await detectTeeth(src, size);
  const dd = dedupe(r.boxes), D0 = rowOnly(dd), mw0 = [...D0.map((t) => t.x1 - t.x0)].sort((a, b) => a - b)[Math.floor(D0.length / 2)] || 0, D = D0.filter((t) => t.x1 - t.x0 >= 0.5 * mw0);
  const pl = (globalThis as { __samPerf?: string[] }).__samPerf; pl?.push(`detector raw=${r.boxes.length} dedup=${dd.length} row=${D0.length} sliverfree=${D.length} canvas=${src.width}x${src.height} boxes=${D.map((t) => Math.round(t.x0) + '-' + Math.round(t.x1) + '@' + Math.round((t.y0 + t.y1) / 2)).join(',')}`);
  console.log(pl?.[pl.length - 1]);
  if (!D.length || !r.proto) return null;
  const { data, mh, mw, px, py, sc, IW, IH } = r.proto, w = src.width, h = src.height, labels = new Int32Array(w * h), boxes: DetTeeth["boxes"] = [];
  D.forEach((t, id) => {
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    const bx0 = Math.max(0, Math.floor(t.x0)), bx1 = Math.min(w - 1, Math.ceil(t.x1)), by0 = Math.max(0, Math.floor(t.y0)), by1 = Math.min(h - 1, Math.ceil(t.y1));
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
      const u = ((x * sc + px) / IW) * mw, v = ((y * sc + py) / IH) * mh, ui = Math.min(mw - 1, Math.max(0, Math.floor(u))), vi = Math.min(mh - 1, Math.max(0, Math.floor(v)));
      void ui; void vi; void data; void mh; void mw;
      const cu = (x - (t.x0 + t.x1) / 2) / ((t.x1 - t.x0) / 2), cv = (y - (t.y0 + t.y1) / 2) / ((t.y1 - t.y0) / 2), z = 1 - (Math.abs(cu) ** 3 + Math.abs(cv) ** 3);
      if (z > 0 && labels[y * w + x] === 0) { labels[y * w + x] = id + 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    boxes.push(x1 >= x0 ? { x0, x1, y0, y1 } : { x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1 });
  });
  pl?.push(`detector masks px=${D.map((_, i) => { let c = 0; for (let k = 0; k < labels.length; k++) if (labels[k] === i + 1) c++; return c; }).join(',')}`);
  console.log(pl?.[pl.length - 1]);
  const borders = boxes.flatMap((b) => [b.x0, b.x1]).sort((a, b) => a - b);
  return { labels, w, h, count: D.length, boxes, borders, lowerBoxes: [], upperRowSuspect: false, ms: r.ms.total, fromDetector: true };
}
