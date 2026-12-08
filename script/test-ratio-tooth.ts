/**
 * A ladder slot with no traced contour is a design entry, not a crown.
 *
 * The design pushes a tooth for every slot the ladder visits, whether or not a box sits in it (autoDesign.ts:588), with
 * `real` undefined and no traced row. Nothing draws it: crownOf returns null for an absent contour and designSvg's ring test
 * drops a ring under three points. The repo fixture has one contour per slot, so it contains no such tooth and cannot test
 * any of that.
 *
 * Two measured facts, both asserted on returned objects:
 *   A. a design tooth with no contour, added beside the fixture's real contours, produces no crown and no export path -
 *      the crown count is the contour count and never one more;
 *   B. autoDesign run with boxes and no photograph makes every slot a ratio entry and draws nothing at all, which is the
 *      same boundary seen from the other side.
 *
 * Run with: npm run test:ratiotooth
 */
import { readFileSync } from "node:fs";
import { autoDesign } from "../client/src/lib/autoDesign";
import { crownOf, type ToothContour } from "../client/src/lib/panelRender";
import { designSvg } from "../client/src/lib/designExport";

let pass = 0, fail = 0;
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};
const assert = (c: unknown, m: string) => { if (!c) throw new Error(m); };

const fx = JSON.parse(readFileSync(new URL("./fixtures/panel-clinical-sample.json", import.meta.url), "utf8")) as { teeth: { fdi: number; points: [number, number][] }[] };
const contours: ToothContour[] = fx.teeth.map((t) => ({ fdi: t.fdi, points: t.points.map(([x, y]) => ({ x, y })), refused: false, enamelTopY: null }));
// sigma and the width verification are the renderer's own, as in test-export-geometry: an unverified width is withheld
// from the export, so the export boundary can only be measured on verified crowns.
const sigma = Math.max(3, 1572 * 0.008);
const crown = (fdi: number, pts: [number, number][] | undefined) => crownOf(fdi, pts as never, sigma, false, false, 0, null, false, 0, "verified");
const crowns = contours.map((c) => crown(c.fdi, c.points)).filter((c) => c !== null);
const paths = (svg: string) => (svg.match(/<path d=/g) || []).length; // designSvg emits one path per drawn crown
const RATIO_FDI = 14; // absent from the fixture (11, 12, 13, 21), so nothing below can collide with a real contour

console.log(`\nA. a design tooth with no contour adds no crown (fixture: ${contours.length} contours, ${crowns.length} crowns)`);
ok("the fixture's contours all become crowns", () => assert(crowns.length === contours.length, `${crowns.length} crowns from ${contours.length} contours`));
ok("crownOf returns null for a tooth with no contour", () => assert(crown(RATIO_FDI, undefined) === null));
ok("adding that tooth to the set does not raise the crown count", () => {
  const withRatio: [number, [number, number][] | undefined][] = [...contours.map((c) => [c.fdi, c.points] as [number, [number, number][]]), [RATIO_FDI, undefined]];
  const drawn = withRatio.map(([fdi, pts]) => crown(fdi, pts)).filter((c) => c !== null);
  assert(drawn.length === contours.length, `${drawn.length} crowns from ${withRatio.length} design teeth`);
  assert(!drawn.some((c) => c!.fdi === RATIO_FDI), `fdi ${RATIO_FDI} became a crown`);
});
ok("a contour too short to be a ring is not a crown either", () => {
  assert(crown(RATIO_FDI, [[0, 0], [10, 0], [10, 10]]) === null, "a 3-point contour became a crown");
});
ok("and the export drops a ring too short to draw", () => {
  const twoPoint = crowns.map((c, i) => (i === 0 ? { ...c!, ring: c!.ring.slice(0, 2) } : c!));
  assert(paths(designSvg(twoPoint as never, null, "none")) === crowns.length - 1, "a 2-point ring was drawn");
});
ok("and the export carries the same count, never one more", () => {
  const svg = designSvg(crowns as never, null, "none");
  assert(paths(svg) === crowns.length, `${paths(svg)} paths for ${crowns.length} crowns`);
  assert(!svg.includes(`#${RATIO_FDI}:`), `the file carries a tooth #${RATIO_FDI}`);
});

console.log("\nB. with boxes and no photograph every slot is a ratio entry and nothing is drawn");
const tooth = (cx: number, bottom: number, w = 40, h = 52): any => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, incisalDown: true });
const d = autoDesign({ teeth: [-130, -86, -43, 43, 86, 130].map((x) => tooth(300 + x, 200)), region: { x0: 0, y0: 0 } } as never);
ok("autoDesign returns a design", () => assert(d, "autoDesign refused the fixture"));
ok("every design tooth is a ratio entry, none has a contour", () => {
  const design = d!;
  assert(design.teeth.length > 0, "no design teeth at all");
  assert(design.teeth.every((t) => !t.real || t.real.length < 3), `${design.teeth.filter((t) => t.real && t.real.length >= 3).length} teeth had a contour without a photograph`);
});
ok("so no crown is drawn from it", () => {
  const design = d!;
  assert(design.teeth.map((t) => crown(t.fdi, t.real as never)).filter((c) => c !== null).length === 0, "a crown was drawn");
  assert(designSvg([] as never, null, "none") === "", "an empty crown set emitted a document");
});

console.log(fail ? `\n${fail} FAILURE(S), ${pass} passed` : `\nratio tooth: ${pass} assertions passed`);
process.exit(fail ? 1 : 0);
