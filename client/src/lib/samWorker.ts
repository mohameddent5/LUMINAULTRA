/// <reference lib="webworker" />
/** Tooth reading off the UI thread. Same code as samTeeth.ts, run on an OffscreenCanvas. */
import { samTeethRobust, preloadSam, getSamStage, describeEnv, getPerf } from "./samTeeth";

self.onmessage = async (e: MessageEvent) => {
  const m = e.data as { type: "cfg"; threads?: number; side?: number; df?: number; outer?: number; end?: number } | { type: "preload" } | { type: "run"; id: number; bitmap: ImageBitmap; roi: { x: number; y: number; w: number; h: number } | null; mouth?: { x: number; y: number }[] | null };
  if (m.type === "cfg") { if (m.outer) (globalThis as { __samOuter?: number }).__samOuter = m.outer; (globalThis as { __samEndProfile?: number }).__samEndProfile = m.end === 1 ? 1 : 0; const g = globalThis as { __samThreads?: number; __samSide?: number }; if (m.threads) g.__samThreads = m.threads; if (m.side) g.__samSide = m.side; (globalThis as { __samDF?: number }).__samDF = m.df || 1; return; }
  if (m.type === "preload") { preloadSam(); return; }
  try {
    const c = new OffscreenCanvas(m.bitmap.width, m.bitmap.height);
    c.getContext("2d")!.drawImage(m.bitmap, 0, 0);
    const res = await samTeethRobust(c, m.roi, (f) => (self as unknown as Worker).postMessage({ id: m.id, progress: f }), m.mouth || null);
    (self as unknown as Worker).postMessage({ id: m.id, res, perf: getPerf() }, res ? [res.labels.buffer] : []);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: m.id, perf: getPerf(), error: String((err as Error)?.message ?? err), stage: getSamStage(), env: describeEnv() });
  }
};
