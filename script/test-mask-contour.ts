import { maskContour } from "../client/src/lib/autoDesign";
import type { P2 } from "../client/src/lib/screening";
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`); if (!ok) failed++; };
const W = 56, H = 72;
const polygon: P2[] = [{ x: 24, y: 5 }, { x: 30, y: 13 }, { x: 34, y: 30 }, { x: 32, y: 50 }, { x: 25, y: 66 }, { x: 10, y: 50 }, { x: 13, y: 30 }, { x: 18, y: 13 }];
const inside = (x: number, y: number) => {
  let yes = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) yes = !yes;
  }
  return yes;
};
const rgba = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x + 0.5, y + 0.5)) rgba[(y * W + x) * 4 + 3] = 255;
const traced = maskContour({ data: rgba, width: W, height: H }, 100, 200);
check("tapered canine mask produces a closed boundary", !!traced && traced.length >= 24, `points=${traced?.length ?? 0}`);
if (traced) {
  const span = (ps: P2[]) => Math.max(...ps.map(p => p.x)) - Math.min(...ps.map(p => p.x));
  const top = traced.filter(p => p.y < 216), lower = traced.filter(p => p.y > 245);
  check("boundary retains a cervical end narrower than the incisal cusp", span(top) < span(lower) * 0.8, `upper=${span(top).toFixed(1)} lower=${span(lower).toFixed(1)}`);
  const shifted = maskContour({ data: rgba, width: W, height: H }, 107, 211);
  check("contour preserves independent x and y offsets", !!shifted && shifted.length === traced.length && shifted.every((p, i) => Math.abs(p.x - traced[i].x - 7) < 1e-8 && Math.abs(p.y - traced[i].y - 11) < 1e-8));
  const minX = Math.min(...traced.map(p => p.x)), maxX = Math.max(...traced.map(p => p.x));
  check("asymmetric canine bounds follow the mask's x-shifted centre", Math.abs((minX + maxX) / 2 - 126) > 0.5);
}
check("empty mask is refused", maskContour({ data: new Uint8ClampedArray(W * H * 4), width: W, height: H }, 0, 0) === null);
process.exit(failed ? 1 : 0);
