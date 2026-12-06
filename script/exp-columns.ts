/**
 * EXPERIMENT, NOT THE PAGE. For each candidate column: which stroke masks produced it, and the spacing to the previous
 * one. Also what a merge gap of 0.03 * image width does to the candidate count, and whether strict no-skip of drawn
 * strokes yields any arrangement at that gap. 0.03 * N is a test value with no paper behind it.
 */
import { candidateBoundaries, cluster, incisalProfile, strokeMasks } from "../client/src/lib/frameStrokes";
import { bestSubset, enumerateSubsetsPruned } from "../client/src/lib/shapeSelect";

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
}

(window as unknown as { runColumns: unknown }).runColumns = async (dataUrl: string) => {
  const img = await loadImage(dataUrl);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const masks = strokeMasks(data, c.width, c.height);
  const res = candidateBoundaries(masks);
  const incisal = incisalProfile(masks);

  const colHas = (mask: Uint8Array, x: number, reach = 2) => {
    for (let xx = Math.max(0, x - reach); xx <= Math.min(c.width - 1, x + reach); xx++) {
      for (let y = 0; y < c.height; y++) if (mask[y * c.width + xx]) return true;
    }
    return false;
  };

  const columns = res.candidates.map((x, i) => ({
    x: Number(x.toFixed(1)),
    blue: colHas(masks.blue, Math.round(x)),
    pen: colHas(masks.pen, Math.round(x)),
    red: colHas(masks.red, Math.round(x)),
    cyan: colHas(masks.cyan, Math.round(x)),
    gapPrev: i ? Number((x - res.candidates[i - 1]).toFixed(1)) : null,
  }));

  // how much of the black pen the page actually sees: columns where pen has pixels and blue does not
  let penColumns = 0;
  let penOnly = 0;
  for (let x = 0; x < c.width; x++) {
    const p = colHas(masks.pen, x, 0);
    const b = colHas(masks.blue, x, 0);
    if (p) penColumns++;
    if (p && !b) penOnly++;
  }

  const gaps = columns.map((r) => r.gapPrev).filter((v): v is number => v !== null);
  const testGap = 0.03 * c.width;
  const merged = cluster(res.candidates, testGap);

  // strict no-skip on the merged set: every merged column is a drawn stroke, so an arrangement may skip none
  const stats = { branches: 0, leaves: 0 };
  const subs = enumerateSubsetsPruned(merged, c.width, stats);
  const kept = subs.filter((s) => {
    const inside = merged.filter((x) => x > s.boundaries[0] && x < s.boundaries[6]);
    return inside.every((x) => s.boundaries.some((b) => Math.abs(b - x) < 0.5));
  });
  const best = bestSubset(kept, "plain");

  return {
    width: c.width,
    height: c.height,
    pageGapPx: Number(res.gapPx.toFixed(1)),
    testGapPx: Number(testGap.toFixed(1)),
    candidates: columns,
    countAtPageGap: res.candidates.length,
    countAtTestGap: merged.length,
    merged,
    pairsUnderTestGap: gaps.filter((g) => g < testGap).length,
    minGap: gaps.length ? Math.min(...gaps) : null,
    penColumns,
    penOnlyColumns: penOnly,
    fills: res.fillsAdded,
    noSkipMerged: {
      scored: subs.length,
      kept: kept.length,
      best: best
        ? { boundaries: best.boundaries.map((b) => Number(b.toFixed(1))), mm: best.mm.map((v) => Number(v.toFixed(2))), k: Number(best.k.toFixed(2)), rms: Number(best.rms.toFixed(2)) }
        : null,
    },
  };
};
