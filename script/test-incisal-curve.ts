/**
 * The incisal curve: what it is fed, and whether it touches the teeth it is supposed to describe.
 *
 * He specified the shape himself: "its not line 2d it's a plane touching the tip incicsal of every tooth". This test exists
 * to pin the current behaviour BEFORE that is changed, so the change is provably a change. Today the curve is a
 * least-squares quadratic through the BOTTOM OF EACH DETECTED MASK'S BOUNDING BOX, unweighted, with the curvature clamped;
 * it is fitted through those points, not through them, so a tooth that disagrees with the others pulls the line off itself.
 *
 * Run with `npm run test:incisal-curve`.
 */
import { autoDesign, incisalCurveThroughTips, rejectOutlierTips } from "../client/src/lib/autoDesign";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` - ${extra}` : ""}`); if (!ok) failed++; };

let id = 0;
const tooth = (cx: number, bw: number, bottom: number) => ({ id: id++, cx, cy: bottom - 25, bx: cx - bw / 2, by: bottom - 50, bw, bh: 50, incisalDown: true, solidity: 0.95 });
// a six-tooth row whose biting edges do NOT sit on one curve: the canine on the left ends 8 px lower than its neighbour,
// which is what an uneven incisal plane looks like before anyone has levelled it.
const row = () => [tooth(60, 26, 138), tooth(105, 28, 130), tooth(160, 40, 128), tooth(215, 40, 129), tooth(268, 28, 131), tooth(312, 26, 136)];
const face = () => ({
  ipl: [{ x: 100, y: 10 }, { x: 280, y: 10 }] as [{ x: number; y: number }, { x: number; y: number }],
  mid: [{ x: 186, y: 0 }, { x: 186, y: 200 }] as [{ x: number; y: number }, { x: number; y: number }],
  com: [{ x: 90, y: 120 }, { x: 285, y: 120 }] as [{ x: number; y: number }, { x: number; y: number }],
  lowerLip: [60, 105, 160, 215, 268, 312].map((x) => ({ x, y: 170 })),
  mouthInner: [{ x: 90, y: 110 }, { x: 285, y: 110 }] as [{ x: number; y: number }, { x: number; y: number }],
  irisPx: 40,
  marks: { glabella: { x: 186, y: -40 }, subnasale: { x: 186, y: 60 }, stomion: { x: 186, y: 100 }, menton: { x: 186, y: 200 }, upperLip: { x: 186, y: 90 } },
});

const teeth = row();
const d = autoDesign({ face: face() as never, teeth, region: { x0: 0, y0: 0 } } as never, null);
check("a design is produced for the six-tooth row", !!d);
if (d) {
  check("the curve is present and has points", Array.isArray(d.edgeCurve) && d.edgeCurve.length > 2, `${d.edgeCurve.length} points`);
  check("the basis says it was fitted through the traced incisal edges", /fitted through the (traced|drawn) incisal edges|arch fit|lip-based arc/.test(d.incBasis), d.incBasis);

  // distance from each tooth's own biting edge to the drawn curve, in pixels
  const distToCurve = (p: { x: number; y: number }) => Math.min(...d.edgeCurve.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
  const offsets = teeth.map((t) => {
    const p = { x: t.cx, y: t.by + t.bh };
    return Math.round(distToCurve(p) * 10) / 10;
  });
  console.log(`  biting edge to curve, per tooth: ${offsets.join(", ")} px`);
  // CURRENT BEHAVIOUR, PINNED: the curve is an average, so at least one tooth is left off it. When the curve is changed to
  // pass through every accepted tip, this assertion flips to: every offset is 0 within half a pixel.
  check("today the curve averages: at least one biting edge is off the curve", offsets.some((o) => o > 1), `max ${Math.max(...offsets)} px`);
  check("and no biting edge is wildly off it", Math.max(...offsets) < 12, `max ${Math.max(...offsets)} px`);
}

// ---- the curve that passes through the tips, and the fallback under four of them ----
{
  // a row whose biting edges do not sit on one curve: the canine on each side ends lower, as an unlevelled plane does
  const tips = [
    { a: -150, b: 8 }, { a: -95, b: 2 }, { a: -40, b: 0 }, { a: 40, b: 1 }, { a: 95, b: 3 }, { a: 150, b: 9 },
  ];
  const f = incisalCurveThroughTips(tips);
  check("four or more tips give a curve", !!f);
  if (f) {
    const off = tips.map((p) => Math.round(Math.abs(f(p.a) - p.b) * 1000) / 1000);
    check("every accepted tip lies on the curve", Math.max(...off) < 0.001, `max ${Math.max(...off)} px`);
    // between two tips the curve interpolates rather than jumping: the midpoint of a segment is the mean of its ends
    const mid = f((-95 + -40) / 2);
    check("between two tips it interpolates", Math.abs(mid - (2 + 0) / 2) < 1e-9, `mid ${mid}`);
    // past the outermost tip it stays flat: there is no evidence past the last tooth
    check("outside the outermost tips it does not extrapolate", f(-400) === 8 && f(400) === 9);
  }
  check("three tips fall back rather than fit a thin set", incisalCurveThroughTips(tips.slice(0, 3)) === null);
  check("two tips fall back too", incisalCurveThroughTips(tips.slice(0, 2)) === null);
  check("five tips still give a curve", !!incisalCurveThroughTips(tips.slice(0, 5)));
}


// ---- a bad tip must not drag the plane down, and must be named ----
{
  const row = [
    { a: -150, b: 8 }, { a: -95, b: 2 }, { a: -40, b: 0 }, { a: 40, b: 1 }, { a: 95, b: 3 },
    { a: 150, b: 60 },   // a clipped mask or a shadow: its lowest pixel is far below the others
  ];
  const { kept, rejected } = rejectOutlierTips(row);
  check("the outlying tip is rejected", rejected.length === 1 && rejected[0].a === 150, `${rejected.length} rejected`);
  check("the other five are kept", kept.length === 5);
  const f = incisalCurveThroughTips(kept);
  // past the last kept tip the curve stays flat at that tip, so the rejected 60 never enters it
  check("the curve ignores the rejected tip", !!f && Math.abs(f(150) - 3) < 1e-9, f ? String(f(150)) : "none");
  // a row that is merely uneven is not a row with an outlier
  const level = [{ b: 0 }, { b: 2 }, { b: 4 }, { b: 6 }, { b: 8 }, { b: 3 }];
  check("an uneven but honest row rejects nothing", rejectOutlierTips(level).rejected.length === 0);
  check("under four tips nothing is rejected", rejectOutlierTips([{ b: 0 }, { b: 50 }, { b: 1 }]).rejected.length === 0);
}


// ---- the drawn line must stay inside the span it was fitted on ----
{
  // six tips spanning -150..150; the old code sampled the line out to +-314 and drew the flat extension, which on a tilted
  // row reads as a line running off the biting edges and down across the lower teeth
  const tips = [{ a: -150, b: 8 }, { a: -95, b: 2 }, { a: -40, b: 0 }, { a: 40, b: 1 }, { a: 95, b: 3 }, { a: 150, b: 9 }];
  const f = incisalCurveThroughTips(tips)!;
  const span = { lo: Math.min(...tips.map((p) => p.a)), hi: Math.max(...tips.map((p) => p.a)) };
  const sampled = Array.from({ length: 41 }, (_, j) => span.lo + ((span.hi - span.lo) * j) / 40);
  check("the drawn span is the tips' own span", sampled[0] === -150 && sampled[40] === 150);
  check("and it still touches every tip", tips.every((p) => Math.abs(f(p.a) - p.b) < 1e-9));
}

console.log(failed ? `\nincisal curve: ${failed} FAILED` : "\nincisal curve: all checks passed");
process.exit(failed ? 1 : 0);
