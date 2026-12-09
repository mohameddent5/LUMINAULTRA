/**
 * THE INPUT THE APP BUILDS FOR THE SEGMENTATION, in one place.
 *
 * Moved out of studio.tsx unchanged so a headless harness can build the same region the page builds, from the same pixels,
 * with the same filters and the same blur. A copy in the harness would be a second implementation of the input, and every
 * number downstream of it would be a number about the copy.
 *
 * buildRegion takes the inner-lip polygon the face engine returns; buildSeeded takes one seed point and grows the tooth
 * colour from it, which is the path a close-up photo takes when there is no face in the frame (findSmile's fallback).
 */
export type Pt = { x: number; y: number };

export type Region = {
  x0: number;
  y0: number;
  w: number;
  h: number;
  base: ImageData;
  mask: Float32Array;
  yellow: number;
  luma: number;
  toothShare: number;
};

export function buildRegion(src: HTMLCanvasElement, polygon: Pt[], close = false): Region | null {
  const pad = 6;
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - pad);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) - pad);
  const x1 = Math.min(src.width, Math.ceil(Math.max(...xs)) + pad);
  const y1 = Math.min(src.height, Math.ceil(Math.max(...ys)) + pad);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 8 || h < 4) return null;

  const m = document.createElement("canvas");
  m.width = w;
  m.height = h;
  const mc = m.getContext("2d")!;
  mc.fillStyle = "#fff";
  mc.beginPath();
  polygon.forEach((p, i) => (i ? mc.lineTo(p.x - x0, p.y - y0) : mc.moveTo(p.x - x0, p.y - y0)));
  mc.closePath();
  mc.fill();
  const poly = mc.getImageData(0, 0, w, h).data;

  const base = src.getContext("2d")!.getImageData(x0, y0, w, h);
  const d = base.data;
  const mask = new Float32Array(w * h);
  let inside = 0;
  let teeth = 0;
  let sy = 0;
  let sl = 0;
  for (let i = 0; i < w * h; i++) {
    if (poly[i * 4 + 3] < 128) continue;
    inside++;
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    // Teeth: bright enough and not red like gum, lip or tongue.
    const ok = close
      ? mx > 105 && r - g < 40 && b < r + 4 && sat < 0.62 && g > 0.7 * r
      : mx > 85 && r - g < 62 && sat < 0.6;
    if (ok) {
      mask[i] = 1;
      teeth++;
      sy += (r + g) / 2 - b;
      sl += 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }
  // Soften the edge so the effect never shows a hard outline.
  blur(mask, w, h, 2);
  blur(mask, w, h, 2);
  return {
    x0,
    y0,
    w,
    h,
    base,
    mask,
    yellow: teeth ? sy / teeth : 0,
    luma: teeth ? sl / teeth : 0,
    toothShare: inside ? teeth / inside : 0,
  };
}

/** Close-up photos: grow the tooth colour from one seed point (auto-picked, or tapped by the dentist). */
export function autoSeed(src: HTMLCanvasElement): Pt {
  const w = src.width;
  const h = src.height;
  const d = src.getContext("2d")!.getImageData(0, 0, w, h).data;
  const step = Math.max(8, Math.round(w / 90));
  let best = { x: w / 2, y: h / 2 };
  let bestScore = -1e9;
  for (let y = step * 2; y < h - step * 2; y += step)
    for (let x = step * 2; x < w - step * 2; x += step) {
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let dy = -step; dy <= step; dy += step / 2)
        for (let dx = -step; dx <= step; dx += step / 2) {
          const i = (Math.round(y + dy) * w + Math.round(x + dx)) * 4;
          sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++;
        }
      sr /= n; sg /= n; sb /= n;
      const lum = 0.299 * sr + 0.587 * sg + 0.114 * sb;
      if (sb > sr || sg < 0.7 * sr) continue;
      const score = lum - 3 * (sr - sg) - 0.2 * Math.abs(x - w / 2) * (255 / w) - 0.2 * Math.abs(y - h / 2) * (255 / h);
      if (lum > 110 && score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  return best;
}

export function buildSeeded(src: HTMLCanvasElement, seed: Pt): Region | null {
  const w0 = src.width;
  const h0 = src.height;
  const rx = w0 * 0.42;
  const ry = w0 * 0.3;
  const x0 = Math.max(0, Math.floor(seed.x - rx));
  const y0 = Math.max(0, Math.floor(seed.y - ry));
  const x1 = Math.min(w0, Math.ceil(seed.x + rx));
  const y1 = Math.min(h0, Math.ceil(seed.y + ry));
  const w = x1 - x0;
  const h = y1 - y0;
  const base = src.getContext("2d")!.getImageData(x0, y0, w, h);
  const d = base.data;
  // seed colour = mean of a small patch
  let sr = 0, sg = 0, sb = 0, n = 0;
  const pr = Math.max(3, Math.round(w0 / 200));
  for (let dy = -pr; dy <= pr; dy++)
    for (let dx = -pr; dx <= pr; dx++) {
      const xx = Math.round(seed.x - x0 + dx);
      const yy = Math.round(seed.y - y0 + dy);
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const i = (yy * w + xx) * 4;
      sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++;
    }
  if (!n) return null;
  sr /= n; sg /= n; sb /= n;
  const sl = 0.299 * sr + 0.587 * sg + 0.114 * sb;
  const sd = sr - sg;
  const sy = sg - sb;
  const mask = new Float32Array(w * h);
  let teeth = 0, yel = 0, lum = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ex = (x + x0 - seed.x) / rx;
      const ey = (y + y0 - seed.y) / ry;
      if (ex * ex + ey * ey > 1) continue;
      const i = (y * w + x) * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      if (Math.abs(l - sl) < 48 && Math.abs(r - g - sd) < 13 && Math.abs(g - b - sy) < 26 && Math.max(r, g, b) > 90) {
        mask[y * w + x] = 1;
        teeth++;
        yel += (r + g) / 2 - b;
        lum += l;
      }
    }
  blur(mask, w, h, 1);
  blur(mask, w, h, 1);
  return { x0, y0, w, h, base, mask, yellow: teeth ? yel / teeth : 0, luma: teeth ? lum / teeth : 0, toothShare: teeth / (w * h) };
}

function blur(a: Float32Array, w: number, h: number, r: number) {
  const t = new Float32Array(a.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < w) {
          s += a[y * w + xx];
          n++;
        }
      }
      t[y * w + x] = s / n;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < h) {
          s += t[yy * w + x];
          n++;
        }
      }
      a[y * w + x] = s / n;
    }
}
