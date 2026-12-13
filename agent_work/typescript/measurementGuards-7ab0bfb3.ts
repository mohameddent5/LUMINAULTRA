// LuminaUltra measurement guards.
// Rule: every number is either measured with evidence or refused with a reason.
//
// CAPTURE PROTOCOL (code cannot replace this)
//  - Cheek retractors, teeth slightly apart, all gum margins visible.
//  - Straight on, lens at incisor height. Stand about 30 cm or more back and use 2x zoom.
//  - ISO ID-1 card (85.60 mm wide) held in the plane of the incisors, facing the lens.
//  - Video test: 10 s clip with a head turn, talking, and a hand briefly covering the mouth.

export type Pt = { x: number; y: number };
export type Mask = { w: number; h: number; data: Uint8Array }; // 1 = tooth
export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };
const refuse = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

// MediaPipe FaceMesh inner-lip ring, in order. For retracted shots pass the retractor opening instead.
export const INNER_LIP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

function inside(poly: Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

const quantile = (v: number[], q: number): number => {
  const s = [...v].sort((a, b) => a - b);
  const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};

export type Tooth = { widthPx: number; lengthPx: number; gumY: number; edgeY: number; ratio: number };

/** Fix 1 + 3: detector mask clipped to the mouth and to this tooth's own contacts. */
export function measureTooth(args: {
  mask: Mask;
  mouthRoi: Pt[];
  leftContactX: number;
  rightContactX: number;
  marginY?: number; // from your margin detector; preferred over the mask top
}): Result<Tooth> {
  const { mask, mouthRoi, leftContactX, rightContactX, marginY } = args;
  const widthPx = rightContactX - leftContactX;
  if (mouthRoi.length < 3) return refuse("no mouth region");
  if (!(widthPx > 0)) return refuse("contacts missing or reversed");

  // Middle 60% only: slanted mask corners and papillae stay out.
  const x0 = Math.max(0, Math.round(leftContactX + 0.2 * widthPx));
  const x1 = Math.min(mask.w - 1, Math.round(rightContactX - 0.2 * widthPx));
  const tops: number[] = [], bottoms: number[] = [];
  let lipTop = 0, lipBottom = 0;

  for (let x = x0; x <= x1; x++) {
    let best: [number, number] | null = null, start = -1;
    for (let y = 0; y <= mask.h; y++) {
      const on = y < mask.h && mask.data[y * mask.w + x] === 1 && inside(mouthRoi, x + 0.5, y + 0.5);
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (!best || y - start > best[1] - best[0]) best = [start, y];
        start = -1;
      }
    }
    if (!best) continue;
    tops.push(best[0]);
    bottoms.push(best[1]);
    if (!inside(mouthRoi, x + 0.5, best[0] - 1.5)) lipTop++;
    if (!inside(mouthRoi, x + 0.5, best[1] + 1.5)) lipBottom++;
  }

  const n = tops.length;
  if (n < 0.7 * (x1 - x0 + 1) || n === 0) return refuse("tooth mask does not cover this tooth");
  if (marginY === undefined && lipTop / n > 0.25) return refuse("gum margin hidden by lip");
  if (lipBottom / n > 0.25) return refuse("incisal edge hidden by lip");

  const gumY = marginY ?? quantile(tops, 0.05);
  const edgeY = quantile(bottoms, 0.9);
  if (marginY !== undefined && !inside(mouthRoi, (leftContactX + rightContactX) / 2, marginY + 0.5))
    return refuse("margin falls outside the mouth region");
  const lengthPx = edgeY - gumY;
  if (!(lengthPx > 0)) return refuse("gum margin is below the incisal edge");

  return { ok: true, value: { widthPx, lengthPx, gumY, edgeY, ratio: widthPx / lengthPx } };
}

/** Fix 2: lens distortion hits both centrals about equally, so a big left/right gap is another fault. */
export function checkCentralPair(a: Tooth, b: Tooth, maxRelativeGap = 0.1): Result<number> {
  const gap = Math.abs(a.ratio - b.ratio) / ((a.ratio + b.ratio) / 2);
  return gap > maxRelativeGap
    ? refuse(`centrals differ ${(gap * 100).toFixed(0)}% in W/L: check masks, margins and head yaw`)
    : { ok: true, value: gap };
}

/** Fix 7: no assumed 8.5 mm. No reference means no millimetres. */
export function cardScale(end1: Pt, end2: Pt, knownMm = 85.6): Result<number> {
  const px = Math.hypot(end2.x - end1.x, end2.y - end1.y);
  return px < 100 ? refuse("reference too small in frame") : { ok: true, value: knownMm / px };
}
export const toMm = (px: number, mmPerPx: number | null): number | null =>
  mmPerPx === null ? null : px * mmPerPx;

/** Fix 4: algorithm against a dentist's blind marks (same image, same pixel units). */
export function agreement(pairs: { algo: number; dentist: number }[]) {
  if (pairs.length < 2) return null;
  const d = pairs.map((p) => p.algo - p.dentist);
  const n = d.length;
  const bias = d.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(d.reduce((s, v) => s + (v - bias) ** 2, 0) / (n - 1));
  return {
    n,
    bias,
    meanAbsError: d.reduce((s, v) => s + Math.abs(v), 0) / n,
    limitsOfAgreement: [bias - 1.96 * sd, bias + 1.96 * sd] as [number, number],
  };
}

/** Fix 5: target comes from your own cases, as a range. */
export function targetFromCases(ratios: number[], minCases = 30): Result<{ low: number; mid: number; high: number; n: number }> {
  if (ratios.length < minCases) return refuse(`target unsourced: ${ratios.length}/${minCases} cases`);
  return {
    ok: true,
    value: { low: quantile(ratios, 0.25), mid: quantile(ratios, 0.5), high: quantile(ratios, 0.75), n: ratios.length },
  };
}

/** Fix 6: score the tracker on a real clip. One entry per frame, null = lost. */
export function trackStats(frames: (Pt | null)[]) {
  let lost = 0, gap = 0, longestGap = 0;
  const steps: number[] = [];
  frames.forEach((p, i) => {
    if (!p) { lost++; longestGap = Math.max(longestGap, ++gap); return; }
    gap = 0;
    const q = frames[i - 1];
    if (q) steps.push(Math.hypot(p.x - q.x, p.y - q.y));
  });
  return {
    frames: frames.length,
    lostFraction: frames.length ? lost / frames.length : 0,
    longestGap,
    medianStepPx: steps.length ? quantile(steps, 0.5) : null,
  };
}
