/**
 * A neutral reference in the frame, and what it is worth.
 *
 * A photograph of a mouth has no way of telling a darker exposure from a darker mouth, or a blue cast from bluer teeth. A
 * grey card beside the teeth does: it is the one surface in the frame whose colour is known without being assumed. This
 * module finds it, if it is there, and says so plainly when it is not. It never falls back to the teeth, the gingiva or
 * the whole frame average: a mouth is gingiva, lip and enamel, so a frame average is not a grey reference and using one
 * pulls the colour the wrong way. No patch, no correction, and the page carries the uncertainty it already states.
 *
 * What qualifies, and why each rule is there:
 *  - neutral in the frame's own terms: the cell's saturation is low. This alone cannot separate a card from enamel,
 *    which is also low-saturation, so it is only the first filter.
 *  - not the brightest thing in the frame: enamel and the retractor are brighter than any grey card held beside them.
 *    A component that reaches the frame's own bright end is enamel, not a reference, and is refused. A white card falls
 *    here on purpose: it is neutral, but it is as bright as enamel and nothing in the frame separates the two, so it is
 *    refused rather than guessed at. That is why the capture instruction asks for a grey card.
 *  - a compact rectangle: a card fills most of its own bounding box and is roughly square to the camera. Teeth come in a
 *    row of similar shapes and do not.
 *  - a plausible size: too small to average, or so large that it is the frame itself, is not a card held beside the teeth.
 *
 * A shade tab is NOT a neutral reference. A tab is a dentine/enamel colour by design (A1 to D4), so using one as a white
 * point would erase the shade the reading is about; it is only a colour reference when its label is known, which this
 * module is never told. The capture instruction therefore asks for a grey card, and a tab stays a manual instruction.
 */
const STEP = 8;
/** a card's channels are near equal; enamel under a cast is not far off, so this is a loose first filter */
const MAX_SAT = 0.3;
/** the card must sit this far below the frame's own bright end, or it is enamel */
const BRIGHT_FRACTION = 0.75;
const MIN_AREA_FRAC = 0.003;
const MAX_AREA_FRAC = 0.2;
const MIN_FILL = 0.8;
const MIN_ASPECT = 0.4;
const MAX_ASPECT = 2.5;
/** where an 18 percent grey card is put in linear light once the frame is balanced to it */
const CARD_TARGET = 0.18;

const toLin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const toSrgb = (l: number) => {
  const c = Math.max(0, Math.min(1, l));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
};

export type Patch = {
  /** the patch in frame pixels */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** the fraction of the frame it covers */
  areaFrac: number;
  /** per-channel gain, linear light, that makes its three channels equal */
  gain: [number, number, number];
  /** the factor that puts the patch at 18 percent in linear light */
  exposure: number;
  /** mean linear luma of the patch as found, before any gain */
  luma: number;
};

export type PatchLook = { patch: Patch | null; why: string };

export function findNeutralPatch(data: Uint8ClampedArray | Uint8Array, width: number, height: number): PatchLook {
  const sw = Math.floor(width / STEP);
  const sh = Math.floor(height / STEP);
  if (sw < 8 || sh < 8) return { patch: null, why: "the frame is too small to look for a reference in it" };
  const n = sw * sh;
  const luma = new Float64Array(n);
  const sat = new Float64Array(n);
  const sum = new Float64Array(n * 3);
  for (let gy = 0; gy < sh; gy++) {
    for (let gx = 0; gx < sw; gx++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let k = 0;
      for (let y = gy * STEP; y < Math.min(height, (gy + 1) * STEP); y++) {
        for (let x = gx * STEP; x < Math.min(width, (gx + 1) * STEP); x++) {
          const p = (y * width + x) * 4;
          r += toLin(data[p]);
          g += toLin(data[p + 1]);
          b += toLin(data[p + 2]);
          k++;
        }
      }
      const i = gy * sw + gx;
      r /= k;
      g /= k;
      b /= k;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      sum[i * 3] = r;
      sum[i * 3 + 1] = g;
      sum[i * 3 + 2] = b;
      luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sat[i] = mx > 1e-6 ? (mx - mn) / mx : 0;
    }
  }
  // the frame's own bright end: the card has to sit below it, because enamel and the retractor are brighter
  const sorted = Array.from(luma).sort((a, b) => a - b);
  const bright = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
  const ceiling = bright * BRIGHT_FRACTION;
  const ok = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (sat[i] <= MAX_SAT && luma[i] > 1e-4 && luma[i] <= ceiling) ok[i] = 1;

  // connected components of the neutral, not-bright cells
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  let best: { x0: number; y0: number; x1: number; y1: number; area: number; satMean: number } | null = null;
  let bestCells: number[] = [];
  for (let i0 = 0; i0 < n; i0++) {
    if (!ok[i0] || seen[i0]) continue;
    seen[i0] = 1;
    stack.length = 0;
    stack.push(i0);
    let x0 = sw;
    let x1 = -1;
    let y0 = sh;
    let y1 = -1;
    let area = 0;
    let satSum = 0;
    const cells: number[] = [];
    while (stack.length) {
      const j = stack.pop() as number;
      const x = j % sw;
      const y = (j - x) / sw;
      area++;
      cells.push(j);
      satSum += sat[j];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const push = (k: number) => {
        if (k >= 0 && k < n && ok[k] && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
      };
      if (x > 0) push(j - 1);
      if (x < sw - 1) push(j + 1);
      if (y > 0) push(j - sw);
      if (y < sh - 1) push(j + sw);
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    const fill = area / (bw * bh);
    const aspect = bw / bh;
    const areaFrac = area / n;
    if (
      areaFrac < MIN_AREA_FRAC ||
      areaFrac > MAX_AREA_FRAC ||
      fill < MIN_FILL ||
      aspect < MIN_ASPECT ||
      aspect > MAX_ASPECT
    ) {
      continue;
    }
    if (!best || area > best.area || (area === best.area && satSum / area < best.satMean)) {
      best = { x0, y0, x1, y1, area, satMean: satSum / area };
      bestCells = cells;
    }
  }
  if (!best) {
    return {
      patch: null,
      why: "no neutral, compact, not-bright region of a plausible size is in this frame, so there is no colour reference",
    };
  }
  // the patch's own mean, taken over the cells of that neutral region and nothing else: the box around it can hold a
  // sliver of background, and averaging that in would colour the reference with the thing it is meant to correct. One
  // cell is taken off the edge first, because a cell that straddles the card's outline averages card with skin and would
  // pull the reference toward the skin.
  const own = new Set(bestCells);
  const inner = bestCells.filter((i) => {
    const x = i % sw;
    const y = (i - x) / sw;
    return (
      x > 0 && x < sw - 1 && y > 0 && y < sh - 1 && own.has(i - 1) && own.has(i + 1) && own.has(i - sw) && own.has(i + sw)
    );
  });
  const use = inner.length >= 8 ? inner : bestCells;
  let r = 0;
  let g = 0;
  let b = 0;
  const cells = use.length;
  for (const i of use) {
    r += sum[i * 3];
    g += sum[i * 3 + 1];
    b += sum[i * 3 + 2];
  }
  if (!cells) return { patch: null, why: "the neutral region has no pixels to average" };
  r /= cells;
  g /= cells;
  b /= cells;
  const m = (r + g + b) / 3;
  if (!(m > 1e-5)) return { patch: null, why: "the neutral region is black, so it cannot be a reference" };
  const clamp = (x: number) => Math.max(1 / 2.5, Math.min(2.5, x));
  const gain: [number, number, number] = [clamp(m / (r || 1)), clamp(m / (g || 1)), clamp(m / (b || 1))];
  const patchLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // the card is put at 18 percent, and the frame is never pushed so far that its own bright end clips
  const headroom = sorted[sorted.length - 1] > 1e-6 ? 0.98 / sorted[sorted.length - 1] : 4;
  const exposure = Math.max(0.25, Math.min(4, Math.min(CARD_TARGET / (patchLuma || CARD_TARGET), headroom)));
  return {
    patch: {
      x0: best.x0 * STEP,
      y0: best.y0 * STEP,
      x1: Math.min(width, (best.x1 + 1) * STEP),
      y1: Math.min(height, (best.y1 + 1) * STEP),
      areaFrac: best.area / n,
      gain,
      exposure,
      luma: patchLuma,
    },
    why: "a neutral reference was found in this frame and the frame was balanced to it",
  };
}

/** Balance the frame to the patch, in linear light, in place. Nothing else in the frame is touched. */
export function applyPatch(data: Uint8ClampedArray | Uint8Array, patch: Patch): void {
  const [gr, gg, gb] = patch.gain;
  const e = patch.exposure;
  for (let p = 0; p < data.length; p += 4) {
    data[p] = toSrgb(toLin(data[p]) * gr * e);
    data[p + 1] = toSrgb(toLin(data[p + 1]) * gg * e);
    data[p + 2] = toSrgb(toLin(data[p + 2]) * gb * e);
  }
}
