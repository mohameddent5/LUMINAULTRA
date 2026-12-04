/// <reference lib="webworker" />
/** Tooth reading off the UI thread. Same code as samTeeth.ts, run on an OffscreenCanvas. */
import { samTeethRobust, samFitBox, preloadSam, getSamStage, describeEnv, getPerf } from "./samTeeth";

self.onmessage = async (e: MessageEvent) => {
  const m = e.data as { type: "cfg"; threads?: number; side?: number; df?: number; outer?: number; end?: number; batch?: number; ep?: string; od?: number; ow?: number; bx?: unknown } | { type: "preload" } | { type: "run"; id: number; bitmap: ImageBitmap; roi: { x: number; y: number; w: number; h: number } | null; mouth?: { x: number; y: number }[] | null };
  if (m.type === "cfg") { if (m.outer) (globalThis as { __samOuter?: number }).__samOuter = m.outer; (globalThis as { __samEndProfile?: number }).__samEndProfile = m.end === 1 ? 1 : 0; const g = globalThis as { __samThreads?: number; __samSide?: number; __samBatch?: number; __samEP?: string }; if (m.threads) g.__samThreads = m.threads; if (m.side) g.__samSide = m.side; if (m.batch) g.__samBatch = m.batch; if (m.ep) g.__samEP = m.ep; if (m.od) (globalThis as { __samOD?: number }).__samOD = m.od; if (m.ow) (globalThis as { __samOW?: number }).__samOW = m.ow; if (m.bx) (globalThis as { __samBoxes?: unknown }).__samBoxes = m.bx; (globalThis as { __samDF?: number }).__samDF = m.df || 1; return; }
  if (m.type === "preload") { preloadSam(); return; }
  if ((m as { type: string }).type === "fit") {
    const f = m as unknown as { id: number; bitmap: ImageBitmap; box: { x: number; y: number; w: number; h: number }; side?: number };
    try {
      const c = new OffscreenCanvas(f.bitmap.width, f.bitmap.height);
      const g = c.getContext("2d")!;
      g.drawImage(f.bitmap, 0, 0);
      f.bitmap.close?.();
      (self as unknown as Worker).postMessage({ id: f.id, fit: await samFitBox(c, f.box, f.side) });
    } catch (err) { (self as unknown as Worker).postMessage({ id: f.id, fitError: String((err as Error)?.message ?? err) }); }
    return;
  }
  try {
    const c = new OffscreenCanvas(m.bitmap.width, m.bitmap.height);
    c.getContext("2d")!.drawImage(m.bitmap, 0, 0);
    const res = await samTeethRobust(c, m.roi, (f) => (self as unknown as Worker).postMessage({ id: m.id, progress: f }), m.mouth || null);
    (self as unknown as Worker).postMessage({ id: m.id, res, perf: getPerf() }, res ? [res.labels.buffer] : []);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: m.id, perf: getPerf(), error: String((err as Error)?.message ?? err), stage: getSamStage(), env: describeEnv() });
  }
};
