import type { SamTeeth, SamBox } from "./samTeeth";
import { samTeethRobust, preloadSam as preloadMain } from "./samTeeth";

let worker: Worker | null | undefined;
let seq = 0;
function get(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return (worker = null);
    worker = new Worker(new URL("./samWorker.ts", import.meta.url), { type: "module" });
  } catch { worker = null; }
  return worker;
}

/** Warm the models in the background. */
export function preloadSam(): void {
  const w = get();
  if (w) w.postMessage({ type: "preload" });
  else preloadMain();
}

/** Tooth reading in a worker when the browser can, else on the page. Same result either way. */
export async function samRead(canvas: HTMLCanvasElement, roi: SamBox | null, onProgress?: (f: number) => void): Promise<SamTeeth | null> {
  // test hook for the failure states: localStorage dbgSamFail = "fail" (engine error) or "hang" (never finishes)
  const dbg = typeof localStorage !== "undefined" ? localStorage.getItem("dbgSamFail") : null;
  if (dbg === "fail") throw new Error("test: engine failed");
  if (dbg === "hang") return new Promise<SamTeeth | null>(() => {});
  const w = get();
  if (!w) return samTeethRobust(canvas, roi, onProgress);
  const bitmap = await createImageBitmap(canvas);
  const id = ++seq;
  return new Promise<SamTeeth | null>((resolve, reject) => {
    const on = (e: MessageEvent) => {
      const d = e.data;
      if (d.id !== id) return;
      if (d.progress !== undefined) { onProgress?.(d.progress); return; }
      w.removeEventListener("message", on);
      if (d.error) reject(new Error(d.error)); else resolve(d.res);
    };
    w.addEventListener("message", on);
    w.postMessage({ type: "run", id, bitmap, roi }, [bitmap]);
  });
}

/** Stop a reading that ran too long and start fresh next time. */
export function resetSam(): void { try { worker?.terminate(); } catch { /* already gone */ } worker = undefined; }
