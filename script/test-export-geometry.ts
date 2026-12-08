/**
 * The outline SVG draws the crowns the panel draws, on a frame where the export is allowed.
 *
 * Why this gate exists: the export used to stroke the design tooth's raw `.poly`, the ideal form, so tooth 12 left the app at
 * 1.31 times the traced width and 1.66 times its height - a shape the panel never showed, inside a file someone else opens.
 * The export now consumes the crowns the renderer placed. This test compares the two surfaces crown by crown, and it also
 * holds the refusal: a withheld design produces no document at all, checked inside designSvg rather than at the button.
 *
 * Fixture: script/fixtures/panel-clinical-sample.json, the contour set the panel renderer is exercised on. It is a contour
 * fixture, not a capture, so it says nothing about whether a photo passes the capture checks; what it establishes is that
 * when a design is allowed, the export and the panel carry the same geometry.
 *
 * Run with: npm run test:exportgeom
 */
import { readFileSync } from "node:fs";
import { crownOf, type Crown, type ToothContour } from "../client/src/lib/panelRender";
import { designSvg } from "../client/src/lib/designExport";

const TOL = 2; // px: the SVG path is a spline through the same ring, so overshoot is sub-pixel; 2 px is a stated allowance

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

const fx = JSON.parse(readFileSync(new URL("./fixtures/panel-clinical-sample.json", import.meta.url), "utf8")) as { teeth: { fdi: number; points: [number, number][] }[] };
const contours: ToothContour[] = fx.teeth.map((t) => ({ fdi: t.fdi, points: t.points.map(([x, y]) => ({ x, y })), refused: false, enamelTopY: null }));
// sigma is the renderer's own: max(3, panelWidth * 0.008). The fixture is a full-frame contour set, so its width is used.
const sigma = Math.max(3, 1572 * 0.008);
const crowns = contours
  .map((t) => crownOf(t.fdi, t.points, sigma, false, false, 0, null, false, 0, "verified"))
  .filter((c): c is Crown => !!c);

// the geometry the panel carries
const panelGeo = crowns.map((c) => {
  const xs = c.ring.map((p) => p.x), ys = c.ring.map((p) => p.y);
  return { fdi: c.fdi, w: c.width, h: c.height, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
});

// the geometry the SVG carries: every <path d="..."> parsed back to its own bbox, in the file's shifted coordinates
const svg = designSvg(crowns, null, "none");
const paths = Array.from(svg.matchAll(/<path d="([^"]+)"/g)).map((m) => {
  const nums = m[1].match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) { xs.push(nums[i]); ys.push(nums[i + 1]); }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
});

ok("the export draws one path per drawn crown", paths.length === crowns.length, `${paths.length} paths, ${crowns.length} crowns`);
ok("the export draws nothing when the design is withheld", designSvg([], null, "none") === "", "an empty crown list must produce no document");
const refusedAll = crowns.map((c) => ({ ...c, refused: true }));
const withheld = designSvg(refusedAll, null, "none");
ok("a fully refused design produces no <svg> at all", withheld === "" && !/<svg/.test(withheld), `${withheld.length} chars`);

// crown by crown: same width and height, and no box wider or taller than the panel's
let worstW = 0, worstH = 0;
crowns.forEach((c, i) => {
  const p = paths[i], g = panelGeo[i];
  if (!p) return;
  const dw = Math.abs((p.x1 - p.x0) - g.w), dh = Math.abs((p.y1 - p.y0) - g.h);
  worstW = Math.max(worstW, dw); worstH = Math.max(worstH, dh);
});
ok(`every crown's width matches the panel within ${TOL} px`, worstW <= TOL, `worst ${worstW.toFixed(2)} px`);
ok(`every crown's height matches the panel within ${TOL} px`, worstH <= TOL, `worst ${worstH.toFixed(2)} px`);
// the union box: the file must not be larger than the panel's own drawing by more than the tolerance
const svgUnion = paths.reduce((a, p) => ({ x0: Math.min(a.x0, p.x0), x1: Math.max(a.x1, p.x1), y0: Math.min(a.y0, p.y0), y1: Math.max(a.y1, p.y1) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
const panelUnion = panelGeo.reduce((a, p) => ({ x0: Math.min(a.x0, p.x0), x1: Math.max(a.x1, p.x1), y0: Math.min(a.y0, p.y0), y1: Math.max(a.y1, p.y1) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
const dUnionW = (svgUnion.x1 - svgUnion.x0) - (panelUnion.x1 - panelUnion.x0);
const dUnionH = (svgUnion.y1 - svgUnion.y0) - (panelUnion.y1 - panelUnion.y0);
ok(`no path box exceeds the panel's drawing by more than ${TOL} px`, dUnionW <= TOL && dUnionH <= TOL, `union excess ${dUnionW.toFixed(2)} x ${dUnionH.toFixed(2)} px`);
ok("the export carries no raw .poly path", !/poly/.test(svg));

// THE DEFECT THIS CATCHES: the first version of the fix filtered on !refused alone and drew crowns the panel suppresses.
// The panel's condition is crownIsDrawn, which requires a verified width. The same crowns, unverified, must export nothing.
const unverified = contours
  .map((t) => crownOf(t.fdi, t.points, sigma, false, false, 0, null, false, 0, "unverified"))
  .filter((c): c is Crown => !!c);
const svgUnverified = designSvg(unverified, null, "none");
ok("crowns the panel would not draw are not exported", unverified.length === crowns.length && svgUnverified === "", `${unverified.length} crowns with rings, ${svgUnverified.length} chars exported`);
const refusedOne = crowns.map((c, i) => (i === 0 ? { ...c, refused: true } : c));
ok("one refused crown leaves the other three and drops one path", (designSvg(refusedOne, null, "none").match(/<path/g) || []).length === crowns.length - 1);


// THE TWO BOUNDARIES between a tooth and a picture. Neither was asserted anywhere; the identity gate measured both by hand
// and these are its numbers. crownOf is the panel's only gate before a contour becomes a crown, and designSvg's ring test is
// the only thing before the path builder - crownIsDrawn does not look at the ring, so a proposed verified crown with an empty
// ring passes it.
// Proven by injection, and the two boundaries fail differently, which is worth knowing before reading a red run:
//   - lowering crownOf's floor to one point turns "crownOf refuses a contour under five points" red, by name;
//   - removing designSvg's ring test crashes the suite before the empty-ring assertion runs, with
//     "TypeError: Cannot read properties of undefined (reading 'x')" at designExport.ts:18 and exit 1. So the ring guard is
//     protected by a loud crash rather than by the count below, and the count below is what protects it while the guard is
//     in place.
console.log("\nE. the boundaries that keep a tooth with no contour out of the picture and the file");
{
  const c0 = crowns[0];
  ok("crownOf refuses a contour that is absent", crownOf(c0.fdi, undefined as never, 1.2) === null);
  ok("crownOf refuses a contour under five points", crownOf(c0.fdi, c0.ring.slice(0, 4), 1.2) === null);
  const paths = (svg: string) => (svg.match(/<path/g) || []).length;
  ok("an empty ring emits no path", paths(designSvg([{ ...c0, ring: [] }], null, "none")) === 0);
  ok("a three-point ring emits one path", paths(designSvg([{ ...c0, ring: c0.ring.slice(0, 3) }], null, "none")) === 1);
  ok("a five-point ring emits one path", paths(designSvg([{ ...c0, ring: c0.ring.slice(0, 5) }], null, "none")) === 1);
  ok("and the full ring still emits one", paths(designSvg([c0], null, "none")) === 1);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
