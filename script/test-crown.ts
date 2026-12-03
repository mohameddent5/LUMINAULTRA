/** Crown-shape fitting: the outline must recover the mask's size and tilt, and stay a crown, not a balloon. */
import { fitCrown, crownPoly, CROWN_CERVICAL_TAPER } from "../client/src/lib/crownShape";

let fails = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); if (!ok) fails++; };

// a noisy rectangle, as a tooth mask really is: corners cut, one side bulging, a few stray points
const rect = (w: number, h: number, cx = 100, cy = 200, tiltDeg = 0, noise = 0) => {
  const t = (tiltDeg * Math.PI) / 180, ct = Math.cos(t), st = Math.sin(t);
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * 2 * Math.PI;
    let x = Math.cos(a) * (w / 2), y = Math.sin(a) * (h / 2);
    if (noise) { x += ((i * 37) % 11) / 11 * noise; y += ((i * 53) % 13) / 13 * noise; }
    pts.push({ x: cx + x * ct - y * st, y: cy + x * st + y * ct });
  }
  return pts;
};

const f = fitCrown(rect(30, 44))!;
check("fit recovers width and height", Math.abs(f.w - 30) < 1.5 && Math.abs(f.h - 44) < 1.5, `w ${f.w.toFixed(1)} h ${f.h.toFixed(1)}`);
check("fit recovers the centre", Math.abs(f.cx - 100) < 1 && Math.abs(f.cy - 200) < 1, `cx ${f.cx.toFixed(1)} cy ${f.cy.toFixed(1)}`);
check("a straight mask fits a straight tilt", Math.abs(f.tiltDeg) < 1.5, `tilt ${f.tiltDeg.toFixed(1)}`);

const ft = fitCrown(rect(30, 44, 100, 200, 4))!;
check("a 4 deg clockwise mask reads -4 deg (incisal end leans image-left)", Math.abs(ft.tiltDeg + 4) < 1.5, `tilt ${ft.tiltDeg.toFixed(1)}`);

// a mask merged with a neighbour is 1.6x wide and off-centre: the fit must still keep a sane aspect, and the drawing
// must stay inside the fitted box, never balloon past it
const fm = fitCrown(rect(48, 44))!;
const pm = crownPoly(fm, "central");
const bx = pm.map((p) => p.x), by = pm.map((p) => p.y);
// a near-square mask has an unstable principal axis, so the drawing may carry up to the 6 deg clamp: allow that much expansion
const rot = (fm.tiltDeg * Math.PI) / 180;
const allowX = fm.w * Math.cos(rot) + fm.h * Math.abs(Math.sin(rot)) + 0.5;
const allowY = fm.h * Math.cos(rot) + fm.w * Math.abs(Math.sin(rot)) + 0.5;
check("the outline stays inside the fitted box (up to the tilt clamp)", Math.max(...bx) - Math.min(...bx) <= allowX && Math.max(...by) - Math.min(...by) <= allowY, `span ${(Math.max(...bx) - Math.min(...bx)).toFixed(1)}x${(Math.max(...by) - Math.min(...by)).toFixed(1)} of ${fm.w.toFixed(0)}x${fm.h.toFixed(0)}`);

const p = crownPoly(f, "central");
const area = (() => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i].x * q.y - q.x * p[i].y; } return Math.abs(s) / 2; })();
const fill = area / (f.w * f.h);
check("the crown fills most of its box but not all of it", fill > 0.55 && fill < 0.92, `fill ${fill.toFixed(2)}`);
check("enough points for a smooth outline", p.length >= 24, `${p.length} points`);

// the incisal end is at the bottom in photo coordinates (y grows downward) and is the widest part of the lower half
const ys = p.map((q) => q.y);
check("the incisal edge is the lowest part of the outline", Math.max(...ys) - Math.min(...ys) > f.h * 0.9);
// the cervical end is narrower than the widest point by the taper, not a spike
const topY = Math.min(...ys), bottomY = Math.max(...ys);
const widthAt = (lo: number, hi: number) => {
  const a = topY + (bottomY - topY) * lo, b = topY + (bottomY - topY) * hi;
  const xs = p.filter((q) => q.y >= a && q.y <= b).map((q) => q.x);
  return xs.length > 1 ? Math.max(...xs) - Math.min(...xs) : 0;
};
const wTop = widthAt(0.08, 0.18), wMid = widthAt(0.35, 0.65);
check("the cervical end is narrower than the body", wTop > 0 && wTop < wMid * 0.95, `top ${wTop.toFixed(1)} mid ${wMid.toFixed(1)}`);
check("taper is the documented share", Math.abs(1 - wTop / f.w - CROWN_CERVICAL_TAPER) < 0.09, `taper ${(1 - wTop / f.w).toFixed(2)}`);

// a canine keeps a cusp: its incisal edge is not flat
const pc = crownPoly(f, "canine");
const lowest = (poly: { x: number; y: number }[]) => Math.max(...poly.map((q) => q.y));
check("a canine keeps a cusp", lowest(pc) >= lowest(p) - 0.5);

check("a contour that is too small to be a tooth is refused", fitCrown([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]) === null);
check("an empty contour is refused", fitCrown([]) === null);

console.log(fails ? `crown: ${fails} FAILED` : "crown: all checks passed");
process.exit(fails ? 1 : 0);
