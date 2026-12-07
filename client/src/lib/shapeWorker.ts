/// <reference lib="webworker" />
/**
 * The seven-boundary search off the UI thread. Same code as `shapeSelect.ts`, so the worker and the test assert the
 * same thing: the page must never grow a second selection path.
 *
 * A frame the user loads gets its candidates from `frameStrokes.ts` and they arrive here. The pruned walk on a wide
 * frame is millions of branches, which is why this does not run on the main thread.
 */
import {
  bestPartial,
  bestSubset,
  enumerateSubsetsPruned,
  spreadOf,
  type Criterion,
  type Partial,
  type Spread,
  type Subset,
  type WalkStats,
} from "./shapeSelect";

export type ShapeRequest = { id: number; candidates: number[]; frameWidthPx: number; /** 1 runs the frontal proportion gate instead of the mesiodistal ranges */ frontal?: number };

export type ShapeReply = {
  id: number;
  subsets: number;
  best: Subset | null;
  byCriterion: { plain: Subset | null; trim1: Subset | null; loo: Subset | null };
  /** the visible part of the arch, when seven boundaries are not usable */
  partial: Partial | null;
  /** per tooth, the low and high width across every arrangement this search scored - read, not re-searched */
  spread: Spread;
  stats: WalkStats;
  ms: number;
};

self.onmessage = (e: MessageEvent) => {
  const m = e.data as ShapeRequest;
  if (!m || typeof m.id !== "number" || !Array.isArray(m.candidates)) return;
  // The worker has its own global scope, so the page's gate switch has to travel in the message. 0 or absent keeps the
  // mesiodistal gate, which is what ships.
  (self as unknown as { __lumFrontalProportions?: number }).__lumFrontalProportions = m.frontal ?? 0;
  const t0 = performance.now();
  const stats: WalkStats = { branches: 0, leaves: 0 };
  let reply: ShapeReply;
  try {
    if (m.candidates.length < 7) {
      const partial = bestPartial(m.candidates, m.frameWidthPx);
      const reply: ShapeReply = {
        id: m.id,
        subsets: 0,
        best: null,
        byCriterion: { plain: null, trim1: null, loo: null },
        partial,
        spread: spreadOf([]),
        stats,
        ms: performance.now() - t0,
      };
      (self as unknown as Worker).postMessage(reply);
      return;
    }
    const subs = enumerateSubsetsPruned(m.candidates, m.frameWidthPx, stats);
    const pick = (c: Criterion) => bestSubset(subs, c);
    const byCriterion = { plain: pick("plain"), trim1: pick("trim1"), loo: pick("loo") };
    reply = {
      id: m.id,
      subsets: subs.length,
      best: byCriterion.plain,
      byCriterion,
      partial: null,
      spread: spreadOf(subs),
      stats,
      ms: performance.now() - t0,
    };
  } catch (err) {
    reply = {
      id: m.id,
      subsets: 0,
      best: null,
      byCriterion: { plain: null, trim1: null, loo: null },
      partial: null,
      spread: spreadOf([]),
      stats,
      ms: performance.now() - t0,
    };
    (self as unknown as Worker).postMessage({ ...reply, error: String((err as Error)?.message ?? err) });
    return;
  }
  (self as unknown as Worker).postMessage(reply);
};
