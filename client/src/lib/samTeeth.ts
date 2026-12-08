/**
 * Automatic per-tooth instance masks with MobileSAM, used zero-shot.
 *
 * No weights were trained or changed on patient photos. Models: Apache-2.0 MobileSAM, ONNX export
 * from huggingface.co/Acly/MobileSAM (see public/models/MOBILESAM_LICENSE.txt).
 *
 * Steps: encode the photo (or the mouth crop) once, prompt the decoder with a coarse grid of points,
 * drop duplicate masks, keep the masks that look like upper front teeth (size, shape, brightness,
 * not red, same row), and return one label per tooth. If fewer than 3 teeth survive the gates the
 * result is null and the caller must say so instead of guessing.
 *
 * Measured (private test): see docs/ and the project report. Not a clinical accuracy claim.
 */
import { perfLog } from "./perfLog";
import { upperRowSuspect as upperRowSuspectFn } from "./rowGuard";
import { findEndCandidates, columnLuma } from "./endTeeth";

/** End teeth by brightness profile: measured on his photos, wired but held off until the worker path shows the same gain. */
// End teeth by brightness profile run only on a photo where a face was found (a smile capture). Measured: on a retracted
// clinical view the profile puts teeth on the bright plastic retractor (ex13), and neither brightness, saturation nor a
// vertical gradient separates the two. On a no-face crop the caller leaves this at 0, so those photos read exactly as before.
const END_PROFILE_ON = (): boolean => (globalThis as { __samEndProfile?: number }).__samEndProfile !== 0;
import * as ort from "onnxruntime-web/wasm";
import { configureOrt } from "./dentalNet";
import { cachedBytes, SAM_FILES } from "./modelStore";
import { checkModelBytes } from "./modelHash";

type Cvs = HTMLCanvasElement | OffscreenCanvas;
/** A scratch canvas that works on the page and inside a worker. */
function mkCanvas(): any { return typeof document !== "undefined" ? document.createElement("canvas") : new OffscreenCanvas(1, 1); }

const ENC_URL = `${import.meta.env.BASE_URL}models/mobilesam_encoder.onnx`;
const DEC_URL = `${import.meta.env.BASE_URL}models/mobilesam_decoder.onnx`;

/** where the reading is, so a failure can say which step broke */
let samStage = "idle";
export function getSamStage(): string { return samStage; }
export function describeEnv(): string {
  const g = globalThis as { crossOriginIsolated?: boolean; navigator?: { hardwareConcurrency?: number; deviceMemory?: number } };
  return `isolated=${!!g.crossOriginIsolated} threads=${ort.env.wasm.numThreads} cores=${g.navigator?.hardwareConcurrency ?? "?"} mem=${g.navigator?.deviceMemory ?? "?"}GB side=${SAM_SIDE()}`;
}
/** Solidity floor for a tooth-shaped mask. Eval-only override via __solFloor so a sweep needs no rebuild; 0.55 is the shipped value. */
const SOL_FLOOR = (): number => Number((globalThis as { __solFloor?: number }).__solFloor) || 0.55;
const SLOPED_ROW = (globalThis as { __noSlope?: boolean }).__noSlope !== true;
const SAM_SIDE = () => Number((globalThis as { __samSide?: number }).__samSide) || 1024;
let sessions: Promise<{ enc: ort.InferenceSession; dec: ort.InferenceSession }> | null = null;
function load() {
  if (!sessions) {
    configureOrt();
    sessions = (async () => {
      samStage = "loading models";
      // Provider preference: WebGPU when the browser exposes an adapter, with WASM behind it, because one decoder call is
      // tens of ms on a phone GPU and several hundred on single-threaded WASM. If the WebGPU session cannot be created
      // (no adapter, as in this sandbox) the WASM session is built exactly as before, so the reading path and every
      // measurement taken on it are unchanged. __samEP = "wasm" forces the old path for A/B.
      const mkOpt = (eps: string[]) => ({ executionProviders: eps, graphOptimizationLevel: "all" }) as ort.InferenceSession.SessionOptions;
      const wantGpu = !!(globalThis.navigator as { gpu?: unknown } | undefined)?.gpu && (globalThis as { __samEP?: string }).__samEP !== "wasm";
      const make = async (bytes: Uint8Array) => {
        if (wantGpu) {
          try {
            const sess = await ort.InferenceSession.create(bytes, mkOpt(["webgpu", "wasm"]));
            perfLog(`provider webgpu for ${bytes.length} B model`);
            return sess;
          } catch (e) {
            perfLog(`provider webgpu unavailable (${String((e as Error)?.message ?? e).slice(0, 80)}), using wasm`);
          }
        }
        return ort.InferenceSession.create(bytes, mkOpt(["wasm"]));
      };
      // the page downloaded these with progress and kept them in the Cache API; use those bytes, else let the engine fetch
      const [eb, db, wb] = await Promise.all([cachedBytes(ENC_URL), cachedBytes(DEC_URL), cachedBytes(SAM_FILES[2].url)]);
      if (wb) (ort.env.wasm as { wasmBinary?: Uint8Array }).wasmBinary = wb;
      samStage = "starting the tooth models";
      // S3.5: verify the SHA-256 of each model before the engine sees it (fetch the bytes ourselves when not cached)
      const bytesOf = async (cached: Uint8Array | null, url: string, name: string) => {
        const b = cached ?? new Uint8Array(await (await fetch(url)).arrayBuffer());
        if ((await checkModelBytes(name, b)) === "mismatch") throw new Error(`${name} failed its integrity check (SHA-256 does not match); clear the site data and reload`);
        return b;
      };
      const enc = await make(await bytesOf(eb, ENC_URL, "mobilesam_encoder.onnx"));
      const dec = await make(await bytesOf(db, DEC_URL, "mobilesam_decoder.onnx"));
      samStage = "models ready";
      perfLog("sessions loaded");
      return { enc, dec };
    })().catch((e) => {
      sessions = null;
      throw e;
    });
  }
  return sessions;
}

/**
 * S3.3, the release half. The two SAM sessions are kept between readings on purpose: releasing them makes every later
 * photo pay the model load again, which is the wrong trade for a session where a second photo follows. They are
 * released only once the engine has been idle for RELEASE_IDLE_MS, so a phone that took one photo and went back to the
 * report is not holding the weights. A release never happens while a reading is in flight, the timer restarts on every
 * reading, and the next reading reloads the same pinned bytes through the same code, so a photo's numbers are the ones
 * it would produce with the session never released. __samIdleMs overrides the window for tests; 0 disables the release.
 */
export const RELEASE_IDLE_MS = 90000;
let samInFlight = 0;
let samIdleTimer: ReturnType<typeof setTimeout> | null = null;
const idleWindowMs = (): number => {
  const raw = (globalThis as { __samIdleMs?: number }).__samIdleMs;
  const v = Number(raw);
  return raw !== undefined && Number.isFinite(v) ? Math.max(0, v) : RELEASE_IDLE_MS;
};
/** Mark the start of a reading: the sessions are in use, so the idle release must not fire. */
export function noteSamUse(): void {
  samInFlight++;
  if (samIdleTimer) { clearTimeout(samIdleTimer); samIdleTimer = null; }
}
/** Mark the end of a reading and arm the idle release if nothing else is running. */
export function releaseSamWhenIdle(): void {
  samInFlight = Math.max(0, samInFlight - 1);
  if (samIdleTimer) { clearTimeout(samIdleTimer); samIdleTimer = null; }
  const ms = idleWindowMs();
  if (ms <= 0 || samInFlight > 0 || !sessions) return;
  samIdleTimer = setTimeout(() => {
    samIdleTimer = null;
    if (samInFlight > 0) return;
    void releaseSam();
  }, ms);
}
/** Free the sessions now. Safe to call when nothing is loaded. */
export async function releaseSam(): Promise<void> {
  const p = sessions;
  if (!p) return;
  sessions = null;
  try {
    const { enc, dec } = await p;
    await enc.release();
    await dec.release();
    perfLog(`sessions released after ${Math.round(idleWindowMs() / 1000)} s idle; the next reading reloads them`);
    // tell the page, so a release is observable instead of being an invisible memory decision (worker only)
    const w = self as unknown as { document?: unknown; postMessage?: (m: unknown) => void };
    if (!w.document) w.postMessage?.({ samReleased: true, idleMs: Math.round(idleWindowMs()) });
  } catch { /* nothing left to reuse either way */ }
}

/** Start loading the models in the background (camera screen), so the tooth reading does not pay for it later. */
export function preloadSam(): void { void load().catch(() => {}); }

export interface SamBox { x: number; y: number; w: number; h: number }
export interface SamTeeth {
  /** set by samTeethRobust when the result was found on a rescaled canvas: coordinates are in that scaled frame (canvas size times scale) */
  scale?: number;
  /** how many end teeth were added by the brightness profile (boxes, not traced outlines) */
  endProfileAdded?: number;
  /** canvas sized, 0 = no tooth, 1..count = tooth id (left to right) */
  labels: Int32Array;
  w: number;
  h: number;
  count: number;
  /** x extents of each tooth in canvas pixels, left to right */
  boxes: { x0: number; x1: number; y0: number; y1: number }[];
  /** merged left/right tooth borders, canvas px, sorted */
  borders: number[];
  /** lower-arch tooth boxes (below the upper row), canvas px; analysis only, not drawn */
  lowerBoxes: { x0: number; x1: number; y0: number; y1: number }[];
  /** a tooth-sized bright mask sits above the found row: the finder may have locked onto the LOWER arch (broken or dark upper teeth missed). NEITHER-sourced; fitted on 1 positive (aa3fa16b), 0 false triggers on 20 other photos. */
  upperRowSuspect: boolean;
  ms: number;
}

let lastDiag: unknown = null;
/** Measurement only: the crop and the canvases of the last pass, so a print can report what each stage's canvas
 *  actually was instead of an estimate. rx/ry are the crop's origin inside the canvas the engine was given; sw/sh are
 *  the crop resampled to SAM_SIDE on its longest side, and the decoder's mask canvas is that times q. */
let lastCrop: { rx: number; ry: number; rw: number; rh: number; sw: number; sh: number; q: number; canvasW: number; canvasH: number } | null = null;
export function getSamCrop() { return lastCrop; }
/** Last eval-only diagnosis built behind __samDiag, relayed to the page by the worker. Null unless the flag is on. */
export function getDiag(): unknown { return lastDiag; }

interface Cand { m: Uint8Array; iou: number; area: number; x0: number; x1: number; y0: number; y1: number; cy: number; lum: number; red: number; /** where this box came from: mask (decoder), endprofile-mask, endprofile-box, gapfill. Absent means nothing recorded it, and the print says unknown. */ origin?: string }

function pct(a: Float32Array, p: number): number {
  const s = Float32Array.from(a).sort();
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

/** Share of near-white pixels above which the crop is darkened, and by how much. NEITHER-sourced: set by hand from one synthetic overexposure test. */
const SAT_LIMIT = 0.12;
const SAT_SCALE = 0.65;

export async function samTeeth(
  canvas: Cvs,
  roi?: SamBox | null,
  onProgress?: (f: number) => void,
  mouth?: { x: number; y: number }[] | null,
): Promise<SamTeeth | null> {
  const t0 = performance.now();
  const { enc, dec } = await load();
  const rx = Math.max(0, Math.round(roi?.x ?? 0));
  const ry = Math.max(0, Math.round(roi?.y ?? 0));
  const rw = Math.min(canvas.width - rx, Math.round(roi?.w ?? canvas.width));
  const rh = Math.min(canvas.height - ry, Math.round(roi?.h ?? canvas.height));
  if (rw < 64 || rh < 32) { perfLog(`pass refused: region too small (${rw}x${rh})`); return null; }
  const sc = SAM_SIDE() / Math.max(rw, rh);
  const sw = Math.round(rw * sc);
  const sh = Math.round(rh * sc);
  const c = mkCanvas();
  c.width = sw;
  c.height = sh;
  const cx = c.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(canvas, rx, ry, rw, rh, 0, 0, sw, sh);
  const idat = cx.getImageData(0, 0, sw, sh);
  const px = idat.data;
  {
    // exposure guard: if a lot of the crop is clipped white, tooth edges vanish into the gaps. Scale it down before the model sees it.
    let sat = 0;
    for (let i = 0; i < sw * sh; i++) if (px[i * 4] >= 245 && px[i * 4 + 1] >= 245 && px[i * 4 + 2] >= 245) sat++;
    const frac = sat / (sw * sh);
    if (frac > SAT_LIMIT) {
      for (let i = 0; i < sw * sh; i++) { px[i * 4] *= SAT_SCALE; px[i * 4 + 1] *= SAT_SCALE; px[i * 4 + 2] *= SAT_SCALE; }
      cx.putImageData(idat, 0, 0);
      console.log("[sam] exposure guard, clipped share", frac.toFixed(3));
    }
  }
  if ((globalThis as { __enh?: number }).__enh === 1) {
    // enhanced pass: percentile stretch of luma (p2..p98) plus a gamma lift, so dark mouth corridors and pale end teeth gain contrast. Used as a second pass whose extra teeth are merged in.
    const hist = new Uint32Array(256);
    for (let i = 0; i < sw * sh; i++) hist[Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2])]++;
    let acc = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= 0.02 * sw * sh) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= 0.02 * sw * sh) { hi = v; break; } }
    const span = Math.max(40, hi - lo);
    for (let i = 0; i < sw * sh; i++) {
      const l = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
      const t = Math.max(0, Math.min(1, (l - lo) / span));
      const l2 = 255 * Math.pow(t, 0.8);
      const g = l2 / (l + 1);
      for (let c3 = 0; c3 < 3; c3++) px[i * 4 + c3] = Math.max(0, Math.min(255, px[i * 4 + c3] * g));
    }
    cx.putImageData(idat, 0, 0);
    perfLog("enhanced pass");
  }
  if ((globalThis as { __sharpen?: boolean }).__sharpen === true) {
    // retry-only pre-step: used after a first pass found no usable tooth row. A soft crop gets an unsharp mask (3x3 box blur, gain 1.2). Never runs on a photo that already read.
    const o = new Float32Array(px.length);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) for (let c3 = 0; c3 < 3; c3++) {
      let sum = 0, cnt = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= sh || xx >= sw) continue; sum += px[(yy * sw + xx) * 4 + c3]; cnt++; }
      const v = px[(y * sw + x) * 4 + c3];
      o[(y * sw + x) * 4 + c3] = v + 1.2 * (v - sum / cnt);
    }
    for (let i = 0; i < sw * sh; i++) for (let c3 = 0; c3 < 3; c3++) px[i * 4 + c3] = Math.max(0, Math.min(255, o[i * 4 + c3]));
    cx.putImageData(idat, 0, 0);
    perfLog("sharpened retry");
  }
  const img = new Float32Array(sw * sh * 3);
  for (let i = 0; i < sw * sh; i++) {
    img[i * 3] = px[i * 4]; img[i * 3 + 1] = px[i * 4 + 1]; img[i * 3 + 2] = px[i * 4 + 2];
  }
  // masks are produced at half size: 4x less work in the decoder, the gates and the dedupe
  const Q = 0.5;
  lastCrop = { rx, ry, rw, rh, sw, sh, q: Q, canvasW: canvas.width, canvasH: canvas.height };
  const ow = Math.round(sw * Q), oh = Math.round(sh * Q);
  // inner-lip contour in working space, when the caller has a face reading: the one reliable cheek/tooth separator at the
  // mouth corner. A shadowed end tooth sits inside the mouth opening; a bright cheek bump past the corner does not.
  const mouthC = mouth && mouth.length >= 3 ? mouth.map((p) => ({ x: ((p.x - rx) * ow) / rw, y: (p.y - ry) * oh / rh })) : null;
  const inMouth = (x: number, y: number): boolean => {
    if (!mouthC) return false;
    let inside = false;
    for (let i = 0, j = mouthC.length - 1; i < mouthC.length; j = i++) {
      const a = mouthC[i], b = mouthC[j];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  const n = ow * oh;
  const hc = mkCanvas();
  hc.width = ow; hc.height = oh;
  const hx = hc.getContext("2d", { willReadFrequently: true })!;
  hx.drawImage(c, 0, 0, ow, oh);
  const hp = hx.getImageData(0, 0, ow, oh).data;
  const lum = new Float32Array(n);
  const red = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = hp[i * 4], g = hp[i * 4 + 1], b = hp[i * 4 + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    red[i] = (r - g) / (lum[i] + 1);
  }
  const tEnc0 = performance.now();
  samStage = `encoding the photo (${sw}x${sh})`;
  const emb = (await enc.run({ input_image: new ort.Tensor("float32", img, [sh, sw, 3]) })).image_embeddings;
  samStage = "finding teeth";

  console.info(`[sam] encoder ${Math.round(performance.now() - tEnc0)} ms, load+prep ${Math.round(tEnc0 - t0)} ms`);
  perfLog(`pass ${sw}x${sh}: load+prep ${((tEnc0 - t0) / 1000).toFixed(1)} s, encoder ${((performance.now() - tEnc0) / 1000).toFixed(1)} s`);
  const lt0 = pct(lum, 50) * 0.95;
  const rt0 = pct(red, 70);
  let lastFrac = 0;
  const DF = Number((globalThis as { __samDF?: number }).__samDF) || 1; // decode at 1/DF size, bilinear back up (decoder cost scales with mask size)
  const dw = Math.max(8, Math.round(ow / DF)), dh = Math.max(8, Math.round(oh / DF));
  /** one decoded mask plane to a candidate: binarize (bilinear when the decode was small), area, box, mean luma and redness */
  let decCalls = 0; // decoder calls spent on this pass, so a report can say what a stage cost
  const candOf = (md: Float32Array, off: number, iou: number, minIou: number): Cand | null => {
    if (iou < minIou) return null;
    const m = new Uint8Array(n);
    let area = 0, x0 = ow, x1 = 0, y0 = oh, y1 = 0, sy = 0, sl = 0, sr = 0;
    for (let y = 0; y < oh; y++)
      for (let x = 0; x < ow; x++) {
        const i = y * ow + x;
        let v: number;
        if (DF === 1) v = md[off + i];
        else {
          const gx = Math.min(dw - 1, Math.max(0, (x + 0.5) * dw / ow - 0.5)), gy = Math.min(dh - 1, Math.max(0, (y + 0.5) * dh / oh - 0.5));
          const x0i = Math.floor(gx), y0i = Math.floor(gy), x1i = Math.min(dw - 1, x0i + 1), y1i = Math.min(dh - 1, y0i + 1), fx2 = gx - x0i, fy2 = gy - y0i;
          v = (md[off + y0i * dw + x0i] * (1 - fx2) + md[off + y0i * dw + x1i] * fx2) * (1 - fy2) + (md[off + y1i * dw + x0i] * (1 - fx2) + md[off + y1i * dw + x1i] * fx2) * fy2;
        }
        if (v > 0) {
          m[i] = 1;
          area++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          sy += y;
          sl += lum[i];
          sr += red[i];
        }
      }
    if (area < 75) return null;
    return { m, iou, area, x0, x1, y0, y1, cy: sy / area, lum: sl / area, red: sr / area, origin: "mask" };
  };
  const decodeAt = async (fx: number, fy: number, minIou: number, neg: { x: number; y: number }[] = []): Promise<Cand | null> => {
    onProgress?.(lastFrac); // heartbeat so a slow but working reading is never taken for a hung one
    const out = await dec.run({
      image_embeddings: emb,
      point_coords: new ort.Tensor("float32", Float32Array.from([fx * sw, fy * sh, ...neg.flatMap((q) => [q.x * sw, q.y * sh])]), [1, 1 + neg.length, 2]),
      point_labels: new ort.Tensor("float32", Float32Array.from([1, ...neg.map(() => 0)]), [1, 1 + neg.length]),
      mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
      has_mask_input: new ort.Tensor("float32", Float32Array.from([0]), [1]),
      orig_im_size: new ort.Tensor("float32", Float32Array.from([dh, dw]), [2]),
    });
    decCalls++;
    return candOf(out.masks.data as Float32Array, 0, (out.iou_predictions.data as Float32Array)[0], minIou);
  };
  // The grid asks many single-point questions of one photo, and the decoder takes one embedding for a whole batch of
  // prompts. A batch of 8 was checked against 8 single calls on 10 photos before this was wired: same masks, same
  // order, zero pixels different once binarised (worst logit difference 2.7e-5). Batching only helps where a call has
  // fixed overhead (a GPU queue), so __samBatch = 1 keeps the one-at-a-time path for an A/B on any device.
  const BATCH = Math.max(1, Math.min(16, Number((globalThis as { __samBatch?: number }).__samBatch) || 8));
  let batchOk = true;
  const decBatch = async (pts: { fx: number; fy: number }[], minIou: number): Promise<(Cand | null)[]> => {
    const one = async () => { const r: (Cand | null)[] = []; for (const q of pts) r.push(await decodeAt(q.fx, q.fy, minIou)); return r; };
    if (pts.length === 1 || !batchOk) return one();
    try {
      const B = pts.length;
      const out = await dec.run({
        image_embeddings: emb,
        point_coords: new ort.Tensor("float32", Float32Array.from(pts.flatMap((q) => [q.fx * sw, q.fy * sh])), [B, 1, 2]),
        point_labels: new ort.Tensor("float32", new Float32Array(B).fill(1), [B, 1]),
        mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
        has_mask_input: new ort.Tensor("float32", Float32Array.from([0]), [1]),
        orig_im_size: new ort.Tensor("float32", Float32Array.from([dh, dw]), [2]),
      });
      decCalls += B;
      const ious = out.iou_predictions.data as Float32Array;
      const md = out.masks.data as Float32Array;
      return pts.map((_, b) => candOf(md, b * dh * dw, ious[b], minIou));
    } catch (e) {
      batchOk = false;
      perfLog(`batched decode refused (${String((e as Error)?.message ?? e).slice(0, 60)}), one call at a time`);
      return one();
    }
  };
  const G = Number((globalThis as { __samG?: number }).__samG) || 14;
  const rows = Math.max(4, Math.round((G * oh) / ow));
  const total = G * rows;
  const cands: Cand[] = [];
  let done = 0;
  // The grid used to decode a point only when it was not already inside a good mask. Decoding in batches means asking
  // for every tooth-coloured point, then dropping the same ones in the same order once the masks are back: a point that
  // is skipped never contributed a candidate, so the surviving set is identical.
  const gridPts: { fx: number; fy: number; pi: number }[] = [];
  for (let iy = 0; iy < rows; iy++) {
    const fy = 0.08 + (0.84 * iy) / (rows - 1);
    for (let ix = 0; ix < G; ix++) {
      const fx = 0.04 + (0.92 * ix) / (G - 1);
      done++;
      // skip points that are not tooth-coloured (the inside-a-good-mask test comes after the batch returns)
      const pi = Math.min(oh - 1, Math.floor(fy * oh)) * ow + Math.min(ow - 1, Math.floor(fx * ow));
      if (lum[pi] < lt0 || red[pi] > rt0) continue;
      gridPts.push({ fx, fy, pi });
    }
  }
  for (let i0 = 0; i0 < gridPts.length; i0 += BATCH) {
    const chunk = gridPts.slice(i0, i0 + BATCH);
    const got = await decBatch(chunk, 0.8);
    for (let j = 0; j < chunk.length; j++) {
      const pi = chunk[j].pi;
      if (cands.some((k) => k.m[pi] && k.area > 0.004 * n && k.area < 0.2 * n)) continue;
      const c0 = got[j];
      if (c0) cands.push(c0);
    }
    lastFrac = done / total; onProgress?.(lastFrac);
    await new Promise((r) => setTimeout(r, 0));
  }
  perfLog(`grid decode ${((performance.now() - tEnc0) / 1000).toFixed(1)} s after the encoder started, ${cands.length} candidates, ${decCalls} decoder calls`);
  console.info(`[sam] decode done at ${Math.round(performance.now() - t0)} ms, ${cands.length} candidates`);
  // The backstop: refuse with the count named rather than let a runaway pass take the page down. See MAX_CANDIDATES.
  if (cands.length > MAX_CANDIDATES) {
    perfLog(`pass ${sw}x${sh}: refused, ${cands.length} candidates exceeds the limit of ${MAX_CANDIDATES}`);
    return null;
  }
  // drop duplicates
  cands.sort((a, b) => b.iou - a.iou);
  const keep: Cand[] = [];
  for (const c1 of cands) {
    let dup = false;
    for (const k of keep) {
      if (c1.x1 < k.x0 || c1.x0 > k.x1 || c1.y1 < k.y0 || c1.y0 > k.y1) continue;
      let inter = 0;
      for (let i = 0; i < n; i++) if (c1.m[i] && k.m[i]) inter++;
      if (inter / (c1.area + k.area - inter) >= 0.8) { dup = true; break; }
    }
    if (!dup) keep.push(c1);
  }

  // tooth gates
  const lt = pct(lum, 50) * 0.95;
  const rt = pct(red, 70);
  const okShape = (k: Cand) => {
    const bw = k.x1 - k.x0 + 1, bh = k.y1 - k.y0 + 1;
    return k.area > 0.004 * n && k.area < 0.2 * n && k.area / (bw * bh) > SOL_FLOOR() && bh / bw > 0.6 && bh / bw < 3.5;
  };
  const pool0 = keep.filter((k) => okShape(k) && k.lum > lt && k.red < rt);
  // A mask touching the image border is a retractor, glove, cheek or lip, not a tooth. The margin is a named constant so that
  // changing it is a decision with a number in it: EDGE_ALLOW_PX = 1 is 0.17% of a 598 px canvas height, and a box whose left
  // edge sits at pass x = 1.2 passes it by 0.2 of a pixel, which is a rounding rather than a margin. The value is unchanged
  // in this commit: the provenance and edge refusals, and any change to this number, land with their own measurement.
  const EDGE_ALLOW_PX = 1;
  const edge = (k: Cand) => k.x0 <= EDGE_ALLOW_PX || k.y0 <= EDGE_ALLOW_PX || k.x1 >= ow - 1 - EDGE_ALLOW_PX || k.y1 >= oh - 1 - EDGE_ALLOW_PX;
  const pool1 = pool0.filter((k) => !edge(k));
  const pool = pool1.length >= 3 ? pool1 : pool0;
  // eval-only diagnosis (globalThis.__samDiag, off in the app): why each distinct mask was rejected, so a missing
  // outermost tooth can be traced to the prompt grid, the region, or one named gate. Records nothing on its own.
  if ((globalThis as { __samDiag?: number }).__samDiag) {
    const dg = globalThis as { __samDiagOut?: unknown };
    dg.__samDiagOut = {
      region: { rx, ry, rw, rh, ow, oh },
      // masks below are in the working crop's coordinates: canvas = rx + x * k, ry + y * k. Needed to line a
      // candidate up with anything measured in image coordinates (truth borders, a synthetic tooth mask).
      toCanvas: { rx, ry, k: 1 / (sc * Q) },
      grid: { G, rows, fx0: 0.04, fx1: 0.96, fy0: 0.08, fy1: 0.92 },
      floors: { absArea: 75, relSmall: 0.004 * n, relBig: 0.2 * n },
      lt, rt,
      cands: cands.length,
      masks: keep.map((k) => {
        const bw = k.x1 - k.x0 + 1, bh = k.y1 - k.y0 + 1;
        const why = k.area <= 0.004 * n ? "small" : k.area >= 0.2 * n ? "big" : k.area / (bw * bh) <= 0.55 ? "sparse" : bh / bw <= 0.6 || bh / bw >= 3.5 ? "aspect" : !(k.lum > lt) ? "dark" : !(k.red < rt) ? "red" : k.x0 <= 1 || k.y0 <= 1 || k.x1 >= ow - 2 || k.y1 >= oh - 2 ? "edge" : "kept";
        return { x0: k.x0, x1: k.x1, y0: k.y0, y1: k.y1, a: k.area, lum: Math.round(k.lum), red: Math.round(k.red * 100) / 100, iou: Math.round(k.iou * 100) / 100, why };
      }),
    };
    lastDiag = dg.__samDiagOut;
  }
  perfLog(`pass ${sw}x${sh}: ${cands.length} masks, ${keep.length} distinct, ${keep.filter(okShape).length} tooth-shaped, ${keep.filter((k) => okShape(k) && k.lum > lt).length} bright enough, ${pool.length} not too red`);
  if (!pool.length) { perfLog(`pass ${sw}x${sh}: refused, no tooth-like mask among ${keep.length} candidates`); return null; }
  perfLog(`pool: ${pool.map((k) => `[x${k.x0}-${k.x1} y${k.y0}-${k.y1} a${k.area} L${k.lum.toFixed(0)} R${k.red.toFixed(2)}]`).join(" ")} lt=${lt.toFixed(0)} rt=${rt.toFixed(2)}`);
  const big0 = pool.reduce((a, b) => (b.area > a.area ? b : a));
  let big = big0;
  {
    // The row is anchored on the largest mask. A gum, lip or retractor band can win on area alone and anchor a thinner
    // row, so also try the band holding the most tooth-shaped masks: switch only when that band covers every tooth the
    // largest mask's band found (nothing lost) and finds at least one more. Measured: +2 teeth on ex6, +1 on ex13, ex19
    // unchanged (docs/open-items.md).
    const band = (c: Cand) => pool.filter((k) => Math.abs(k.cy - c.cy) < 0.55 * (c.y1 - c.y0 + 1));
    const oldRow = band(big0);
    let alt: Cand | null = null, altRow = oldRow;
    for (const c of pool) {
      const r2 = band(c);
      if (r2.length > altRow.length || (r2.length === altRow.length && alt !== null && c.area > alt.area)) { alt = c; altRow = r2; }
    }
    if (alt && oldRow.length > 0 && altRow.length > oldRow.length) {
      const ax0 = Math.min(...altRow.map((k) => k.x0)), ax1 = Math.max(...altRow.map((k) => k.x1));
      if (oldRow.every((t) => t.x0 >= ax0 - 2 && t.x1 <= ax1 + 2)) big = alt;
    }
  }
  const bigH = big.y1 - big.y0 + 1;
  let teeth = pool.filter((k) => Math.abs(k.cy - big.cy) < 0.55 * bigH).sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
  // a deep bite or crowding puts lower incisors in the same height band as upper side teeth: teeth that start well below the top of the largest tooth belong to the lower arch
  const rowLow: Cand[] = [];
  {
    const top = big.y0 + 0.45 * bigH;
    const up = teeth.filter((t) => t.y0 <= top);
    if (up.length >= 3 && up.length < teeth.length) {
      for (const t of teeth) if (t.y0 > top) rowLow.push(t);
      teeth = up;
    }
  }
  if (teeth.length < 1) { perfLog(`pass ${sw}x${sh}: refused, no tooth row found`); return null; }
  const upperRowSuspect = upperRowSuspectFn(teeth, keep.filter((k) => !teeth.includes(k)), big, bigH, lt, ow, oh);
  // Angled smiles tilt the row: fit the row height as a line through the centres found so far (slope clamped to about 24 degrees), so a tooth far along a sloped row is not rejected for sitting off the mean height. Level photos get a near-zero slope, so they behave as before.
  const rowAt = (x: number): number => {
    const ts = teeth;
    const my = ts.reduce((a, t) => a + t.cy, 0) / ts.length;
    if (ts.length < 3 || !SLOPED_ROW) return my;
    const mx = ts.reduce((a, t) => a + (t.x0 + t.x1) / 2, 0) / ts.length;
    let sxx = 0, sxy = 0;
    for (const t of ts) { const dx = (t.x0 + t.x1) / 2 - mx; sxx += dx * dx; sxy += dx * (t.cy - my); }
    const sl = sxx > 1 ? Math.max(-0.45, Math.min(0.45, sxy / sxx)) : 0;
    return my + sl * (x - mx);
  };
  if (SLOPED_ROW && teeth.length >= 3) {
    for (const k of pool) {
      if (teeth.includes(k) || rowLow.includes(k)) continue;
      const kc = (k.x0 + k.x1) / 2;
      if (Math.abs(k.cy - rowAt(kc)) >= 0.45 * bigH) continue;
      const ovl = (t: Cand) => Math.max(0, Math.min(t.x1, k.x1) - Math.max(t.x0, k.x0)) / Math.max(1, Math.min(t.x1 - t.x0 + 1, k.x1 - k.x0 + 1));
      if (teeth.some((t) => ovl(t) > 0.25)) continue;
      teeth = [...teeth, k].sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
    }
  }
  // a failed wide mask often holds one real tooth plus gum or a neighbour: keep only its bright, non-claimed pixels and take the biggest solid blob
  const refineResidual = (k0: Cand, taken: Cand[]): Cand | null => {
    const thr = 0.88 * k0.lum;
    let r = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (k0.m[i] && lum[i] >= thr && !taken.some((t) => t.m[i])) r[i] = 1;
    const erode = (a: Uint8Array) => { const o2 = new Uint8Array(n); for (let y = 1; y < oh - 1; y++) for (let x = 1; x < ow - 1; x++) { const i = y * ow + x; if (a[i] && a[i - 1] && a[i + 1] && a[i - ow] && a[i + ow]) o2[i] = 1; } return o2; };
    const dil = (a: Uint8Array) => { const o2 = new Uint8Array(n); for (let y = 1; y < oh - 1; y++) for (let x = 1; x < ow - 1; x++) { const i = y * ow + x; if (a[i] || a[i - 1] || a[i + 1] || a[i - ow] || a[i + ow]) o2[i] = 1; } return o2; };
    for (let it = 0; it < 3; it++) r = erode(r);
    for (let it = 0; it < 3; it++) r = dil(r);
    // biggest connected blob
    const lab = new Int32Array(n);
    let best = 0, bestId = 0, id = 0;
    for (let i0 = 0; i0 < n; i0++) {
      if (!r[i0] || lab[i0]) continue;
      id++;
      let cnt = 0;
      const st = [i0];
      lab[i0] = id;
      while (st.length) {
        const i = st.pop()!;
        cnt++;
        const x = i % ow;
        for (const j of [i - 1, i + 1, i - ow, i + ow]) {
          if (j < 0 || j >= n || !r[j] || lab[j]) continue;
          if ((j === i - 1 && x === 0) || (j === i + 1 && x === ow - 1)) continue;
          lab[j] = id;
          st.push(j);
        }
      }
      if (cnt > best) { best = cnt; bestId = id; }
    }
    if (best < 75) return null;
    const m2 = new Uint8Array(n);
    let area = 0, x0 = ow, x1 = 0, y0 = oh, y1 = 0, sy = 0, sl = 0, sr = 0;
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) { const i = y * ow + x; if (lab[i] === bestId) { m2[i] = 1; area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; sy += y; sl += lum[i]; sr += red[i]; } }
    return { m: m2, iou: k0.iou, area, x0, x1, y0, y1, cy: sy / area, lum: sl / area, red: sr / area, origin: "refined" };
  };
  // two neighbouring teeth are often returned as one merged mask: ask again for the gap between accepted teeth, telling the model which teeth are NOT wanted
  {
    const rowY0 = teeth.reduce((a, t) => a + t.cy, 0) / teeth.length;
    for (let round = 0; round < 3; round++) {
      let added = false;
      for (let ix = 0; ix < G; ix++) {
        const fx = 0.04 + (0.92 * ix) / (G - 1);
        const pxx = fx * ow;
        if (teeth.some((t) => pxx >= t.x0 && pxx <= t.x1)) continue;
        const rowYx = rowAt(pxx);
        const pi = Math.min(oh - 1, Math.max(0, Math.floor(rowYx))) * ow + Math.min(ow - 1, Math.floor(pxx));
        if (lum[pi] < lt * 0.9 || red[pi] > rt) continue;
        const negs = [...teeth].sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - pxx) - Math.abs((b.x0 + b.x1) / 2 - pxx)).slice(0, 3).map((t) => ({ x: (t.x0 + t.x1) / 2 / ow, y: t.cy / oh }));
        const k0 = await decodeAt(fx, Math.min(0.98, Math.max(0.02, rowYx / oh)), 0.7, negs);
        let k = k0;
        if (k0 && !okShape(k0)) k = refineResidual(k0, teeth);
        if (!k || !okShape(k) || !(k.lum > lt && k.red < rt)) continue;
        if (Math.abs(k.cy - rowAt((k.x0 + k.x1) / 2)) >= 0.55 * bigH) continue;
        const kw = k.x1 - k.x0 + 1;
        const wMed = teeth.map((t) => t.x1 - t.x0 + 1).sort((a, b) => a - b)[Math.floor(teeth.length / 2)];
        if (kw < 0.4 * wMed || kw > 1.6 * wMed) continue;
        const ov = (t: Cand) => Math.max(0, Math.min(t.x1, k.x1) - Math.max(t.x0, k.x0)) / Math.min(t.x1 - t.x0 + 1, kw);
        if (teeth.some((t) => ov(t) > 0.25)) continue;
        teeth = [...teeth, k].sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
        added = true;
      }
      if (!added) break;
    }
  }
  // teeth the outward probe adds are left out of the row medians used for clipping, so one extra tooth never changes how the others are clipped
  const probeAdded = new Set<Cand>();
  const core = () => { const c = teeth.filter((t) => !probeAdded.has(t)); return c.length >= 3 ? c : teeth; };
  // outer teeth are narrow and shadowed, so the coarse grid often misses them: probe outward along the row
  {
    const overl = (a: Cand, k: Cand) => Math.max(0, Math.min(a.x1, k.x1) - Math.max(a.x0, k.x0)) / Math.max(1, Math.min(a.x1 - a.x0 + 1, k.x1 - k.x0 + 1));
    const wAvg = teeth.reduce((a, t) => a + (t.x1 - t.x0 + 1), 0) / teeth.length;
    const rowY = teeth.reduce((a, t) => a + t.cy, 0) / teeth.length;
    for (const dir of [-1, 1]) {
      for (let step = 0; step < 4; step++) {
        const edge = dir < 0 ? teeth[0] : teeth[teeth.length - 1];
        let added: Cand | null = null;
        // outer teeth sit lower than the row mean when the arch curves, so a probe on the row can land on gum (and return the whole frame): also try lower
        const eh = edge.y1 - edge.y0 + 1;
        for (const [off, yo] of [[0.3, 0], [0.5, 0], [0.7, 0], [0.3, 0.35], [0.5, 0.35], [0.7, 0.35], [0.5, 0.7]] as const) {
          const px = dir < 0 ? edge.x0 - off * wAvg : edge.x1 + off * wAvg;
          const py = rowAt(px) + yo * eh;
          if (px < 2 || px > ow - 2 || py > oh - 2) continue;
          let negPts: { x: number; y: number }[] = [];
          {
            // a negative point on the darker of the two flanking positions (inward toward the neighbour, outward toward the cheek), so the mask is pushed off the non-tooth
            const lumAt = (x: number, y: number) => { const xi = Math.max(0, Math.min(ow - 1, Math.round(x))), yi = Math.max(0, Math.min(oh - 1, Math.round(y))); return lum[yi * ow + xi]; };
            const inX = px - dir * 0.55 * wAvg, outX = px + dir * 0.55 * wAvg;
            const pick = lumAt(inX, py) <= lumAt(outX, py) ? inX : outX;
            if (pick > 1 && pick < ow - 2) negPts = [{ x: pick / ow, y: py / oh }];
          }
          const k = await decodeAt(px / ow, py / oh, 0.6, negPts);
          if (!k) { if ((globalThis as { __samOuter?: number }).__samOuter) perfLog(`outerprobe dir${dir} step${step} off${off},${yo}: NULL (iou<0.6 or area<75) at x${Math.round(px)} y${Math.round(py)}`); continue; }
          const kw = k.x1 - k.x0 + 1, kh = k.y1 - k.y0 + 1;
          const solid = k.area / (kw * kh);
          const gap = dir < 0 ? edge.x0 - k.x1 : k.x0 - edge.x1;
          const ok = k.area > 0.001 * n && k.area < 0.05 * n && solid > 0.45 && kh / kw > 0.5 && kh / kw < 4.5 &&
            kw > 0.3 * wAvg && kw < 1.6 * wAvg && kh < 1.8 * (edge.y1 - edge.y0 + 1) && gap > -0.2 * wAvg && gap < 0.5 * wAvg &&
            !teeth.some((t) => overl(t, k) > 0.25) && k.lum > lt * 0.7 && k.red < rt * 1.3 && Math.abs(k.cy - rowAt((k.x0 + k.x1) / 2)) < 0.7 * kh + 0.3 * (edge.y1 - edge.y0 + 1);
          if ((globalThis as { __samOuter?: number }).__samOuter) {
            const eh0 = edge.y1 - edge.y0 + 1;
            const why = [
              !(k.area > 0.001 * n && k.area < 0.05 * n) && "area", !(solid > 0.45) && "solid", !(kh / kw > 0.5 && kh / kw < 4.5) && "aspect",
              !(kw > 0.3 * wAvg && kw < 1.6 * wAvg) && "width", !(kh < 1.8 * eh0) && "height", !(gap > -0.2 * wAvg && gap < 0.5 * wAvg) && "gap",
              teeth.some((t) => overl(t, k) > 0.25) && "overlap", !(k.lum > lt * 0.7) && "dark", !(k.red < rt * 1.3) && "red",
              !(Math.abs(k.cy - rowAt((k.x0 + k.x1) / 2)) < 0.7 * kh + 0.3 * eh0) && "rowpos",
            ].filter(Boolean).join("+");
            perfLog(`outerprobe dir${dir} step${step} off${off},${yo} at x${Math.round(px)} y${Math.round(py)}: ${ok ? "OK" : "REJ " + why} box x${k.x0}-${k.x1} y${k.y0}-${k.y1} area${k.area} solid${solid.toFixed(2)} asp${(kh / kw).toFixed(2)} wr${(kw / wAvg).toFixed(2)} gap${gap.toFixed(0)}/${wAvg.toFixed(0)} L${k.lum.toFixed(0)}(min${(lt * 0.7).toFixed(0)}) R${k.red.toFixed(2)}(max${(rt * 1.3).toFixed(2)}) iou${k.iou.toFixed(2)}`);
          }
          if (ok) { added = k; break; }
        }
        if (!added) break;
        probeAdded.add(added);
        teeth = [...teeth, added].sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
      }
    }
  }

  // End teeth by luma profile: our own code, no model. The shadowed outer premolars that the point, box and negative-point
  // probes all failed on are still visible as a brightness bump along the row band. Measured on Mohamed's three photos, this
  // finds exactly the ends he marked by hand. Each candidate is then segmented by one prompt at its centre; when the model
  // still returns nothing usable, a provisional box is used and labelled as one.
  // Off by default until the worker path is instrumented: on the main thread this adds the right teeth, but the app's own
  // reading is unchanged on his three photos, so the wiring into the worker is not proven yet. See docs/open-items.md.
  let endProfileCount = 0;
  if (END_PROFILE_ON() && teeth.length >= 3) {
    const medW = [...teeth.map((t) => t.x1 - t.x0 + 1)].sort((a, b) => a - b)[Math.floor(teeth.length / 2)];
    const medL = [...teeth.map((t) => t.lum)].sort((a, b) => a - b)[Math.floor(teeth.length / 2)];
    const medRed = [...teeth.map((t) => t.red)].sort((a, b) => a - b)[Math.floor(teeth.length / 2)];
    const top = Math.round(Math.min(...teeth.map((t) => t.y0))), bottom = Math.round(Math.max(...teeth.map((t) => t.y1)));
    const gray = new Uint8Array(n);
    for (let i = 0; i < n; i++) gray[i] = Math.max(0, Math.min(255, Math.round(lum[i])));
    for (const side of [-1, 1] as const) {
      const edge = side < 0 ? teeth[0] : teeth[teeth.length - 1];
      const rowEnd = side < 0 ? edge.x0 : edge.x1;
      const limit = side < 0 ? rowEnd : ow - 1 - rowEnd;
      const reach = Math.min(limit, Math.round(2.6 * medW));
      if (reach < 6) continue;
      const cands2 = findEndCandidates(gray, ow, oh, { top, bottom, rowEnd, side, reach, medWidth: medW, medLuma: medL });
      for (const c of cands2) {
        // cheek, lip and beard skin can be as bright as enamel along the row band, but they are redder:
        // hold the bump to the same redness ceiling as the outward model probe before it can become a tooth
        let rsum = 0, rcnt = 0;
        for (let x = c.x0; x <= c.x1; x++) for (let y = top; y <= bottom; y++) { const ii = y * ow + x; if (ii >= 0 && ii < n) { rsum += red[ii]; rcnt++; } }
        const cred = rsum / Math.max(1, rcnt);
        // vertical profile around the band: a real end tooth is bounded by darker gum or lip; cheek stays bright
        const bh2 = bottom - top;
        let above = 0, an2 = 0, below = 0, bn2 = 0;
        for (let x = c.x0; x <= c.x1; x++) {
          for (let y = Math.max(0, top - bh2); y < top; y++) { const ii = y * ow + x; if (ii >= 0 && ii < n) { above += lum[ii]; an2++; } }
          for (let y = bottom + 1; y <= Math.min(oh - 1, bottom + bh2); y++) { const ii = y * ow + x; if (ii >= 0 && ii < n) { below += lum[ii]; bn2++; } }
        }
        const aL = above / Math.max(1, an2), bL = below / Math.max(1, bn2);
        // buccal corridor: the columns between the row end and the bump — a real interproximal shadow dips dark
        const gx0 = side < 0 ? c.x1 : rowEnd, gx1 = side < 0 ? rowEnd : c.x0;
        let gMin = 1e9, gSum = 0, gN = 0;
        for (let x = Math.min(gx0, gx1); x <= Math.max(gx0, gx1); x++) { const v = columnLuma(gray, ow, top, bottom, x); if (v < gMin) gMin = v; gSum += v; gN++; }
        const gMean = gSum / Math.max(1, gN);
        // two structural vetoes, measured on the dev photos (docs/open-items.md): a real tooth neighbour has a dark
        // interproximal shadow in the gap, and a real tooth is not bracketed by brighter tissue on both vertical sides
        const gapCols = Math.abs(gx1 - gx0) + 1;
        const gapMinCols = Math.max(4, Math.round(0.15 * medW));
        if (gapCols >= gapMinCols && gMin > 0.7 * medL) { perfLog(`endprofile ${side < 0 ? "left" : "right"}: rejected bump ${c.x0}-${c.x1}, no dark gap (min ${gMin.toFixed(0)} > 0.7*${medL.toFixed(0)})`); continue; }
        if (aL > c.luma && bL > 1.2 * c.luma && !inMouth((c.x0 + c.x1) / 2, rowAt((c.x0 + c.x1) / 2))) { perfLog(`endprofile ${side < 0 ? "left" : "right"}: rejected bump ${c.x0}-${c.x1}, brighter tissue above (${aL.toFixed(0)}) and below (${bL.toFixed(0)}) than in (${c.luma.toFixed(0)}), outside the mouth`); continue; }
        if (cred > rt * 1.3) { perfLog(`endprofile ${side < 0 ? "left" : "right"}: rejected a ${c.width} px bump at ${c.x0}-${c.x1}, too red (${cred.toFixed(3)} > frame ${(rt * 1.3).toFixed(3)}; row-med ${medRed.toFixed(3)})`); continue; }
        const cx2 = (c.x0 + c.x1) / 2;
        const k = await decodeAt(cx2 / ow, Math.min(0.98, Math.max(0.02, rowAt(cx2) / oh)), 0.6);
        const overlaps = !!k && k.x1 >= c.x0 - 2 && k.x0 <= c.x1 + 2 && k.area > 0.0008 * n && k.area < 0.05 * n && (k.y1 - k.y0 + 1) / (k.x1 - k.x0 + 1) > 0.5;
        const tooth: Cand = overlaps && k
          ? { ...k, x0: Math.min(k.x0, c.x0), x1: Math.max(k.x1, c.x1), origin: "endprofile-mask" }
          : (() => {
              // a filled box, not a traced outline: the outline code downstream needs a mask, and an empty one drops the tooth
              const m2 = new Uint8Array(n);
              const y0b = Math.max(0, Math.round(edge.y0)), y1b = Math.min(oh - 1, Math.round(edge.y1));
              const x0b = Math.max(0, c.x0), x1b = Math.min(ow - 1, c.x1);
              for (let y = y0b; y <= y1b; y++) for (let x = x0b; x <= x1b; x++) m2[y * ow + x] = 1;
              return { m: m2, iou: 0.5, area: (x1b - x0b + 1) * (y1b - y0b + 1), x0: x0b, x1: x1b, y0: y0b, y1: y1b, cy: (y0b + y1b) / 2, lum: c.luma, red: cred, origin: "endprofile-box" };
            })();
        // a new end tooth must be its own tooth: not on top of a neighbour and not sharing a centre with one
        const dup = teeth.some((t) => {
          const ov = Math.max(0, Math.min(t.x1, tooth.x1) - Math.max(t.x0, tooth.x0)) / Math.max(1, Math.min(t.x1 - t.x0 + 1, tooth.x1 - tooth.x0 + 1));
          const dc = Math.abs((t.x0 + t.x1) / 2 - (tooth.x0 + tooth.x1) / 2);
          return ov > 0.2 || dc < 0.5 * medW;
        });
        if (dup) continue;
        teeth = [...teeth, tooth].sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
        endProfileCount++;
        perfLog(`endprofile ${side < 0 ? "left" : "right"}: added ${tooth.x0}-${tooth.x1} (${overlaps ? "segmented" : "provisional box"}) from a ${c.width} px bump, ${c.widthShare.toFixed(2)} of a tooth, ${c.lumaShare.toFixed(2)} of the row's brightness, red ${cred.toFixed(3)} vs row-med ${medRed.toFixed(3)}, band y${top}-${bottom}, vert above ${aL.toFixed(0)} in ${c.luma.toFixed(0)} below ${bL.toFixed(0)}, gap min ${gMin.toFixed(0)} mean ${gMean.toFixed(0)} vs medL ${medL.toFixed(0)}`);
      }
    }
  }

  // Interior gap fill: a bright strip between two neighbouring teeth that is wide enough to be a tooth (a narrow tooth the model
  // skipped between two it kept). Needs the strip to be as bright as the row's median tooth in every column (a dark embrasure or
  // shadow fails), and the same dup test as the ends. Gated on the dev border set (no photo worse).
  let gapAdded = 0;
  if ((globalThis as { __samGapFill?: number }).__samGapFill !== 0 && teeth.length >= 4) {
    const medW2 = [...teeth.map((t) => t.x1 - t.x0 + 1)].sort((a, b) => a - b)[Math.floor(teeth.length / 2)];
    const medL2 = [...teeth.map((t) => t.lum)].sort((a, b) => a - b)[Math.floor(teeth.length / 2)];
    for (let i = 0; i + 1 < teeth.length; i++) {
      const a = teeth[i], b = teeth[i + 1], gap = b.x0 - a.x1 - 1;
      if (gap < 0.3 * medW2 || gap > 1.3 * medW2) continue;
      const y0g = Math.round(Math.max(a.y0, b.y0)), y1g = Math.round(Math.min(a.y1, b.y1));
      if (y1g - y0g < 6) continue;
      let ok2 = true, sum = 0;
      for (let x = a.x1 + 1; x <= b.x0 - 1; x++) {
        let cs = 0; for (let y = y0g; y <= y1g; y++) cs += lum[y * ow + x];
        const cm = cs / (y1g - y0g + 1); sum += cm;
        if (cm < 0.7 * medL2) { ok2 = false; break; }
      }
      if (!ok2 || sum / Math.max(1, gap) < 0.85 * medL2) continue;
      const gx0 = Math.max(0, a.x1 - 1), gx1 = Math.min(ow - 1, b.x0 + 1);
      const m3 = new Uint8Array(n);
      for (let y = Math.round(Math.min(a.y0, b.y0)); y <= Math.round(Math.max(a.y1, b.y1)); y++) for (let x = gx0 + 2; x <= gx1 - 2; x++) if (y >= 0 && y < oh) m3[y * ow + x] = 1;
      const tooth: Cand = { m: m3, iou: 0.5, area: (gx1 - gx0 - 3) * (Math.round(Math.max(a.y1, b.y1)) - Math.round(Math.min(a.y0, b.y0)) + 1), x0: gx0 + 2, x1: gx1 - 2, y0: Math.round(Math.min(a.y0, b.y0)), y1: Math.round(Math.max(a.y1, b.y1)), cy: (a.cy + b.cy) / 2, lum: sum / Math.max(1, gap), red: a.red, origin: "gapfill" };
      teeth = [...teeth.slice(0, i + 1), tooth, ...teeth.slice(i + 1)];
      gapAdded++; i++;
      perfLog(`gapfill: added box x${tooth.x0}-${tooth.x1} between x${a.x0}-${a.x1} and x${b.x0}-${b.x1} (gap ${gap}px of a ${medW2}px tooth)`);
    }
  }

  // Measurement only, no selection change: ask the decoder a second time at points the caller names, low in a tooth's own
  // columns, and log what mask comes back. The canine's cusp tip is missing from the mask it gets from its single point, and
  // this is the cheapest way to find out whether the decoder can see the tip at all before anything is rebuilt.
  {
    const sp = (globalThis as { __secondProbe?: [number, number][] }).__secondProbe;
    if (sp && sp.length) for (const [px2, py2] of sp) {
      const c2 = await decodeAt(px2 / ow, Math.min(0.98, Math.max(0.02, py2 / oh)), 0.5);
      const near = c2 ? teeth.filter((t) => Math.min(t.x1, c2.x1) >= Math.max(t.x0, c2.x0)) : [];
      perfLog(`secondpoint ${px2},${py2}: ${c2 ? `box x${c2.x0}-${c2.x1} y${c2.y0}-${c2.y1} bottom ${c2.y1} area ${c2.area}` : "no mask"}`
        + (near.length ? `; overlaps ${near.map((t) => `x${t.x0}-${t.x1} by ${Math.min(t.x1, c2!.x1) - Math.max(t.x0, c2!.x0) + 1} px`).join(", ")}` : "; overlaps nothing in the row"));
    }
  }
  // the finder needs 3 teeth in the row, but only after the re-ask and the outward probe had a chance to find the rest (a decayed tooth often fails the first pass)
  perfLog(`pass ${sw}x${sh}: row has ${teeth.length}: ${teeth.map((t) => `x${t.x0}-${t.x1} y${t.y0}-${t.y1}`).join(" | ")}`);
  if (teeth.length < 3) { perfLog(`pass ${sw}x${sh}: refused, only ${teeth.length} tooth/teeth in the row (3 needed)`); return null; }

  // Incisal-edge snap: along the centre columns of each upper tooth the incisal edge is the strongest bright-to-dark step in the
  // lower 60% of the box. When that step is the box's own bottom row on a tooth that already hangs below the row's median bottom
  // (the mask has run onto the lower tooth), the strongest step above the bottom row is used instead. Clip only, never extends.
  // Measured on three clean close-ups against his red incisal lines (see docs/open-items.md). NEITHER-sourced 0.1 factor: it is a
  // knife-edge fit to 18 boxes, so it is gated on the dev table and never trusted beyond it.
  if (!(globalThis as { __noSnap?: boolean }).__noSnap && teeth.length >= 4) {
    const w2 = Math.max(2, Math.round(ow / 256));
    const hs0 = core().map((t) => t.y1 - t.y0 + 1).sort((a, b) => a - b), medH0 = hs0[Math.floor(hs0.length / 2)];
    const bs0 = core().map((t) => t.y1).sort((a, b) => a - b), medB0 = bs0[Math.floor(bs0.length / 2)];
    const stepBest = (prof: number[], lo: number, hi: number) => {
      let bd = -1e9, by = -1;
      for (let y = lo; y <= hi; y++) {
        let a = 0, b = 0;
        for (let k = 1; k <= w2; k++) { a += prof[y - k]; b += prof[y + k - 1]; }
        const d = (a - b) / w2;
        if (d > bd) { bd = d; by = y; }
      }
      return { bd, by };
    };
    for (const t of teeth) {
      const h = t.y1 - t.y0 + 1, cx = Math.round((t.x0 + t.x1) / 2), hw = Math.max(3, Math.round((t.x1 - t.x0) / 4));
      const prof: number[] = [];
      for (let y = 0; y < oh; y++) { let sum = 0, c = 0; for (let x = cx - hw; x < cx + hw; x++) if (x >= 0 && x < ow) { sum += lum[y * ow + x]; c++; } prof.push(c ? sum / c : 0); }
      const lo = Math.max(w2, Math.round(t.y0 + 0.4 * h));
      let { bd, by } = stepBest(prof, lo, Math.min(oh - w2 - 1, t.y1));
      if (by > t.y1 - 0.1 * h && t.y1 > medB0 + 0.1 * medH0) {
        const r = stepBest(prof, lo, Math.min(oh - w2 - 1, Math.round(t.y1 - 0.1 * h)));
        if (r.by > 0) { bd = r.bd; by = r.by; }
      }
      if (by > 0 && bd > 3 && t.y1 - by > 0.08 * h) {
        let area = 0, sy = 0, y1n = t.y0;
        for (let y = t.y0; y <= by; y++) for (let x = t.x0; x <= t.x1; x++) if (t.m[y * ow + x]) { area++; sy += y; if (y > y1n) y1n = y; }
        if (area > 0.25 * t.area) {
          for (let y = by + 1; y <= t.y1; y++) for (let x = t.x0; x <= t.x1; x++) t.m[y * ow + x] = 0;
          perfLog(`snap: tooth x${t.x0}-${t.x1} y1 ${t.y1} -> ${y1n} (step ${bd.toFixed(0)})`);
          t.y1 = y1n; t.area = area; t.cy = sy / area;
        }
      }
    }
  }

  // Row hygiene (measured on Mohamed's annotated close-ups, see docs/open-items.md): (1) two boxes sitting on the same tooth,
  // (2) an upper tooth whose mask runs down past the incisal edge over the lower tooth, (3) a sliver far from the row.
  // Each rule only removes or shortens; nothing is added.
  if (!(globalThis as { __noHygiene?: boolean }).__noHygiene && teeth.length >= 4) {
    // (1) duplicates: x-overlap over 92% of the narrower box and y-overlap over 50% of the shorter one: keep the larger area
    for (let i = teeth.length - 1; i >= 0 && teeth.length > 3; i--) {
      const a = teeth[i];
      const dup = teeth.some((b, j) => {
        if (j === i) return false;
        const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1, oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1;
        return ox > 0.92 * Math.min(a.x1 - a.x0 + 1, b.x1 - b.x0 + 1) && oy > 0.5 * Math.min(a.y1 - a.y0 + 1, b.y1 - b.y0 + 1) && (b.area > a.area || (b.area === a.area && j < i));
      });
      if (dup) { perfLog(`hygiene: dropped duplicate tooth x${a.x0}-${a.x1} y${a.y0}-${a.y1}`); teeth.splice(i, 1); }
    }
    // (3) far sliver: an end tooth narrower than 0.7 of the median width and farther than 1.5 median widths from its neighbour
    const widths = core().map((t) => t.x1 - t.x0 + 1).sort((a, b) => a - b), medW2 = widths[Math.floor(widths.length / 2)];
    teeth.sort((a, b) => a.x0 - b.x0);
    for (const end of [0, 1]) {
      if (teeth.length <= 3) break;
      const i = end === 0 ? 0 : teeth.length - 1, t = teeth[i], nb = end === 0 ? teeth[1] : teeth[teeth.length - 2];
      const gap = end === 0 ? nb.x0 - t.x1 : t.x0 - nb.x1;
      if (t.x1 - t.x0 + 1 < 0.7 * medW2 && gap > 1.5 * medW2) { perfLog(`hygiene: dropped far sliver x${t.x0}-${t.x1}`); teeth.splice(i, 1); }
    }
    // (2) overshoot: height over 1.15x the median and bottom more than 0.15 median heights below the median bottom
    const hs = core().map((t) => t.y1 - t.y0 + 1).sort((a, b) => a - b), medH = hs[Math.floor(hs.length / 2)];
    const bs = core().map((t) => t.y1).sort((a, b) => a - b), medB = bs[Math.floor(bs.length / 2)];
    for (const t of teeth) {
      if (t.y1 - t.y0 + 1 > 1.15 * medH && t.y1 > medB + 0.15 * medH) {
        const cut = Math.round(medB + 0.1 * medH);
        let area = 0, sy = 0, y1n = t.y0;
        for (let y = t.y0; y <= t.y1; y++) for (let x = t.x0; x <= t.x1; x++) { const i = y * ow + x; if (y > cut) t.m[i] = 0; else if (t.m[i]) { area++; sy += y; if (y > y1n) y1n = y; } }
        perfLog(`hygiene: clipped overshoot x${t.x0}-${t.x1} y1 ${t.y1} -> ${y1n}`);
        if (area > 0) { t.y1 = y1n; t.area = area; t.cy = sy / area; }
      }
    }
  }

  // masks often leak a little into the dark gap beside the tooth (a diastema, a shadow): trim edge columns that are clearly darker than the tooth
  for (const t of teeth) {
    const med = (() => { const v: number[] = []; for (let i = 0; i < n; i++) if (t.m[i]) v.push(lum[i]); v.sort((a, b) => a - b); return v[Math.floor(v.length / 2)] || 0; })();
    const colMean = (x: number) => { let sum = 0, c = 0; for (let y = t.y0; y <= t.y1; y++) { const i = y * ow + x; if (t.m[i]) { sum += lum[i]; c++; } } return c ? sum / c : -1; };
    const colCnt = (x: number) => { let c = 0; for (let y = t.y0; y <= t.y1; y++) if (t.m[y * ow + x]) c++; return c; };
    const maxTrim = Math.round(0.2 * (t.x1 - t.x0 + 1));
    let l = 0;
    while (l < maxTrim && colMean(t.x0 + l) < 0.72 * med) l++;
    let r = 0;
    while (r < maxTrim && colMean(t.x1 - r) < 0.72 * med) r++;
    if (l || r) {
      for (let y = t.y0; y <= t.y1; y++) {
        for (let k = 0; k < l; k++) t.m[y * ow + t.x0 + k] = 0;
        for (let k = 0; k < r; k++) t.m[y * ow + t.x1 - k] = 0;
      }
      t.x0 += l; t.x1 -= r;
    }
    void colCnt;
  }

  // labels in canvas coordinates; smaller masks win overlaps
  const labels = new Int32Array(canvas.width * canvas.height);
  const order = teeth.map((t, i) => ({ t, id: i + 1 })).sort((a, b) => b.t.area - a.t.area);
  for (let y = 0; y < rh; y++) {
    const sy2 = Math.min(oh - 1, Math.floor(y * sc * Q));
    for (let x = 0; x < rw; x++) {
      const si = sy2 * ow + Math.min(ow - 1, Math.floor(x * sc * Q));
      for (const o of order) if (o.t.m[si]) labels[(y + ry) * canvas.width + (x + rx)] = o.id;
    }
  }
  const boxes = teeth.map((t) => ({ x0: rx + t.x0 / (sc * Q), x1: rx + t.x1 / (sc * Q), y0: ry + t.y0 / (sc * Q), y1: ry + t.y1 / (sc * Q) }));
  const ext = boxes.flatMap((b) => [b.x0, b.x1]).sort((a, b) => a - b);
  const tol = 6 * (rw / 1280);
  const groups: number[][] = [];
  for (const x of ext) {
    if (groups.length && x - groups[groups.length - 1][groups[groups.length - 1].length - 1] <= tol) groups[groups.length - 1].push(x);
    else groups.push([x]);
  }
  const borders = groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
  const upBottom = teeth.reduce((a, t) => a + t.y1, 0) / teeth.length;
  const lowerBoxes = [...rowLow, ...keep]
    .filter((k, i, arr) => arr.indexOf(k) === i && okShape(k) && k.lum > lt * 0.8 && k.red < rt * 1.2 && !teeth.includes(k) && k.cy > upBottom - 0.1 * bigH && k.y0 > upBottom - 0.35 * bigH)
    .map((t) => ({ x0: rx + t.x0 / (sc * Q), x1: rx + t.x1 / (sc * Q), y0: ry + t.y0 / (sc * Q), y1: ry + t.y1 / (sc * Q) }))
    .sort((a, b) => a.x0 - b.x0);
  // Row provenance. Nothing downstream recorded what a box was made from, so the row a measurement is taken on could not be
  // reconstructed from any log. This prints every box the pass hands on, with its origin, and the tally by origin. A box with
  // no recorded origin prints as unknown rather than being assumed to be a detection.
  {
    const byOrigin: Record<string, number> = {};
    teeth.forEach((t) => { const o = t.origin ?? "unknown"; byOrigin[o] = (byOrigin[o] ?? 0) + 1; });
    const tally = Object.entries(byOrigin).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
    perfLog(`row provenance: ${teeth.length} boxes (${tally}): ${teeth.map((t, i) => { const b = boxes[i]; return `x${Math.round(b.x0)}-${Math.round(b.x1)} y${Math.round(b.y0)}-${Math.round(b.y1)} ${t.origin ?? "unknown"}`; }).join(" | ")}`);
  }
  return { labels, w: canvas.width, h: canvas.height, count: teeth.length, boxes, lowerBoxes, upperRowSuspect, borders, ms: performance.now() - t0, endProfileAdded: endProfileCount };
}

/**
 * Fit one tooth to a box the user gave (an added end tooth or a dragged handle). One encoder pass on the box plus margin, one
 * decoder call with the box as the prompt. Returns the outline as a star-shaped polygon in the given canvas's coordinates, or
 * null when the model returns nothing usable. The caller decides whether it fits; nothing here is a finding.
 */
export async function samFitBox(canvas: Cvs, box: SamBox, side?: number): Promise<{ poly: { x: number; y: number }[]; iou: number; areaFrac: number; widthFrac: number; bbox?: { x0: number; y0: number; x1: number; y1: number; sw: number; sh: number; sc: number; mdLen: number; emb: number } } | null> {
  noteSamUse();
  try {
    return await samFitBoxInner(canvas, box, side);
  } finally {
    releaseSamWhenIdle();
  }
}

async function samFitBoxInner(canvas: Cvs, box: SamBox, side?: number): Promise<{ poly: { x: number; y: number }[]; iou: number; areaFrac: number; widthFrac: number; bbox?: { x0: number; y0: number; x1: number; y1: number; sw: number; sh: number; sc: number; mdLen: number; emb: number } } | null> {
  const { enc, dec } = await load();
  // Scale the crop to the same side the finder uses for a whole photo. Prompts and the mask come back in the encoder
  // frame, so a crop encoded at its own small size put the mask in the wrong place: measured on ex7, the mask landed
  // 62-82 px off and every fit was rejected. Upscaled to 1024 the same crop fits the tooth (7.6 px mean, 21 px max).
  const sc = (side || SAM_SIDE()) / Math.max(canvas.width, canvas.height);
  const sw = Math.max(32, Math.round(canvas.width * sc)), sh = Math.max(32, Math.round(canvas.height * sc));
  const c = mkCanvas(); c.width = sw; c.height = sh;
  const cx = c.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(canvas, 0, 0, sw, sh);
  const px = cx.getImageData(0, 0, sw, sh).data;
  const img = new Float32Array(sw * sh * 3);
  for (let i = 0; i < sw * sh; i++) { img[i * 3] = px[i * 4]; img[i * 3 + 1] = px[i * 4 + 1]; img[i * 3 + 2] = px[i * 4 + 2]; }
  const emb = (await enc.run({ input_image: new ort.Tensor("float32", img, [sh, sw, 3]) })).image_embeddings;
  const bx0 = box.x * sc, by0 = box.y * sc, bx1 = (box.x + box.w) * sc, by1 = (box.y + box.h) * sc;
  // The decoder in this bundle takes point prompts only (box labels 2/3 returned a small confident fragment: measured
  // on ex7, 4 teeth, 0.06-0.14 of the box, all rejected). Five positive points inside the box mark the tooth instead.
  const P = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]];
  const out = await dec.run({
    image_embeddings: emb,
    point_coords: new ort.Tensor("float32", Float32Array.from(P.flatMap(([u, v]) => [bx0 + (bx1 - bx0) * u, by0 + (by1 - by0) * v])), [1, P.length, 2]),
    point_labels: new ort.Tensor("float32", Float32Array.from(P.map(() => 1)), [1, P.length]),
    mask_input: new ort.Tensor("float32", new Float32Array(256 * 256), [1, 1, 256, 256]),
    has_mask_input: new ort.Tensor("float32", Float32Array.from([0]), [1]),
    orig_im_size: new ort.Tensor("float32", Float32Array.from([sh, sw]), [2]),
  });
  const iou = (out.iou_predictions.data as Float32Array)[0];
  const md = out.masks.data as Float32Array;
  let area = 0, sx = 0, sy = 0, x0 = sw, x1 = 0, y0 = sh, y1 = 0;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (md[y * sw + x] > 0) { area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (area < 50) return null;
  const mx = sx / area, my = sy / area, N = 36, poly: { x: number; y: number }[] = [];
  const diag = Math.hypot(sw, sh);
  for (let k = 0; k < N; k++) {
    const a = (k / N) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    let last = 0, gap = 0;
    for (let r = 1; r < diag; r++) {
      const x = Math.round(mx + dx * r), y = Math.round(my + dy * r);
      if (x < 0 || y < 0 || x >= sw || y >= sh) break;
      if (md[y * sw + x] > 0) { last = r; gap = 0; } else if (++gap > 4) break;
    }
    poly.push({ x: (mx + dx * last) / sc, y: (my + dy * last) / sc });
  }
  return { poly, iou, areaFrac: area / sc / sc / Math.max(1, box.w * box.h), widthFrac: (x1 - x0 + 1) / sc / Math.max(1, box.w), bbox: { x0, y0, x1, y1, sw, sh, sc, mdLen: md.length, emb: (emb.data as Float32Array).length } };
}

/** A result found only by a fallback must show at least this many upper teeth, else the frame stays refused (ex8 fallback gave 3 teeth, 2 of 10 borders right, 91 px median error: worse than refusing). NEITHER-sourced. */
const MIN_FALLBACK_TEETH = 5;

/** Box around the biggest bright, low-red blob (tooth-like colour), padded. Used only when no face ROI is known. NEITHER-sourced thresholds. */
function autoToothRoi(canvas: Cvs): SamBox | null {
  const w = 160, h = Math.max(8, Math.round((canvas.height / canvas.width) * 160));
  const c = mkCanvas();
  c.width = w; c.height = h;
  const cx = c.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(canvas, 0, 0, w, h);
  const d = cx.getImageData(0, 0, w, h).data;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    m[i] = l > 120 && (r - g) / (l + 1) < 0.3 && (r - b) / (l + 1) < 0.6 ? 1 : 0;
  }
  const seen = new Uint8Array(w * h);
  let best: { n: number; x0: number; x1: number; y0: number; y1: number } | null = null;
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || seen[s]) continue;
    const st = [s]; seen[s] = 1;
    let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (st.length) {
      const p = st.pop()!;
      const x = p % w, y = (p / w) | 0;
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const q of [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1]) {
        if (q < 0 || q >= w * h || seen[q] || !m[q]) continue;
        if ((q % w === 0 && p % w === w - 1) || (q % w === w - 1 && p % w === 0)) continue;
        seen[q] = 1; st.push(q);
      }
    }
    if (!best || n > best.n) best = { n, x0, x1, y0, y1 };
  }
  if (!best || best.n < 0.01 * w * h) return null;
  const k = canvas.width / w;
  const bw = (best.x1 - best.x0 + 1) * k, bh = (best.y1 - best.y0 + 1) * k;
  const x = Math.max(0, best.x0 * k - 0.15 * bw), y = Math.max(0, best.y0 * k - 0.25 * bh);
  return { x, y, w: Math.min(canvas.width - x, bw * 1.3), h: Math.min(canvas.height - y, bh * 1.5) };
}

/**
 * samTeeth with fallbacks for a refused frame: (1) retry at 0.8x and 1.25x (the finder is size-sensitive),
 * (2) with no face ROI, retry inside an automatic tooth-colour ROI, at those scales too.
 */
/**
 * BACKSTOP ON THE CANDIDATE COUNT, chosen and stated, not derived.
 *
 * Candidate counts measured on the frames in hand, from the app's own decode line: clinical-sample.png 35 then 15, image-f0805b96
 * 27, image-27fdc893 95, image-3b8772ff 82 then 80. The highest on a frame that completes is 95, so the bound is set at 150: a
 * frame in hand would have to grow by more than half again to reach it.
 *
 * WHAT IT DOES NOT DO, stated here so nobody reads it as the crash fix: image-3b8772ff dies at 80 to 82 candidates, below this
 * bound, so this does not address that crash. It is a guard against unbounded candidate growth - a renderer that dies gives the
 * dentist nothing, a refusal that names the cause tells them what to fix - and the crash needs its own fix in the second-pass
 * path (whether the first pass's masks are released, and whether a second pass should be skipped when the first is large).
 */
export const MAX_CANDIDATES = 150;

export { perfLog, getPerf } from "./perfLog";


/** Adds teeth the enhanced pass found that sit clear of every tooth already found (under 25% box overlap), in the same row band. Never moves or removes a tooth from the first pass. */
function mergeExtra(a: SamTeeth, b: SamTeeth): SamTeeth {
  if (a.w !== b.w || a.h !== b.h) return a;
  const medW = [...a.boxes].map((x) => x.x1 - x.x0).sort((p, q) => p - q)[Math.floor(a.boxes.length / 2)];
  const rowY0 = Math.min(...a.boxes.map((x) => x.y0)), rowY1 = Math.max(...a.boxes.map((x) => x.y1));
  const add: number[] = [];
  // Every box the second pass hands over ends somewhere, and until now only the accepted ones were visible: the count line
  // said "band found 7, merged to 8" and nothing said what happened to the five that were not added. The reason is written
  // at the branch that rejects the box, so the line cannot disagree with the branch it describes.
  const why: string[] = b.boxes.map(() => "");
  b.boxes.forEach((bx, i) => {
    const w = bx.x1 - bx.x0;
    if (w < 0.35 * medW) { why[i] = `width ${w.toFixed(0)} under 0.35 x median ${medW.toFixed(0)}`; return; }
    if (w > 1.5 * medW) { why[i] = `width ${w.toFixed(0)} over 1.5 x median ${medW.toFixed(0)}`; return; }
    const cy = (bx.y0 + bx.y1) / 2;
    const cxm = (bx.x0 + bx.x1) / 2;
    if (cxm > Math.min(...a.boxes.map((x) => x.x0)) + 0.2 * medW && cxm < Math.max(...a.boxes.map((x) => x.x1)) - 0.2 * medW) { why[i] = "not an end tooth: its centre is inside the first pass's row"; return; } // end teeth only
    if (cy < rowY0 - 0.1 * (rowY1 - rowY0) || cy > rowY1) { why[i] = "outside the row band"; return; }
    for (const ab of a.boxes) { const ov = Math.min(ab.x1, bx.x1) - Math.max(ab.x0, bx.x0); if (ov > 0.25 * Math.min(w, ab.x1 - ab.x0)) { why[i] = `overlaps a first-pass box (${ov.toFixed(0)} px, over 25% of the narrower)`; return; } }
    for (const j of add) { const o = b.boxes[j]; const ov = Math.min(o.x1, bx.x1) - Math.max(o.x0, bx.x0); if (ov > 0.25 * Math.min(w, o.x1 - o.x0)) { why[i] = `overlaps pass-2 box ${j + 1}, already added`; return; } }
    why[i] = "added as a new box";
    add.push(i);
  });
  perfLog(`second pass box fate: ${b.boxes.length} in, ${add.length} added, ${b.boxes.length - add.length} not added: ${b.boxes.map((bx, i) => `#${i + 1} x${bx.x0.toFixed(0)}-${bx.x1.toFixed(0)} ${why[i]}`).join(" | ")}`);
  if (!add.length) return a;
  const recs = a.boxes.map((bx, i) => ({ bx, src: a, id: i + 1 })).concat(add.map((i) => ({ bx: b.boxes[i], src: b, id: i + 1 })));
  recs.sort((p, q) => p.bx.x0 - q.bx.x0);
  const labels = new Int32Array(a.labels.length);
  recs.forEach((r, k) => { const L = r.src.labels; for (let p = 0; p < L.length; p++) if (L[p] === r.id && !labels[p]) labels[p] = k + 1; });
  const ext = recs.flatMap((r) => [r.bx.x0, r.bx.x1]).sort((p, q) => p - q);
  const tol = 6 * (a.w / 1280);
  const groups: number[][] = [];
  for (const x of ext) { if (groups.length && x - groups[groups.length - 1][groups[groups.length - 1].length - 1] <= tol) groups[groups.length - 1].push(x); else groups.push([x]); }
  perfLog(`enhanced merge added ${add.length} tooth/teeth`);
  return { ...a, labels, count: recs.length, boxes: recs.map((r) => r.bx), borders: groups.map((g) => g.reduce((p, q) => p + q, 0) / g.length) };
}
/** EXPERIMENT (revert before any deploy): adds teeth a row-band pass found that sit clear of every tooth already found,
 * anywhere in the row, not only at the ends. Width, row and overlap limits are the same as mergeExtra. */
/** EXPERIMENT (revert before any deploy): cut the label map where a band pass found the tooth edge that the full-frame
 * pass merged away. Keeps every full-frame tooth; only a host mask at least 1.6x wider than the band tooth is cut. */
function splitWithBand(a: SamTeeth, b: SamTeeth, by: number): SamTeeth {
  // labels and boxes from samTeeth are already in canvas coordinates, whatever roi it was given.
  void by;
  if (a.w !== b.w || !a.boxes.length) return a;
  const medW = [...a.boxes].map((x) => x.x1 - x.x0).sort((p, q) => p - q)[Math.floor(a.boxes.length / 2)];
  const rowY0 = Math.min(...a.boxes.map((x) => x.y0)), rowY1 = Math.max(...a.boxes.map((x) => x.y1));
  const labels = Int32Array.from(a.labels);
  let next = a.count + 1;
  const used = new Set<number>();
  let cuts = 0;
  for (let bid = 1; bid <= b.count; bid++) {
    const bb0 = b.boxes[bid - 1];
    if (!bb0) continue;
    const bb = bb0;
    const wb = bb.x1 - bb.x0;
    if (wb < 0.35 * medW || wb > 1.5 * medW) continue;
    const cy = (bb.y0 + bb.y1) / 2;
    if (cy < rowY0 - 0.15 * (rowY1 - rowY0) || cy > rowY1 + 0.15 * (rowY1 - rowY0)) continue;
    const cnt = new Map<number, number>();
    let total = 0;
    for (let p = 0; p < b.labels.length; p++) {
      if (b.labels[p] !== bid) continue;
      total++;
      const h = a.labels[p];
      if (h) cnt.set(h, (cnt.get(h) || 0) + 1);
    }
    if (!total) continue;
    let host = 0, best = 0;
    cnt.forEach((v, k) => { if (v > best) { best = v; host = k; } });
    if (!host || best < 0.5 * total || used.has(host)) continue;
    const hb = a.boxes[host - 1];
    if (!hb || hb.x1 - hb.x0 < 1.6 * wb) continue;
    let cut = 0;
    for (let p = 0; p < b.labels.length; p++) {
      if (b.labels[p] !== bid) continue;
      if (labels[p] === host) { labels[p] = next; cut++; }
    }
    if (cut < 0.15 * total) continue;
    used.add(host); next++; cuts++;
  }
  if (!cuts) return a;
  const box = new Map<number, { x0: number; x1: number; y0: number; y1: number }>();
  for (let p = 0; p < labels.length; p++) {
    const L = labels[p];
    if (!L) continue;
    const x = p % a.w, y = (p - x) / a.w;
    const r = box.get(L);
    if (!r) box.set(L, { x0: x, x1: x, y0: y, y1: y });
    else { if (x < r.x0) r.x0 = x; if (x > r.x1) r.x1 = x; if (y < r.y0) r.y0 = y; if (y > r.y1) r.y1 = y; }
  }
  const order = Array.from(box.entries()).filter(([, r]) => r.x1 - r.x0 >= 0.12 * medW).sort((p, q) => p[1].x0 - q[1].x0);
  const remap = new Map<number, number>();
  order.forEach(([L], i) => remap.set(L, i + 1));
  for (let p = 0; p < labels.length; p++) { const L = labels[p]; if (!L) continue; labels[p] = remap.get(L) || 0; }
  const boxes = order.map(([, r]) => r);
  const ext = boxes.flatMap((r) => [r.x0, r.x1]).sort((p, q) => p - q);
  const tol = 6 * (a.w / 1280);
  const groups: number[][] = [];
  for (const x of ext) { if (groups.length && x - groups[groups.length - 1][groups[groups.length - 1].length - 1] <= tol) groups[groups.length - 1].push(x); else groups.push([x]); }
  perfLog(`row-band cut: ${cuts} mask(s) cut at the band edge, ${boxes.length} teeth`);
  return { ...a, labels, count: boxes.length, boxes, borders: groups.map((g) => g.reduce((p, q) => p + q, 0) / g.length) };
}

export async function samTeethRobust(canvas: Cvs, roi?: SamBox | null, onProgress?: (f: number) => void, mouth?: { x: number; y: number }[] | null): Promise<SamTeeth | null> {
  noteSamUse();
  try {
    return await samTeethRobustInner(canvas, roi, onProgress, mouth);
  } finally {
    releaseSamWhenIdle();
  }
}

async function samTeethRobustInner(canvas: Cvs, roi?: SamBox | null, onProgress?: (f: number) => void, mouth?: { x: number; y: number }[] | null): Promise<SamTeeth | null> {
  (globalThis as { __samPerf?: string[] }).__samPerf = [];
  const tStart = performance.now();
  // Total budget: a retry starts only while under 40 s, so a slow device or a heavy frame ends in an honest refusal, not a multi-minute wait. NEITHER-sourced.
  const underBudget = () => performance.now() - tStart < 40000;
  const first = await samTeeth(canvas, roi, onProgress, mouth);
  perfLog(`second pass gate: first pass found ${first ? first.count : "nothing"}, ${Math.round(performance.now() - tStart)} ms elapsed, budget 40000 ms`);
  // EXPERIMENT (revert before any deploy): a second pass on the row band the first pass found, then a conservative merge.
  if (first && first.count >= 3 && underBudget()) {
    const y0 = Math.min(...first.boxes.map((b) => b.y0)), y1 = Math.max(...first.boxes.map((b) => b.y1));
    const pad = Math.round(0.18 * (y1 - y0));
    const by = Math.max(0, Math.round(y0) - pad), bh = Math.min(canvas.height - by, Math.round(y1 - y0) + 2 * pad);
    perfLog(`second pass band: boxes y${y0}-${y1}, band y${by}+${bh}, canvas ${canvas.width}x${canvas.height}, threshold ${Math.round(0.15 * canvas.height)}`);
    if (bh > 0.15 * canvas.height) {
      onProgress?.(1.2);
      perfLog(`second pass: band y${by}-${by + bh} of ${canvas.height}, first pass found ${first.count} teeth, ${first.boxes.length} boxes`);
      try {
        const band = await samTeeth(canvas, { x: 0, y: by, w: canvas.width, h: bh }, undefined, mouth);
        if (band) {
          const out = splitWithBand(first, band, by);
          perfLog(`second pass result: band found ${band.count}, merged to ${out.count} teeth, ${out.boxes.length} boxes (first had ${first.boxes.length})`);
          return out;
        }
        perfLog("second pass result: band pass returned nothing, first result kept");
      } catch { perfLog("second pass result: band pass threw, first result kept"); }
      return first;
    }
  }
  if (first && first.count < 8 && (globalThis as { __enhMerge?: number }).__enhMerge === 1 && underBudget()) {
    const g = globalThis as { __enh?: number }; g.__enh = 1;
    try { const e = await samTeeth(canvas, roi); if (e) return mergeExtra(first, e); } catch { /* keep the first result */ } finally { g.__enh = 0; }
  }
  if (first) return first;
  if (underBudget()) {
    onProgress?.(1.5);
    const g = globalThis as { __sharpen?: boolean }; g.__sharpen = true;
    try { const sh = await samTeeth(canvas, roi, undefined, mouth); if (sh && sh.count >= MIN_FALLBACK_TEETH) return sh; } finally { g.__sharpen = false; }
  }
  const scaled = (f: number) => {
    const c2 = mkCanvas();
    c2.width = Math.round(canvas.width * f); c2.height = Math.round(canvas.height * f);
    c2.getContext("2d")!.drawImage(canvas, 0, 0, c2.width, c2.height);
    return c2;
  };
  for (const f of [0.8, 1.25]) {
    if (!underBudget()) break;
    onProgress?.(1.5); // sentinel: the first pass is over and a retry has started (the screen says so instead of sitting on 100%)
    const r = await samTeeth(scaled(f), roi ? { x: roi.x * f, y: roi.y * f, w: roi.w * f, h: roi.h * f } : null, undefined, mouth ? mouth.map((p) => ({ x: p.x * f, y: p.y * f })) : null);
    if (r && r.count >= MIN_FALLBACK_TEETH) return { ...r, scale: f };
  }
  if (!roi && underBudget()) {
    const a = autoToothRoi(canvas);
    if (a) {
      for (const f of [1]) { // one attempt only: each finder run costs 10 to 15 s, so fallbacks are capped at 3 extra runs
        const r = await samTeeth(f === 1 ? canvas : scaled(f), { x: a.x * f, y: a.y * f, w: a.w * f, h: a.h * f });
        if (r && r.count >= MIN_FALLBACK_TEETH) return { ...r, scale: f };
      }
    }
  }
  return null;
}
