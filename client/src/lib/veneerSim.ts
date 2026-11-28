import type { AutoDesign } from "./autoDesign";
import { smoothSegments } from "./designExport";

/** Illustrative on-screen colours for a shade swatch. They are NOT calibrated against a physical shade guide. */
export const SHADES: { id: string; name: string; rgb: [number, number, number] }[] = [
  { id: "bl", name: "BL (bleach)", rgb: [246, 243, 234] },
  { id: "b1", name: "B1", rgb: [239, 230, 210] },
  { id: "a1", name: "A1", rgb: [235, 223, 198] },
  { id: "b2", name: "B2", rgb: [230, 216, 190] },
  { id: "a2", name: "A2", rgb: [227, 210, 180] },
  { id: "a3", name: "A3", rgb: [220, 199, 163] },
];

/** the most the trial extends a tooth upward over the visible gum edge, in mm (our own choice, estimate only: the mm scale is uncalibrated) */
export const CAP_MM = 1.5;

export function cropOf(d: AutoDesign, src: { width: number; height: number }, maxW = 760) {
  const bb = d.bbox, w = bb.x1 - bb.x0, h = bb.y1 - bb.y0;
  const padX = w * 0.35, padY = h * 0.6;
  const sx = Math.max(0, bb.x0 - padX), sy = Math.max(0, bb.y0 - padY);
  const sw = Math.min(src.width - sx, w + 2 * padX), sh = Math.min(src.height - sy, h + 2 * padY);
  return { sx, sy, sw, sh, scale: Math.min(2.2, maxW / sw) };
}

/**
 * Draw the photo crop, then recolour the designed tooth shapes with the chosen shade.
 * The photo's own light and shadow inside each shape is kept (luminance relative to the mean), so the result keeps texture and shine.
 * Colour only: tooth outlines are not reshaped (that would need the lip and gum redrawn). Illustrative only.
 */
export function renderVeneer(canvas: HTMLCanvasElement, src: HTMLCanvasElement, d: AutoDesign, rgb: [number, number, number], strength = 0.7, reshape = false) {
  const { sx, sy, sw, sh, scale } = cropOf(d, src);
  canvas.width = Math.round(sw * scale); canvas.height = Math.round(sh * scale);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(src, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const m = document.createElement("canvas"); m.width = canvas.width; m.height = canvas.height;
  const mg = m.getContext("2d", { willReadFrequently: true })!;
  mg.filter = `blur(${Math.max(0.8, canvas.width / 420)}px)`;
  mg.fillStyle = "#fff"; mg.scale(scale, scale); mg.translate(-sx, -sy);
  for (const t of d.teeth) {
    mg.beginPath(); mg.moveTo(t.poly[0].x, t.poly[0].y);
    for (const s of smoothSegments(t.poly)) mg.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y);
    mg.closePath(); mg.fill();
  }
  const W = canvas.width, H = canvas.height;
  const im = g.getImageData(0, 0, W, H), md = mg.getImageData(0, 0, W, H);
  const px = im.data, mk = md.data;
  // Only tooth-like pixels inside the proposed shapes are recoloured: lip and gum (red) and the dark mouth stay as photographed.
  const red = new Float32Array(W * H), lum = new Float32Array(W * H);
  const inside: number[] = [], insideL: number[] = [];
  for (let i = 0; i < W * H; i++) {
    const r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2];
    lum[i] = 0.299 * r + 0.587 * gg + 0.114 * b; red[i] = (r - gg) / (lum[i] + 1);
    if (mk[i * 4] > 128) { inside.push(red[i]); insideL.push(lum[i]); }
  }
  if (inside.length < 50) return;
  const q = (a: number[], p: number) => { const t = Float32Array.from(a).sort(); return t[Math.min(t.length - 1, Math.floor((p / 100) * t.length))]; };
  const rLo = q(inside, 25), rHi = q(inside, 85), rt = (rLo + rHi) / 2, rs = Math.max(0.02, (rHi - rLo) / 6);
  const lt = q(insideL, 50) * 0.7, ls = Math.max(6, q(insideL, 50) * 0.08);
  const sig = (x: number) => 1 / (1 + Math.exp(-x));
  const toothL: number[] = []; let n = 0;
  const wt = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const a = mk[i * 4] / 255;
    if (a <= 0) continue;
    wt[i] = a * sig((rt - red[i]) / rs) * sig((lum[i] - lt) / ls);
    if (wt[i] > 0.6) { toothL.push(lum[i]); n++; }
  }
  if (!n) return;
  const ref = q(toothL, 90);
  for (let i = 0; i < W * H; i++) {
    const a = wt[i] * strength;
    if (a <= 0.01) continue;
    const k = Math.max(0.4, Math.min(1.0, Math.pow(lum[i] / ref, 1.4)));
    for (let c = 0; c < 3; c++) px[i * 4 + c] = Math.round(px[i * 4 + c] * (1 - a) + Math.min(255, rgb[c] * k) * a);
  }
  if (reshape) {
    // Trial: where the proposed shape is wider or longer than the visible tooth, extend the tooth into the dark mouth only.
    // Never above the visible gum edge of the tooth, and never over lip (red): gum and lip are left as photographed.
    const top = new Int32Array(W).fill(-1);
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (wt[y * W + x] > 0.5) { top[x] = y; break; }
    const sm = new Int32Array(W).fill(-1);
    for (let x = 0; x < W; x++) { const v: number[] = []; for (let k = -6; k <= 6; k++) { const t = top[Math.max(0, Math.min(W - 1, x + k))]; if (t >= 0) v.push(t); } if (v.length >= 5) { v.sort((p1, p2) => p1 - p2); sm[x] = v[Math.floor(v.length / 2)]; } }
    const real = new Uint8Array(W); for (let x = 0; x < W; x++) real[x] = sm[x] >= 0 ? 1 : 0;
    // smooth the edge so the extension has no steps
    { const k = Math.max(3, Math.round(W / 45)); for (let pass = 0; pass < 3; pass++) { const o = Int32Array.from(sm); for (let x = 0; x < W; x++) { if (!real[x]) continue; let t = 0, c = 0; for (let j = -k; j <= k; j++) { const xx = x + j; if (xx >= 0 && xx < W && real[xx]) { t += o[xx]; c++; } } sm[x] = Math.round(t / c); } } }
    // columns just outside the tooth row borrow the nearest tooth top, so a widened tooth keeps a flat top
    let last = -1; for (let x = 0; x < W; x++) { if (sm[x] >= 0) last = sm[x]; else if (last >= 0 && mk[(Math.max(0, H >> 1) * W + x) * 4] > 0) sm[x] = last; }
    last = -1; for (let x = W - 1; x >= 0; x--) { if (sm[x] >= 0) last = sm[x]; else if (last >= 0) sm[x] = last; }
    g.putImageData(im, 0, 0);
    const im3 = g.getImageData(0, 0, W, H); const p3 = im3.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, a = mk[i * 4] / 255;
      if (a <= 0.02 || wt[i] > 0.5 || sm[x] < 0 || y < sm[x]) continue;
      const w2 = a * sig((rt - red[i]) / rs) * strength;
      if (w2 <= 0.02) continue;
      for (let c = 0; c < 3; c++) p3[i * 4 + c] = Math.round(p3[i * 4 + c] * (1 - w2) + rgb[c] * 0.66 * w2);
    }
    // limited, feathered extension above the visible tooth edge (a soft crown-lengthening look), capped at CAP_MM
    const capPx = Math.max(2, (CAP_MM / d.mmPerPx) * scale);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, a = mk[i * 4] / 255;
      if (a <= 0.02 || !real[x] || y >= sm[x]) continue;
      const dist = sm[x] - y;
      if (dist > capPx) continue;
      const w3 = a * strength * 0.9 * Math.pow(1 - dist / capPx, 1.3);
      for (let c = 0; c < 3; c++) p3[i * 4 + c] = Math.round(p3[i * 4 + c] * (1 - w3) + rgb[c] * 0.9 * w3);
    }
    g.putImageData(im3, 0, 0);
    return;
  }
  g.putImageData(im, 0, 0);
}
