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
export function renderVeneer(canvas: HTMLCanvasElement, src: HTMLCanvasElement, d: AutoDesign, rgb: [number, number, number], strength = 0.7) {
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
  g.putImageData(im, 0, 0);
}
