import type { SamTeeth, SamBox } from "./samTeeth";
import { ensureSamFiles } from "./modelStore";
import { samTeethRobust, preloadSam as preloadMain, getSamStage } from "./samTeeth";

let worker: Worker | null | undefined;
let seq = 0;
function get(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return (worker = null);
    worker = new Worker(new URL("./samWorker.ts", import.meta.url), { type: "module" });
    // S3.3: a worker that frees its sessions while idle says so, so the release is visible (and testable) rather than
    // being an invisible memory decision. The worker is replaced on the next reading, so this log lives on the page.
    worker.addEventListener("message", (e: MessageEvent) => {
      const d = e.data as { samReleased?: boolean; idleMs?: number } | undefined;
      if (!d?.samReleased) return;
      const g = globalThis as { __samReleaseLog?: { idleMs: number; at: number }[] };
      (g.__samReleaseLog ||= []).push({ idleMs: d.idleMs ?? 0, at: Date.now() });
    });
  } catch { worker = null; }
  return worker;
}

/** Warm the models in the background. */
export function preloadSam(): void {
  // download first (progress, stall retry, kept on the device), then start the engine
  void ensureSamFiles().then(() => {
    const w = get();
    if (w) w.postMessage({ type: "preload" });
    else preloadMain();
  }).catch(() => { /* the reading step shows the real download error */ });
}

export interface SamAttempt { label: string; ok: boolean; stage?: string; error?: string; env?: string; ms: number }
/** What each try did, so the screen can show the real stage and error instead of a generic notice. */
// What the clinical UI receives about a reading: which attempts ran and how each ended. The perf log deliberately does not
// travel on this object. It used to, as the same array perfLog pushes into, and two disclosures in studio.tsx printed it
// verbatim, so a failed reading showed the dentist the internal box-fate line. Diagnostics stay in globalThis.__samPerf.
export const samReport: { attempts: SamAttempt[] } = { attempts: [] };
/** Ruling 6: what resolution each stage actually ran at, and why the finder ladder stepped down. Read once per case. */
export const samStages: { finder: number | null; fit: number | null; refine: number | null; stepDown: string[] } = { finder: null, fit: null, refine: null, stepDown: [] };

const HARD_MS = 240000;
/** Reading mode: "fast" decodes tooth masks at a smaller size (shorter wait, can miss or mis-trim teeth on some photos); "accurate" is the validated full-size reading. */
export const FAST_DF = 2;
export function getSamMode(): "fast" | "accurate" { try { return localStorage.getItem("samMode") === "fast" ? "fast" : "accurate"; } catch { return "accurate"; } }
export function setSamMode(m: "fast" | "accurate"): void { try { localStorage.setItem("samMode", m); } catch { /* private mode */ } }
const curDf = () => (getSamMode() === "fast" ? FAST_DF : 1);
interface Plan { label: string; threads?: number; side: number; worker: boolean; limitMs: number }
function plans(): Plan[] {
  const ls = typeof localStorage !== "undefined" ? localStorage : null;
  const forced = Number(ls?.getItem("dbgThreads")) || undefined;
  return [
    { label: "worker, auto threads, 1024 px", threads: forced, side: 1024, worker: true, limitMs: 90000 },
    { label: "worker, 1 thread, 768 px", threads: 1, side: 768, worker: true, limitMs: 90000 },
    { label: "page, 1 thread, 512 px", threads: 1, side: 512, worker: false, limitMs: 90000 },
  ];
}

function runInWorker(p: Plan, canvas: HTMLCanvasElement, roi: SamBox | null, onProgress?: (f: number) => void, mouth?: { x: number; y: number }[] | null): Promise<SamTeeth | null> {
  resetSam();
  const w = get();
  if (!w) return Promise.reject(Object.assign(new Error("workers unavailable"), { stage: "start" }));
  w.postMessage({ type: "cfg", second: (globalThis as { __secondProbe?: [number, number][] }).__secondProbe ?? null, threads: p.threads, side: p.side, df: curDf(), outer: Number((globalThis as { __samOuter?: number }).__samOuter) || 0, end: (globalThis as { __samEndProfile?: number }).__samEndProfile === 0 ? 0 : 1, batch: Number((globalThis as { __samBatch?: number }).__samBatch) || 0, ep: (globalThis as { __samEP?: string }).__samEP || "", diag: (globalThis as { __samDiag?: number }).__samDiag === 1 ? 1 : 0, idle: (globalThis as { __samIdleMs?: number }).__samIdleMs });
  return createImageBitmap(canvas).then((bitmap) => new Promise<SamTeeth | null>((resolve, reject) => {
    const id = ++seq;
    const done = () => { w.removeEventListener("message", on); w.removeEventListener("error", onErr); };
    const on = (e: MessageEvent) => {
      const d = e.data;
      if (d.id !== id) return;
      if (d.progress !== undefined) { onProgress?.(d.progress); return; }
      if (d.perf) { (globalThis as { __samPerf?: string[] }).__samPerf = d.perf; }
      if (d.diag) (globalThis as { __samDiagOut?: unknown }).__samDiagOut = d.diag;
      // measurement only: the crop and canvases the worker's last pass ran on, so the page can print them
      if (d.crop) (globalThis as { __samCropOut?: unknown }).__samCropOut = d.crop;
      done();
      if (d.error) reject(Object.assign(new Error(d.error), { stage: d.stage, env: d.env })); else resolve(d.res);
    };
    const onErr = (e: ErrorEvent) => { done(); reject(Object.assign(new Error(`worker crashed: ${e.message || "no message"}`), { stage: "worker" })); };
    w.addEventListener("message", on);
    w.addEventListener("error", onErr);
    w.postMessage({ type: "run", id, bitmap, roi, mouth: mouth || null }, [bitmap]);
  }));
}

/** Stall watchdog: fail only when the reading shows no sign of life (progress or heartbeat) for stallMs, or after hardMs overall.
 * A slow phone that keeps making progress is never killed. The first window is longer because the encoder is one blocking call. */
function withStall<T>(start: (touch: () => void) => Promise<T>, firstMs: number, stallMs: number, hardMs: number): Promise<T> {
  return new Promise<T>((res, rej) => {
    let timer: ReturnType<typeof setTimeout>, window = firstMs;
    const t0 = performance.now();
    const fail = (why: string) => rej(Object.assign(new Error(why), { stage: "timeout" }));
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => fail(`no sign of life for ${Math.round(window / 1000)} s (${Math.round((performance.now() - t0) / 1000)} s in)`), Math.min(window, Math.max(1000, hardMs - (performance.now() - t0)))); };
    const touch = () => { window = stallMs; if (performance.now() - t0 > hardMs) { fail(`gave up after ${Math.round(hardMs / 1000)} s`); return; } arm(); };
    arm();
    start(touch).then((v) => { clearTimeout(timer); res(v); }, (e) => { clearTimeout(timer); rej(e); });
  });
}

/**
 * Tooth reading with a fallback ladder: worker with auto threads, then worker with one thread and a smaller
 * input, then the page itself at the smallest input. The first try that finishes wins. Every failure is recorded
 * in samReport with its stage. Throws only when all tries failed (the last error carries the report).
 */
export async function samRead(canvas: HTMLCanvasElement, roi: SamBox | null, onProgress?: (f: number) => void, mouth?: { x: number; y: number }[] | null): Promise<SamTeeth | null> {
  // test hook for the failure states: localStorage dbgSamFail = "fail" (engine error) or "hang" (never finishes)
  const dbg = typeof localStorage !== "undefined" ? localStorage.getItem("dbgSamFail") : null;
  if (dbg === "fail") throw new Error("the tooth finder did not start on this device");
  if (dbg === "hang") return new Promise<SamTeeth | null>(() => {});
  samReport.attempts = [];
  samStages.finder = null; samStages.fit = null; samStages.refine = null; samStages.stepDown = [];
  const ps = plans();
  const canWorker = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap !== "undefined";
  let last: unknown = null;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (p.worker && !canWorker) continue;
    const t0 = performance.now();
    try {
      if (i < Number(typeof localStorage !== "undefined" ? localStorage.getItem("dbgSamAttemptFail") : 0)) throw Object.assign(new Error("the tooth finder failed while encoding the photo"), { stage: "encoding the photo" });
      let res: SamTeeth | null;
      if (p.worker) res = await withStall((touch) => runInWorker(p, canvas, roi, (f) => { touch(); onProgress?.(f); }, mouth), p.limitMs, 40000, HARD_MS);
      else {
        resetSam();
        const g = globalThis as { __samThreads?: number; __samSide?: number };
        g.__samSide = p.side; (globalThis as { __samDF?: number }).__samDF = curDf(); if (p.threads) g.__samThreads = p.threads;
        res = await withStall((touch) => samTeethRobust(canvas, roi, (f) => { touch(); onProgress?.(f); }, mouth), p.limitMs, 40000, HARD_MS);
      }
      samReport.attempts.push({ label: p.label, ok: true, ms: Math.round(performance.now() - t0) });
      samStages.finder = p.side;
      return res;
    } catch (e) {
      const x = e as Error & { stage?: string; env?: string };
      samReport.attempts.push({ label: p.label, ok: false, stage: x.stage ?? getSamStage(), error: String(x.message ?? e).slice(0, 200), env: x.env, ms: Math.round(performance.now() - t0) });
      last = e;
      samStages.stepDown.push(`${p.label} at ${p.side} px: ${x.stage ?? "failed"} after ${Math.round(performance.now() - t0)} ms`);
      console.warn("[sam] attempt failed:", p.label, x.stage, x.message);
    }
  }
  resetSam();
  throw last ?? new Error("tooth reading unavailable");
}

/** Plain-text summary of the failed tries for the screen. */
export function samReportText(): string {
  return samReport.attempts.filter((a) => !a.ok).map((a, i) => `#${i + 1} ${a.label}: ${a.error ?? "failed"} at "${a.stage ?? "?"}" after ${(a.ms / 1000).toFixed(0)} s${a.env ? ` [${a.env}]` : ""}`).join("\n");
}

/** Stop a reading that ran too long and start fresh next time. */
export function resetSam(): void { try { worker?.terminate(); } catch { /* already gone */ } worker = undefined; }

/** Fit one tooth to a user box in the worker. The crop is the box plus a margin; the outline comes back in full-canvas coordinates.
 *  Resolves null when the worker is unavailable, fails or takes over 15 s: the caller keeps the user's own shape. */
/** The crop is scaled to this side before the fit, the same frame the finder uses for a whole photo. */
const FIT_SIDE = 1024;
export async function samFit(canvas: HTMLCanvasElement, box: SamBox): Promise<{ poly: { x: number; y: number }[]; iou: number; areaFrac: number; widthFrac: number } | null> {
  const w = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap !== "undefined" ? get() : null;
  if (!w) return null;
  const mx = 0.7 * box.w, my = 0.5 * box.h;
  const cx0 = Math.max(0, Math.floor(box.x - mx)), cy0 = Math.max(0, Math.floor(box.y - my));
  const cx1 = Math.min(canvas.width, Math.ceil(box.x + box.w + mx)), cy1 = Math.min(canvas.height, Math.ceil(box.y + box.h + my));
  const crop = document.createElement("canvas"); crop.width = cx1 - cx0; crop.height = cy1 - cy0;
  crop.getContext("2d")!.drawImage(canvas, cx0, cy0, crop.width, crop.height, 0, 0, crop.width, crop.height);
  const bitmap = await createImageBitmap(crop);
  return new Promise((resolve) => {
    const id = ++seq;
    const t = setTimeout(() => { w.removeEventListener("message", on); resolve(null); }, 15000);
    const on = (e: MessageEvent) => {
      const d = e.data;
      if (d.id !== id) return;
      clearTimeout(t); w.removeEventListener("message", on);
      const f = d.fit as { poly: { x: number; y: number }[]; iou: number; areaFrac: number; widthFrac: number } | null | undefined;
      resolve(f ? { ...f, poly: f.poly.map((p) => ({ x: p.x + cx0, y: p.y + cy0 })) } : null);
    };
    w.addEventListener("message", on);
    samStages.fit = FIT_SIDE; samStages.refine = FIT_SIDE;
    w.postMessage({ type: "fit", id, bitmap, side: FIT_SIDE, box: { x: box.x - cx0, y: box.y - cy0, w: box.w, h: box.h } }, [bitmap]);
  });
}
