/** Overlay renderer: boxes, the application's polygon, the contour, and the boundary ticks. */
import { encodePng } from "./png";
import type { Raster } from "./png";
import type { ContourClaim, Frame, Pt } from "./types";
import type { ExistingRow } from "./existing";

const RED = [226, 60, 52];
const BLUE = [52, 96, 220];
const GREEN = [24, 150, 96];
const CYAN = [0, 168, 190];
const ORANGE = [232, 140, 30];
const INK = [20, 20, 20];

function px(r: Raster, x: number, y: number, c: number[]): void {
  if (x < 0 || y < 0 || x >= r.w || y >= r.h) return;
  const o = (y * r.w + x) * 3;
  r.rgb[o] = c[0];
  r.rgb[o + 1] = c[1];
  r.rgb[o + 2] = c[2];
}

function line(r: Raster, a: Pt, b: Pt, c: number[]): void {
  let x0 = Math.round(a.x);
  let y0 = Math.round(a.y);
  const x1 = Math.round(b.x);
  const y1 = Math.round(b.y);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 5000; guard++) {
    px(r, x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

function rect(r: Raster, x: number, y: number, w: number, h: number, c: number[]): void {
  line(r, { x, y }, { x: x + w, y }, c);
  line(r, { x: x + w, y }, { x: x + w, y: y + h }, c);
  line(r, { x: x + w, y: y + h }, { x, y: y + h }, c);
  line(r, { x, y: y + h }, { x, y }, c);
}

function polyline(r: Raster, pts: Pt[], c: number[], closed: boolean): void {
  for (let i = 0; i + 1 < pts.length; i++) line(r, pts[i], pts[i + 1], c);
  if (closed && pts.length > 2) line(r, pts[pts.length - 1], pts[0], c);
}

function tick(r: Raster, x: number, y: number, ok: boolean): void {
  for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) px(r, x + dx, y + dy, ok ? GREEN : RED);
}

export function drawOverlay(frame: Frame, existing: ExistingRow[], claims: ContourClaim[], drawTruth: boolean): Raster {
  const r: Raster = { w: frame.w, h: frame.h, rgb: new Uint8Array(frame.rgb) };
  frame.teeth.forEach((t, i) => {
    if (drawTruth && t.gt) {
      for (const pts of Object.values(t.gt)) if (pts) polyline(r, pts, CYAN, false);
    }
    const ex = existing[i];
    if (ex?.polygon) polyline(r, ex.polygon, BLUE, true);
    const claim = claims[i];
    if (claim?.polygon) polyline(r, claim.polygon, claim.status === "contoured" ? GREEN : ORANGE, true);
    rect(r, t.box.x, t.box.y, t.box.w, t.box.h, RED);
    const order = ["mesial", "distal", "incisal", "cervical"] as const;
    order.forEach((n, k) => tick(r, Math.round(t.box.x + k * 6), Math.round(t.box.y + t.box.h + 3), claim?.boundaries[n].status === "found"));
    px(r, Math.round(t.box.x), Math.round(t.box.y), INK);
  });
  return r;
}

export function encodeOverlay(r: Raster): Buffer {
  return encodePng(r);
}
