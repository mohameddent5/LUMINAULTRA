/**
 * Canonical normalised coordinates (Supplement section 3).
 * Points cross module boundaries as fractions of the source image (0..1 on both
 * axes), so a crop, a resize or a working-resolution cap cannot change them.
 */
export interface NPoint { x: number; y: number }
export const toNorm = (p: { x: number; y: number }, w: number, h: number): NPoint => ({ x: p.x / w, y: p.y / h });
export const fromNorm = (p: NPoint, w: number, h: number): { x: number; y: number } => ({ x: p.x * w, y: p.y * h });
/** Crop-local pixels to canonical coordinates of the full image. */
export const cropToNorm = (p: { x: number; y: number }, x0: number, y0: number, w: number, h: number): NPoint => toNorm({ x: p.x + x0, y: p.y + y0 }, w, h);
export const normToCrop = (p: NPoint, x0: number, y0: number, w: number, h: number): { x: number; y: number } => { const q = fromNorm(p, w, h); return { x: q.x - x0, y: q.y - y0 }; };
/** True when every point sits inside the unit square (small tolerance). */
export const inUnit = (ps: NPoint[], tol = 1e-6) => ps.every((p) => p.x >= -tol && p.x <= 1 + tol && p.y >= -tol && p.y <= 1 + tol);
