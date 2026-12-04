/**
 * Optional tooth detector stage (DEFAULT OFF). Image in, per-tooth boxes out, ordered left to right.
 * Behind it: the existing per-tooth refine (samFitBox) and the row/snap refiner stay as they are.
 * Model: a YOLO-family segmentation ONNX served from models/tooth-detector.onnx (not in the repo; absent = stage unavailable).
 * LICENCE: the candidate checkpoints are Ultralytics derivatives (AGPL-3.0 or enterprise licence). TEST ONLY, not for release
 * until the licence decision is made. Flag: ?detector=1 in the URL, or globalThis.__detector = 1.
 */
import * as ort from "onnxruntime-web/wasm";

export interface DetBox { x0: number; y0: number; x1: number; y1: number; conf: number; cls: number }
export interface DetResult { boxes: DetBox[]; ms: { load: number; pre: number; infer: number; post: number; total: number }; size: number }

export function detectorEnabled(): boolean {
  const g = globalThis as { __detector?: number; location?: { search?: string } };
  return g.__detector === 1 || /[?&]detector=1\b/.test(g.location?.search ?? "");
}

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
    cand.push({ x0: (cx - bw / 2 - px) / sc, y0: (cy - bh / 2 - py) / sc, x1: (cx + bw / 2 - px) / sc, y1: (cy + bh / 2 - py) / sc, conf: best, cls: bc });
  }
  cand.sort((p, q) => q.conf - p.conf);
  const keep: DetBox[] = [];
  for (const b of cand) if (keep.every((k) => iou(k, b) < nmsIou)) keep.push(b);
  keep.sort((p, q) => (p.x0 + p.x1) / 2 - (q.x0 + q.x1) / 2);
  const t1 = performance.now();
  return { boxes: keep, size, ms: { load: loadMs, pre: tPre - tLoaded, infer: tInf - tPre, post: t1 - tInf, total: t1 - t0 } };
}
