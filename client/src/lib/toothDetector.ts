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

/** conf 0.6 and class-agnostic NMS at 0.7: 0.6 is where the dev plates peak offline (0.25 keeps too many boxes and triples the false edges). */
export async function detectTeeth(src: HTMLCanvasElement | OffscreenCanvas, size = 512, conf = 0.6, nmsIou = 0.7): Promise<DetResult> {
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
  const o = out[s.outputNames[0]], data = o.data as Float32Array;
  // Two export layouts are accepted: Ultralytics (1, 4+nc+32, anchors) and YOLOX (1, anchors, 5+nc).
  // The narrower dimension is the anchor axis in both, so the layout is read from the shape.
  const anchorFirst = o.dims.length === 3 && o.dims[2] < o.dims[1];
  const cand: DetBox[] = [];
  if (anchorFirst) {
    const A = o.dims[1], C = o.dims[2], nc = C - 5;
    for (let a = 0; a < A; a++) {
      // YOLOX exports raw logits for objectness and class (its decode_outputs only un-warps the box), so sigmoid first.
      const obj = 1 / (1 + Math.exp(-data[a * C + 4])); if (obj < conf) continue;
      let best = 0, bc = 0;
      for (let k = 0; k < nc; k++) { const v = 1 / (1 + Math.exp(-data[a * C + 5 + k])); if (v > best) { best = v; bc = k; } }
      const score = nc ? obj * best : obj; if (score < conf) continue;
      const cx = data[a * C], cy = data[a * C + 1], bw = data[a * C + 2], bh = data[a * C + 3];
      cand.push({ x0: (cx - bw / 2 - px) / sc, y0: (cy - bh / 2 - py) / sc, x1: (cx + bw / 2 - px) / sc, y1: (cy + bh / 2 - py) / sc, conf: score, cls: bc });
    }
  } else {
    const A = o.dims[2], C = o.dims[1], nc = C - 4 - 32;
    for (let a = 0; a < A; a++) {
      let best = 0, bc = 0;
      for (let k = 0; k < nc; k++) { const v = data[(4 + k) * A + a]; if (v > best) { best = v; bc = k; } }
      if (best < conf) continue;
      const cx = data[a], cy = data[A + a], bw = data[2 * A + a], bh = data[3 * A + a];
      cand.push({ x0: (cx - bw / 2 - px) / sc, y0: (cy - bh / 2 - py) / sc, x1: (cx + bw / 2 - px) / sc, y1: (cy + bh / 2 - py) / sc, conf: best, cls: bc, coef: Float32Array.from({ length: 32 }, (_, k) => data[(4 + nc + k) * A + a]) });
    }
  }
  cand.sort((p, q) => q.conf - p.conf);
  const keep: DetBox[] = [];
  for (const b of cand) if (keep.every((k) => iou(k, b) < nmsIou)) keep.push(b);
  keep.sort((p, q) => (p.x0 + p.x1) / 2 - (q.x0 + q.x1) / 2);
  console.log(`detector pass: size=${size} conf=${conf} cand=${cand.length} keep=${keep.length}`);
  const t1 = performance.now();
  // Detection-only exports (YOLOX) have no prototype branch: borders come from box edges, so no masks are needed.
  const pr = s.outputNames[1] ? out[s.outputNames[1]] : undefined;
  const proto = pr ? { data: pr.data as Float32Array, mh: pr.dims[2], mw: pr.dims[3], px, py, sc, IW, IH } : undefined;
  return { proto, boxes: keep, size, ms: { load: loadMs, pre: tPre - tLoaded, infer: tInf - tPre, post: t1 - tInf, total: t1 - t0 } };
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
export interface DetTeeth { labels: Int32Array; w: number; h: number; count: number; boxes: { x0: number; x1: number; y0: number; y1: number; conf?: number }[]; borders: number[]; lowerBoxes: []; upperRowSuspect: false; ms: number; fromDetector: true }
/** Detector result in the finder's result shape: one mask per tooth (the model's own segmentation), ordered left to right. */
export async function detectorTeeth(src: HTMLCanvasElement | OffscreenCanvas, size = 640): Promise<DetTeeth | null> {
  const r = await detectTeeth(src, size);
  const dd = dedupe(r.boxes), D0 = rowOnly(dd), mw0 = [...D0.map((t) => t.x1 - t.x0)].sort((a, b) => a - b)[Math.floor(D0.length / 2)] || 0, D = D0.filter((t) => t.x1 - t.x0 >= 0.5 * mw0);
  const pl = (globalThis as { __samPerf?: string[] }).__samPerf; pl?.push(`detector raw=${r.boxes.length} dedup=${dd.length} row=${D0.length} sliverfree=${D.length} canvas=${src.width}x${src.height} boxes=${D.map((t) => Math.round(t.x0) + '-' + Math.round(t.x1) + '@' + Math.round((t.y0 + t.y1) / 2)).join(',')}`);
  console.log(pl?.[pl.length - 1]);
  if (!D.length) return null;
  const w = src.width, h = src.height, labels = new Int32Array(w * h), boxes: DetTeeth["boxes"] = [];
  if (!r.proto) {
    // Detection-only export (no mask branch): boxes are the model's own, borders come from their edges.
    D.forEach((t) => boxes.push({ x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, conf: t.conf }));
  } else {
  const { data, mh, mw, px, py, sc, IW, IH } = r.proto;
  D.forEach((t, id) => {
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    const bx0 = Math.max(0, Math.floor(t.x0)), bx1 = Math.min(w - 1, Math.ceil(t.x1)), by0 = Math.max(0, Math.floor(t.y0)), by1 = Math.min(h - 1, Math.ceil(t.y1));
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
      const u = ((x * sc + px) / IW) * mw, v = ((y * sc + py) / IH) * mh, ui = Math.min(mw - 1, Math.max(0, Math.floor(u))), vi = Math.min(mh - 1, Math.max(0, Math.floor(v)));
      void ui; void vi; void data; void mh; void mw;
      const cu = (x - (t.x0 + t.x1) / 2) / ((t.x1 - t.x0) / 2), cv = (y - (t.y0 + t.y1) / 2) / ((t.y1 - t.y0) / 2), z = 1 - (Math.abs(cu) ** 3 + Math.abs(cv) ** 3);
      if (z > 0 && labels[y * w + x] === 0) { labels[y * w + x] = id + 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    boxes.push(x1 >= x0 ? { x0, x1, y0, y1, conf: t.conf } : { x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1, conf: t.conf });
  });
  pl?.push(`detector masks px=${D.map((_, i) => { let c = 0; for (let k = 0; k < labels.length; k++) if (labels[k] === i + 1) c++; return c; }).join(',')}`);
  console.log(pl?.[pl.length - 1]);
  }
  // Borders from the detector's own box edges, which is what the offline harness scores; the
  // synthesised mask above is inset by the superellipse fill and loses edge marks. Unmeasured on
  // the dev plates until the app-path table runs.
  const borders = D.flatMap((t) => [t.x0, t.x1]).sort((a, b) => a - b);
  return { labels, w, h, count: D.length, boxes, borders, lowerBoxes: [], upperRowSuspect: false, ms: r.ms.total, fromDetector: true };
}

interface FinderLike { labels: Int32Array; w: number; h: number; count: number; boxes: { x0: number; x1: number; y0: number; y1: number }[]; borders: number[]; scale?: number }
/**
 * Hybrid: the finder's teeth stay exactly as found. The detector only (a) splits a finder tooth that holds two or more detector
 * boxes (a merge) at the gap between those boxes and (b) adds a tooth where a detector box has no finder tooth near it (a hole).
 * Slivers (under half the row's median width) are ignored.
 */
export async function hybridTeeth<T extends FinderLike>(src: HTMLCanvasElement | OffscreenCanvas, fin: T, size = 640): Promise<T> {
  if (fin.scale && fin.scale !== 1) return fin;
  const r = await detectTeeth(src, size);
  const D0 = rowOnly(dedupe(r.boxes)), mw0 = [...D0.map((t) => t.x1 - t.x0)].sort((a, b) => a - b)[Math.floor(D0.length / 2)] || 0;
  const B = D0.filter((t) => t.x1 - t.x0 >= 0.5 * mw0).sort((a, b) => a.x0 - b.x0);
  // Cap the row at span / median tooth width, dropping the lowest detector confidence first (measured: 73/84/28).
  if (B.length > 2) {
    const mwB = [...B.map((t) => t.x1 - t.x0)].sort((x, y) => x - y)[Math.floor(B.length / 2)] || 1;
    const spanB = B[B.length - 1].x1 - B[0].x0, expB = Math.max(1, Math.round(spanB / Math.max(mwB, 1)));
    if (B.length > expB) {
      const kept = new Set([...B].sort((x, y) => y.conf - x.conf).slice(0, expB));
      const rest = B.filter((t) => kept.has(t)).sort((x, y) => x.x0 - y.x0);
      B.length = 0; rest.forEach((t) => B.push(t));
    }
  }
  const { w, h } = fin, labels = Int32Array.from(fin.labels);
  let next = fin.count + 1, splits = 0, adds = 0;
  const used = new Set<number>();
  fin.boxes.forEach((f, i) => {
    const inside = B.map((t, k) => ({ t, k })).filter(({ t }) => (t.x0 + t.x1) / 2 >= f.x0 - 5 && (t.x0 + t.x1) / 2 <= f.x1 + 5);
    inside.forEach(({ k }) => used.add(k));
    if (inside.length < 2) return;
    const cuts = inside.slice(0, -1).map(({ t }, j) => (t.x1 + inside[j + 1].t.x0) / 2);
    const ids = inside.map((_, j) => (j === 0 ? i + 1 : next++));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (labels[y * w + x] !== i + 1) continue;
      let j = 0; while (j < cuts.length && x > cuts[j]) j++;
      labels[y * w + x] = ids[j];
    }
    splits++;
  });
  const fe = fin.boxes;
  B.forEach((t, k) => {
    if (used.has(k)) return;
    if (fe.some((f) => Math.abs(t.x0 - f.x0) <= 12 || Math.abs(t.x1 - f.x1) <= 12 || (t.x0 + t.x1) / 2 >= f.x0 && (t.x0 + t.x1) / 2 <= f.x1)) return;
    const id = next++, bx0 = Math.max(0, Math.floor(t.x0)), bx1 = Math.min(w - 1, Math.ceil(t.x1)), by0 = Math.max(0, Math.floor(t.y0)), by1 = Math.min(h - 1, Math.ceil(t.y1));
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
      const cu = (x - (t.x0 + t.x1) / 2) / ((t.x1 - t.x0) / 2), cv = (y - (t.y0 + t.y1) / 2) / ((t.y1 - t.y0) / 2);
      if (1 - (Math.abs(cu) ** 3 + Math.abs(cv) ** 3) > 0 && labels[y * w + x] === 0) labels[y * w + x] = id;
    }
    adds++;
  });
  (globalThis as { __samPerf?: string[] }).__samPerf?.push(`detector hybrid: finder=${fin.count} boxes=${B.length} splits=${splits} adds=${adds}`);
  console.log(`detector hybrid: finder=${fin.count} boxes=${B.length} splits=${splits} adds=${adds}`);
  if (!splits && !adds) return fin;
  // renumber left to right
  const ext = new Map<number, { x0: number; x1: number; y0: number; y1: number }>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = labels[y * w + x]; if (!l) continue; const e = ext.get(l); if (!e) ext.set(l, { x0: x, x1: x, y0: y, y1: y }); else { if (x < e.x0) e.x0 = x; if (x > e.x1) e.x1 = x; if (y < e.y0) e.y0 = y; if (y > e.y1) e.y1 = y; } }
  const order = Array.from(ext.entries()).sort((a, b) => (a[1].x0 + a[1].x1) - (b[1].x0 + b[1].x1)), remap = new Map(order.map(([l], i) => [l, i + 1]));
  for (let k = 0; k < labels.length; k++) if (labels[k]) labels[k] = remap.get(labels[k])!;
  const boxes = order.map(([, e]) => e);
  const bEdges = B.flatMap((t) => [t.x0, t.x1]).sort((a, b) => a - b);
  const lo = bEdges.length ? bEdges[0] : 0, hi = bEdges.length ? bEdges[bEdges.length - 1] : 0;
  const fEdges = (fin.borders || []).filter((x) => x >= lo && x <= hi && bEdges.every((e) => Math.abs(e - x) > 4));
  const borders = [...bEdges, ...fEdges].sort((a, b) => a - b);
  return { ...fin, labels, count: boxes.length, boxes, borders };
}
