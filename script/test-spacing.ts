/** Spacing geometry tests on synthetic tooth boxes. Run with `npm run test:spacing`. */
import { spacingNotes, upperGaps } from "../client/src/lib/spacingGeometry";

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`  ${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failed++;
}
// arch boxes overlap by about 20% of width, as on his plain photos
function row(gaps: number[]) {
  const teeth: any[] = [];
  let x = 0;
  for (let i = 0; i < gaps.length + 1; i++) {
    teeth.push({ id: i + 1, bx: x, by: 10, bw: 50, bh: 60 });
    x += 50 + (gaps[i] ?? 0) * 50;
  }
  return { teeth } as any;
}
const plain = row([-0.2, -0.2, -0.2, -0.2, -0.2]);
check("plain row gives no note", spacingNotes(plain).length === 0);
const noisy = row([-0.24, -0.1, -0.2, -0.16, -0.2]);
check("12% jitter gives no note", spacingNotes(noisy).length === 0);
const diastema = row([-0.2, -0.2, 0.4, -0.2, -0.2]);
const n = spacingNotes(diastema);
check("diastema pair fires as space", n.length === 1 && n[0].kind === "space" && n[0].between[0] === 3);
const missing = row([-0.2, -0.2, 0.7, -0.2, -0.2]);
const m = spacingNotes(missing);
check("wide gap fires as missing", m.length === 1 && m[0].kind === "missing");
check("fewer than 4 teeth gives nothing", upperGaps(row([0.5, 0.5])).length === 0);
check("null engine gives nothing", spacingNotes(null).length === 0);
const lower = { teeth: [...plain.teeth, { id: 99, bx: 20, by: 200, bw: 50, bh: 60 }] } as any;
check("a lower-row box is ignored", upperGaps(lower).length === 5);
// failure tally printed at the very end (more tests are appended below)

// M2 crowding proxy
import { crowdingNotes } from "../client/src/lib/spacingGeometry";
check("plain row gives no crowding note", crowdingNotes(plain).length === 0);
check("12% jitter gives no crowding note", crowdingNotes(noisy).length === 0);
const crowded = row([-0.2, -0.2, -0.75, -0.2, -0.2]);
const cn = crowdingNotes(crowded);
check("extra-overlapping pair fires as crowding", cn.length === 1 && cn[0].kind === "crowding" && cn[0].between[0] === 3);
check("diastema row gives no crowding note", crowdingNotes(diastema).length === 0);
check("null engine gives no crowding note", crowdingNotes(null).length === 0);


// Low-visibility ends of the row (Dec 1: label, never invent teeth)
import { lowVisibilitySides, endSides, END_REACH, endSideText } from "../client/src/lib/spacingGeometry";
check("plain row has no low-visibility side", (() => { const s = lowVisibilitySides(plain.teeth); return !s.left && !s.right; })());
const sliverRight = row([-0.2, -0.2, -0.2, -0.2, -0.2]);
sliverRight.teeth[sliverRight.teeth.length - 1].bw = 30; // 60% of the 50px median
check("a right-end sliver flags the right side", (() => { const s = lowVisibilitySides(sliverRight.teeth); return !s.left && s.right; })());
check("weak-list id flags that side", (() => { const s = lowVisibilitySides(plain.teeth, [1]); return s.left && !s.right; })());
check("fewer than 4 teeth flags nothing", (() => { const s = lowVisibilitySides(row([0.5, 0.5]).teeth); return !s.left && !s.right; })());
// end-sides without a mouth: sliver test only
const esNoMouth = endSides(sliverRight.teeth, { x0: 100 }, null);
check("no mouth: sliver still flags, reach is null", esNoMouth.right.low && esNoMouth.right.reachTeeth === null && !esNoMouth.left.low);
// end-sides with a mouth hugging the row: no reach flag
const lastEdge = Math.max(...plain.teeth.map((t: any) => t.bx + t.bw));
const esTight = endSides(plain.teeth, { x0: 100 }, [{ x: 100, y: 0 }, { x: 100 + lastEdge + 0.4 * 50, y: 0 }]);
check("mouth at the row ends: no low side", !esTight.left.low && !esTight.right.low && esTight.left.reachTeeth !== null);
// end-sides with the row stopping short of the mouth corner
const esFar = endSides(plain.teeth, { x0: 100 }, [{ x: 100, y: 0 }, { x: 100 + lastEdge + 2.0 * 50, y: 0 }]);
check(`row stopping ${">"} END_REACH (${END_REACH}) widths short flags that side`, esFar.right.low && esFar.right.reachTeeth !== null && esFar.right.reachTeeth > 1.9 && !esFar.left.low);
check("endSideText names the side", endSideText(esFar) === "not enough visible detail at this side (right side of the photo)");
check("endSideText is null when nothing is low", endSideText(endSides(plain.teeth, { x0: 100 }, [{ x: 100, y: 0 }, { x: 100 + lastEdge, y: 0 }])) === null);
// a gap touching a low end is labelled, never shown as a confident gap
const endGap = row([-0.2, -0.2, -0.2, -0.2, 0.5]);
endGap.teeth[endGap.teeth.length - 1].bw = 30;
const eg = spacingNotes(endGap);
check("gap against a low right end carries lowSide", eg.length === 1 && eg[0].lowSide === "right");
const endGapHealthy = row([-0.2, -0.2, -0.2, -0.2, 0.5]);
const egh = spacingNotes(endGapHealthy);
check("same gap with healthy ends is a real gap", egh.length === 1 && egh[0].kind === "space" && egh[0].lowSide === undefined);
const endGapLeft = row([0.5, -0.2, -0.2, -0.2, -0.2]);
endGapLeft.teeth[0].bw = 30;
check("gap against a low left end carries lowSide left", (() => { const g = spacingNotes(endGapLeft); return g.length === 1 && g[0].lowSide === "left"; })());

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log("spacing: all checks passed");
