/**
 * Photometric normalisation (M11.4): gray-world white balance and median-luma
 * exposure normalisation, both in linear light. Pure over RGBA bytes so it can
 * be tested without a canvas. It changes pixel values only; it never moves a
 * landmark. Whether it helps detection is decided by the dev-set gate, not here.
 */
const toLin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
const toSrgb = (l: number) => { const c = Math.max(0, Math.min(1, l)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055); };
export interface NormInfo { gains: [number, number, number]; exposure: number }
export function normalizeRgba(d: Uint8ClampedArray | Uint8Array, opts: { targetMedian?: number; maxGain?: number } = {}): NormInfo {
  const target = opts.targetMedian ?? 0.2, mg = opts.maxGain ?? 1.4;
  const n = d.length / 4; const step = Math.max(1, Math.floor(n / 40000));
  let sr = 0, sg = 0, sb = 0, c = 0; const ys: number[] = [];
  for (let i = 0; i < n; i += step) { const r = toLin(d[i * 4]), g = toLin(d[i * 4 + 1]), b = toLin(d[i * 4 + 2]); sr += r; sg += g; sb += b; c++; ys.push(0.2126 * r + 0.7152 * g + 0.0722 * b); }
  const mr = sr / c, mgn = sg / c, mb = sb / c, m = (mr + mgn + mb) / 3 || 1;
  const cl = (x: number) => Math.max(1 / mg, Math.min(mg, x));
  const gr = cl(m / (mr || 1)), gg = cl(m / (mgn || 1)), gb = cl(m / (mb || 1));
  ys.sort((a, b) => a - b); const med = (ys[Math.floor(ys.length / 2)] || 0.2) * (0.2126 * gr + 0.7152 * gg + 0.0722 * gb);
  const ex = Math.max(0.5, Math.min(2.5, target / (med || target)));
  for (let i = 0; i < n; i++) { d[i * 4] = toSrgb(toLin(d[i * 4]) * gr * ex); d[i * 4 + 1] = toSrgb(toLin(d[i * 4 + 1]) * gg * ex); d[i * 4 + 2] = toSrgb(toLin(d[i * 4 + 2]) * gb * ex); }
  return { gains: [gr, gg, gb], exposure: ex };
}
