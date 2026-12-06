/// <reference lib="webworker" />
/**
 * The seven-boundary search off the UI thread. Same code as `shapeSelect.ts`, so the worker and the test assert the
 * same thing: the page must never grow a second selection path.
 *
 * A frame the user loads gets its candidates from `frameStrokes.ts` and they arrive here. The pruned walk on a wide
 * frame is millions of branches, which is why this does not run on the main thread.
 */
import { bestSubset, enumerateSubsetsPruned, type Criterion, type Subset, type WalkStats } from "./shapeSelect";

export type ShapeRequest = { id: number; candidates: number[]; frameWidthPx: number };

export type ShapeReply = {
  id: number;
  subsets: number;
  best: Subset | null;
  byCriterion: { plain: Subset | null; trim1: Subset | null; loo: Subset | null };
  stats: WalkStats;
  ms: number;
};

self.onmessage = (e: MessageEvent) => {
  const m = e.data as ShapeRequest;
  if (!m || typeof m.id !== "number" || !Array.isArray(m.candidates)) return;
  const t0 = performance.now();
  const stats: WalkStats = { branches: 0, leaves: 0 };
  let reply: ShapeReply;
  try {
    const subs = enumerateSubsetsPruned(m.candidates, m.frameWidthPx, stats);
    const pick = (c: Criterion) => bestSubset(subs, c);
    const byCriterion = { plain: pick("plain"), trim1: pick("trim1"), loo: pick("loo") };
    reply = { id: m.id, subsets: subs.length, best: byCriterion.plain, byCriterion, stats, ms: performance.now() - t0 };
  } catch (err) {
    reply = {
      id: m.id,
      subsets: 0,
      best: null,
      byCriterion: { plain: null, trim1: null, loo: null },
      stats,
      ms: performance.now() - t0,
    };
    (self as unknown as Worker).postMessage({ ...reply, error: String((err as Error)?.message ?? err) });
    return;
  }
  (self as unknown as Worker).postMessage(reply);
};
