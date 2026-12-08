/** Crown-shape fitting: the outline must recover the mask's size and tilt, and stay a crown, not a balloon. */
import { fitCrown, crownPoly, CROWN_CERVICAL_TAPER, crownSilhouette, crownProportions, WIDEST_AT_RANGE, EDGE_HALF_RANGE } from "../client/src/lib/crownShape";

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
// The mask is rotated clockwise on screen, so its incisal (bottom) end swings image-LEFT. fitCrown.tiltDeg is the rotation
// the outline is DRAWN at, so it reads +4 for that mask: the drawing has to lean the way the mask does, and the check below
// is the one that catches a sign flip in either direction. The clinical sign (positive = incisal end leans image-right)
// lives on the traced row's axisDeg, not on this field.
check("a 4 deg clockwise mask (incisal end image-left) is drawn at +4 deg", Math.abs(ft.tiltDeg - 4) < 1.5, `tilt ${ft.tiltDeg.toFixed(1)}`);
const lowestX = (poly: { x: number; y: number }[]) => { const ym = Math.max(...poly.map((q) => q.y)); const s = poly.filter((q) => q.y >= ym - 1); return s.reduce((u, q) => u + q.x, 0) / s.length; };
const ptilt = crownPoly(ft, "central"), maskPts = rect(30, 44, 100, 200, 4);
check("the drawn outline leans the same way the mask does", Math.sign(lowestX(ptilt) - ft.cx) === Math.sign(lowestX(maskPts) - 100), `mask ${(lowestX(maskPts) - 100).toFixed(2)} px, drawn ${(lowestX(ptilt) - ft.cx).toFixed(2)} px`);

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

// ---- silhouette: the outline follows the mask where the mask is a single crown, and refuses where it is not ----
const spanAt = (poly: { x: number; y: number }[], lo: number, hi: number) => {
  const ys = poly.map((q) => q.y), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const a = y0 + (y1 - y0) * lo, b = y0 + (y1 - y0) * hi;
  const xs = poly.filter((q) => q.y >= a && q.y <= b).map((q) => q.x);
  return xs.length > 1 ? Math.max(...xs) - Math.min(...xs) : 0;
};

const sil = crownSilhouette(p);
check("a crown-shaped mask gets a silhouette", !!sil, sil ? `${sil.length} points` : "null");
if (sil) {
  const wIn = spanAt(p, 0.4, 0.6), wOut = spanAt(sil, 0.4, 0.6);
  check("the silhouette hugs the mask width at mid height", Math.abs(wOut - wIn) < 0.12 * wIn, `in ${wIn.toFixed(1)} out ${wOut.toFixed(1)}`);
  const yIn = p.map((q) => q.y), yOut = sil.map((q) => q.y);
  check("the silhouette stays inside the mask box vertically", Math.min(...yOut) >= Math.min(...yIn) - 3 && Math.max(...yOut) <= Math.max(...yIn) + 1.5, `in ${Math.min(...yIn).toFixed(0)}-${Math.max(...yIn).toFixed(0)} out ${Math.min(...yOut).toFixed(0)}-${Math.max(...yOut).toFixed(0)}`);
  check("the silhouette keeps the cervical end narrower than the body", spanAt(sil, 0.06, 0.16) < spanAt(sil, 0.4, 0.6) * 0.98, `top ${spanAt(sil, 0.06, 0.16).toFixed(1)} mid ${spanAt(sil, 0.4, 0.6).toFixed(1)}`);
}

// a mask merged with a neighbour at the gum: the crown widens at its upper end, which no single crown does
const merged = p.map((q) => { const t = (Math.max(...p.map((z) => z.y)) - q.y) / f.h; return t > 0.6 ? { x: f.cx + (q.x - f.cx) * 1.7, y: q.y } : { x: q.x, y: q.y }; });
check("a mask merged with a neighbour at the gum is refused", crownSilhouette(merged) === null);

// pinched at the incisal end: a balloon, not a crown
const balloon = rect(34, 44).map((q) => (q.y > 210 ? { x: 100 + (q.x - 100) * 0.35, y: q.y } : q));
check("a balloon pinched at the incisal end is refused", crownSilhouette(balloon) === null);

// a ragged spike on one side
const ragged = rect(30, 44, 100, 200, 0, 0).map((q, i) => (i % 5 === 0 && q.x > 110 ? { x: q.x + 9, y: q.y } : q));
check("a ragged edge is refused", crownSilhouette(ragged) === null);

// contacts: where the neighbours nearly touch, the crown ends on the shared boundary on that side
const cs = crownSilhouette(p, { right: Math.max(...p.map((q) => q.x)) - 3, left: Math.min(...p.map((q) => q.x)) + 3 });
check("contacts clamp both sides", !!cs && Math.max(...cs.map((q) => q.x)) <= Math.max(...p.map((q) => q.x)) - 2.5 && Math.min(...cs.map((q) => q.x)) >= Math.min(...p.map((q) => q.x)) + 2.5);

const profCrown = crownProportions(p);
check("a crown-shaped mask gives proportions", !!profCrown, profCrown ? `widestAt ${profCrown.widestAt.toFixed(2)} edgeHalf ${profCrown.edgeHalf.toFixed(2)}` : "null");
if (profCrown) {
  check("widest point is inside the allowed range", profCrown.widestAt >= WIDEST_AT_RANGE[0] && profCrown.widestAt <= WIDEST_AT_RANGE[1]);
  check("incisal edge width is inside the allowed range", profCrown.edgeHalf >= EDGE_HALF_RANGE[0] && profCrown.edgeHalf <= EDGE_HALF_RANGE[1]);
}
// a trapezoid: 6 px half-width at the top, 15 px at the incisal end, 44 px tall
const taperMask: { x: number; y: number }[] = [];
for (let i = 0; i <= 20; i++) { const t = i / 20; taperMask.push({ x: 100 - (6 + 9 * t), y: 178 + 44 * t }); }
for (let i = 0; i <= 20; i++) { const t = 1 - i / 20; taperMask.push({ x: 100 + (6 + 9 * t), y: 178 + 44 * t }); }
const pt2 = crownProportions(taperMask);
check("a bottom-wide mask reads its widest point low", !!pt2 && pt2.widestAt < 0.35, pt2 ? `widestAt ${pt2.widestAt.toFixed(2)}` : "null");
const wide = crownPoly(f, "central", 10, { widestAt: 0.26, edgeHalf: 0.92 });
const narrow = crownPoly(f, "central", 10, { widestAt: 0.26, edgeHalf: 0.70 });
check("the fitted edge width changes the drawing", spanAt(wide, 0.94, 1.0) > spanAt(narrow, 0.94, 1.0) + 1, `wide ${spanAt(wide, 0.94, 1.0).toFixed(1)} narrow ${spanAt(narrow, 0.94, 1.0).toFixed(1)}`);
check("a fitted outline still stays inside the fitted box", Math.max(...wide.map((q) => q.x)) - Math.min(...wide.map((q) => q.x)) <= f.w + 0.5 && Math.max(...wide.map((q) => q.y)) - Math.min(...wide.map((q) => q.y)) <= f.h + 0.5);
check("a mask too small to read gives no proportions", crownProportions([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3 }]) === null);

console.log(fails ? `crown: ${fails} FAILED` : "crown: all checks passed");
process.exit(fails ? 1 : 0);
