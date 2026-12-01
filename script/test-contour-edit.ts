import { controlPoints, toPolygon, moveControlPoint, overlapFraction, recheckOverlaps, applyEdit, type Pt } from "../client/src/lib/contourEdit";
let bad = 0; const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log("FAIL", m); } };
const ell = (cx: number, cy: number, rx: number, ry: number, n = 60): Pt[] => Array.from({ length: n }, (_, i) => ({ x: cx + rx * Math.cos((2 * Math.PI * i) / n), y: cy + ry * Math.sin((2 * Math.PI * i) / n) }));
const a = ell(50, 50, 20, 30);
const cp = controlPoints(a, 12); ok(cp.length === 12, "12 control points");
const back = toPolygon(cp); const dev = Math.max(...back.map((p) => Math.abs(Math.hypot((p.x - 50) / 20, (p.y - 50) / 30) - 1))); ok(dev < 0.05, "rebuilt outline stays within 5% of the ellipse (" + dev.toFixed(3) + ")");
ok(moveControlPoint(cp, 3, { x: 0, y: 0 })[3].x === 0 && cp[3].x !== 0, "move is non-mutating");
ok(overlapFraction(ell(50, 50, 20, 30), ell(200, 50, 20, 30)) === 0, "far apart: no overlap");
const o = overlapFraction(ell(50, 50, 20, 30), ell(60, 50, 20, 30)); ok(o > 0.3 && o < 0.8, "heavy overlap detected " + o.toFixed(2));
ok(recheckOverlaps([ell(50, 50, 20, 30), ell(95, 50, 20, 30)]).length === 0, "touching-free neighbours pass");
const L = ell(10, 50, 20, 30);
const r = applyEdit(a, a, 1, 0, { x: 85, y: 50 }, { left: L }); // drag right-most point... point 0 is at angle 0 (x=70) moved to 85
ok(r.entry.maxShiftPx > 5, "edit logged with shift " + r.entry.maxShiftPx);
const r2 = applyEdit(a, a, 1, 6, { x: 20, y: 50 }, { left: L }); // pull left-most point (x=30) outward left into the neighbour
ok(r2.entry.overlaps.length === 1, "edit into neighbour is flagged as overlap, not removed");
ok(a[0].x === 70, "automatic outline untouched");
console.log(bad ? `${bad} failed` : "contour edit engine: all checks passed"); process.exit(bad ? 1 : 0);
