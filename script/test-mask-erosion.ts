/**
 * The mask erosion that segmentation's rule puts before tracing: a fixed number of photo pixels off every kept mask, applied to
 * the mask rather than to the drawn outline afterwards.
 *
 * What is checked here is the mechanism and its record, not an accuracy claim. That the erosion removes exactly that many pixels,
 * that the outline is traced from the eroded mask, that a mask too small to survive it keeps an outline and records the radius it
 * really got, and that the app ships the one named constant with the scale question recorded beside it. The signed distance
 * against his ink is a different measurement and needs his frames and his ink; this suite says nothing about it.
 *
 * Run with: npm run test:mask-erosion
 */
import { EROSION_PULL_CORRECTION_PX, EROSION_PX_AT_1280, TRACER_PULL_PX, erodeMaskPx, largestPiece, maskContour, maskErodePx, traceMask } from "../client/src/lib/autoDesign";
import { buildRecord, provenanceReportLines, type LineProvenance } from "../client/src/lib/contourProvenance";

let f = 0;
const check = (name: string, ok: boolean, detail?: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` (${detail})` : ""}`); if (!ok) f++; };

type M = { data: Uint8ClampedArray; width: number; height: number };
const maskOf = (w: number, h: number, inside: (x: number, y: number) => boolean): M => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) { const i = (y * w + x) * 4; data[i] = 200; data[i + 1] = 210; data[i + 2] = 220; data[i + 3] = 255; }
  return { data, width: w, height: h };
};
const countMask = (m: M) => { let n = 0; for (let i = 3; i < m.data.length; i += 4) if (m.data[i] > 40) n++; return n; };
const boxOf = (m: M) => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.data[(y * m.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, x1, y0, y1 };
};
const polyBox = (p: { x: number; y: number }[]) => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) });
const line = (o: Partial<LineProvenance>): LineProvenance => ({ fdi: 11, origin: "finder", fromProposal: null, acceptedUntouched: null, band: null, derivedBy: null, splitFromFdi: null, outlineRefused: false, erosionPx: null, maskFragments: null, ...o });
const one = (l: LineProvenance) => provenanceReportLines(buildRecord("c", [l], [])).lines.join(" ");

console.log("the erosion is exact, in the mask's own pixels");
{
  // a 40 px solid square: 4 px off each side leaves 32, and the pixel at distance exactly 4 goes, the one at 5 stays
  const sq = maskOf(80, 80, (x, y) => x >= 20 && x <= 59 && y >= 20 && y <= 59);
  const before = countMask(sq);
  const eroded = erodeMaskPx(sq, 4);
  const b = boxOf(eroded);
  check("40 px square keeps 32 px after a 4 px erosion, one pixel at each edge per pixel eroded", countMask(eroded) === 32 * 32, `${before} -> ${countMask(eroded)}`);
  check("...and the surviving box starts at 24 and ends at 55, so the edge moved exactly 4 px in", b.x0 === 24 && b.x1 === 55 && b.y0 === 24 && b.y1 === 55, JSON.stringify(b));
  check("the mask it was given is not changed by eroding a copy", countMask(sq) === 40 * 40, String(countMask(sq)));
  const zero = erodeMaskPx(sq, 0);
  check("a zero erosion is a copy of the same mask", countMask(zero) === countMask(sq) && boxOf(zero).x0 === boxOf(sq).x0);
  // a disk of radius 30 keeps its shape, shrunk: nothing survives past radius 26, and the outline is not eaten further in
  const disk = maskOf(90, 90, (x, y) => Math.hypot(x - 45, y - 45) <= 30);
  const dEroded = erodeMaskPx(disk, 4);
  let maxR = 0, kept = 0;
  for (let y = 0; y < 90; y++) for (let x = 0; x < 90; x++) if (dEroded.data[(y * 90 + x) * 4 + 3] > 40) { kept++; const r = Math.hypot(x - 45, y - 45); if (r > maxR) maxR = r; }
  const areaWant = Math.PI * 26 * 26;
  check("a disk of radius 30 shrinks to radius 26: nothing past 26 and nothing eaten below 25.5", maxR <= 26.5 && maxR >= 25.5, `max r ${maxR.toFixed(2)}`);
  check("...and its area is the disk of radius 26 within 5 %", Math.abs(kept - areaWant) / areaWant < 0.05, `${kept} px vs ${areaWant.toFixed(0)}`);
}

console.log("\nthe outline is traced from the eroded mask, not from the polygon afterwards");
{
  const disk = maskOf(90, 90, (x, y) => Math.hypot(x - 45, y - 45) <= 30);
  const plain = traceMask(disk, 0, 0, 0);
  const eroded = traceMask(disk, 0, 0, 4);
  check("a zero erosion returns the same contour the tracer gives on the raw mask", !!plain.poly && plain.erosionPx === 0 && JSON.stringify(plain.poly) === JSON.stringify(maskContour(disk, 0, 0)));
  check("...and records that nothing was eroded", plain.erosionPx === 0);
  const a = polyBox(plain.poly!), c = polyBox(eroded.poly!);
  const moved = [c.x0 - a.x0, a.x1 - c.x1, c.y0 - a.y0, a.y1 - c.y1];
  check("a 4 px erosion moves every side of the traced outline in by about 4 px", moved.every((d) => d >= 3 && d <= 5), JSON.stringify(moved.map((d) => +d.toFixed(2))));
  check("...and the trace records the radius it used", eroded.erosionPx === 4);
}

console.log("\na mask too small to survive the full erosion keeps an outline and records what it really got");
{
  const bar = maskOf(20, 60, (x, y) => x >= 8 && x <= 10 && y >= 5 && y <= 54);
  const r = traceMask(bar, 0, 0, 4);
  check("a 3 px wide bar still returns an outline", !!r.poly && r.poly.length >= 8, String(r.poly ? r.poly.length : null));
  // the ladder is half-pixel steps now, because the radius carries the pull correction: a 3 px bar survives 1.5 and not 4
  check("...with the largest radius that survived, never the one asked for", r.erosionPx > 0 && r.erosionPx < 4 && Math.abs(r.erosionPx % 0.5) < 1e-9, String(r.erosionPx));
  const tiny = maskOf(12, 12, (x, y) => x >= 3 && x <= 8 && y >= 3 && y <= 8); // 36 px, under the tracer's 40 px floor
  const t = traceMask(tiny, 0, 0, 4);
  check("a mask the tracer refuses at every radius records no erosion rather than a radius it did not use", t.poly === null && t.erosionPx === 0, JSON.stringify({ poly: t.poly, px: t.erosionPx }));
}

console.log("\nthe radius follows the photograph, and what the app ships");
{
  check("4 px is the fitted radius at a 1280 long side, one named constant", EROSION_PX_AT_1280 === 4, String(EROSION_PX_AT_1280));
  check("...a 1280 long side asks for it less the pull correction", maskErodePx(1280) === Math.round((EROSION_PX_AT_1280 - EROSION_PULL_CORRECTION_PX) * 20) / 20, String(maskErodePx(1280)));
  check("...and a 640 long side asks for the re-fitted 3 px less the same correction, not the 4 a fixed bias would give", Math.abs(maskErodePx(640) - (4 * Math.pow(0.5, 0.4) - EROSION_PULL_CORRECTION_PX)) < 0.03, String(maskErodePx(640)));
  const sizes = [480, 640, 800, 960, 1280, 1600, 2048];
  const radii = sizes.map(maskErodePx);
  check("the radius never falls as the photograph grows", radii.every((r, i) => i === 0 || r >= radii[i - 1]), JSON.stringify(radii));
  check("an unknown frame size asks for no erosion rather than a guessed one", maskErodePx(0) === 0 && maskErodePx(-3) === 0);
  const disk = maskOf(90, 90, (x, y) => Math.hypot(x - 45, y - 45) <= 30);
  check("the seam applies the radius for the photograph, fraction included, and reports what it used", traceMask(disk, 0, 0, maskErodePx(1280)).erosionPx === maskErodePx(1280), String(traceMask(disk, 0, 0, maskErodePx(1280)).erosionPx));
  check("the correction is smaller than the measured pull, because the drawn line moves in steps", EROSION_PULL_CORRECTION_PX > 0 && EROSION_PULL_CORRECTION_PX < TRACER_PULL_PX && maskErodePx(1280) < EROSION_PX_AT_1280, `${EROSION_PULL_CORRECTION_PX} of ${TRACER_PULL_PX} -> ${maskErodePx(1280)}`);
  check("the record carries the radius per line", buildRecord("c", [line({ erosionPx: 4 })], []).lines[0].erosionPx === 4);
  check("a line traced from an eroded mask says so", /traced from a mask eroded by 4 px/.test(one(line({ erosionPx: 4 }))), one(line({ erosionPx: 4 })));
  check("a line with no erosion says nothing about erosion", !/eroded/.test(one(line({ erosionPx: null }))), one(line({ erosionPx: null })));
}

console.log("\na mask that comes in pieces is traced from its largest piece, and what was dropped is carried");
{
  // a tooth with a two-pixel speck above it: the speck used to take the trace and the whole mask was refused
  const speck = maskOf(60, 80, (x, y) => (x >= 15 && x <= 44 && y >= 30 && y <= 69) || (x === 30 && y <= 1) || (x === 31 && y === 1));
  const r = traceMask(speck, 0, 0, 2);
  check("a tooth with a speck above it now traces", !!r.poly && r.poly.length >= 8, String(r.poly ? r.poly.length : null));
  check("...and the speck is counted, not silently dropped", !!r.fragments && r.fragments.dropped === 1 && r.fragments.droppedArea === 3, JSON.stringify(r.fragments));
  check("...and a speck of a few pixels is not called a fragmented mask", !!r.fragments && !r.fragments.fragmented, JSON.stringify(r.fragments));
  const box = r.poly ? polyBox(r.poly) : null;
  check("...and the outline is the tooth's, not the speck's", !!box && box.y0 > 20 && box.x0 > 8, JSON.stringify(box));
  // one tooth in two halves: the dropped half is most of the mask, so the outline may not read as a whole crown
  const halves = maskOf(80, 60, (x, y) => (x >= 10 && x <= 34 && y >= 10 && y <= 49) || (x >= 40 && x <= 64 && y >= 10 && y <= 49));
  const h = traceMask(halves, 0, 0, 2);
  check("two halves trace from one half", !!h.poly && h.poly.length >= 8);
  check("...and the record says the mask was fragmented", !!h.fragments && h.fragments.dropped === 1 && h.fragments.fragmented, JSON.stringify(h.fragments));
  const single = maskOf(60, 80, (x, y) => x >= 15 && x <= 44 && y >= 30 && y <= 69);
  check("a mask in one piece carries no fragment note", traceMask(single, 0, 0, 2).fragments === null);
  const tiny = maskOf(20, 20, (x, y) => x >= 8 && x <= 12 && y >= 8 && y <= 12);
  const t = traceMask(tiny, 0, 0, 2);
  check("a mask under the tracer's floor says so in words rather than nothing", t.poly === null && !!t.refused && /under the 40 px/.test(t.refused), String(t.refused));
  const lp = largestPiece(single);
  check("a mask in one piece is handed back untouched", lp.fragments === null && lp.img === single);
  const fragLine = line({ maskFragments: { dropped: 1, droppedArea: 120, fragmented: true } });
  check("a line traced from a fragmented mask says so and says what it may be", /came in 2 pieces, 120 px outside the kept one dropped, more than a tenth/.test(one(fragLine)), one(fragLine));
  const plain = line({ maskFragments: { dropped: 1, droppedArea: 3, fragmented: false } });
  check("a speck is named but not called a fragment", /came in 2 pieces, 3 px/.test(one(plain)) && !/more than a tenth/.test(one(plain)), one(plain));
  const refusedLine = provenanceReportLines(buildRecord("c", [], [], [{ fdi: 22, why: "the mask has 12 px, under the 40 px the tracer needs" }])).lines;
  check("a mask with no outline is named in the record with the tracer's reason", refusedLine.length === 1 && /tooth 22: the mask was there and no outline was traced \(the mask has 12 px/.test(refusedLine[0]), JSON.stringify(refusedLine));
}

console.log(f === 0 ? "\nmask erosion: all checks passed" : `\nmask erosion: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);
