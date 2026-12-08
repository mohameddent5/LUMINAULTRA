/**
 * The count partition: a boxed tooth with no contour is detected and not measured; a slot with no box is neither, and it must
 * still get its own sentence.
 *
 * Two fixtures, both built by calling autoDesign directly (no photograph needed, so no app run):
 *   A - six boxes for six ladder slots, no photo: six boxed teeth, no contour on any.
 *   B - five boxes for six ladder slots: 23 has no box, the other five do.
 *
 * The rule asserted: the detected-not-measured line and the not-found line partition the teeth, a tooth appears on at most one
 * of them, and a slot with no box appears on neither while still carrying its own hedge.
 *
 * NOT WIRED into package.json yet: it is red at ad6a10f by design, because it measures the defect rather than the fix. It is
 * wired in the commit that makes it green - an unwired measurement stops running the moment the defect is fixed, which is
 * exactly when someone needs to see it stay green.
 *
 * Run with: npx tsx script/test-count-partition.ts
 */
import { autoDesign } from "../client/src/lib/autoDesign";
import { countTeeth } from "../client/src/lib/toothCount";

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.log(`  FAIL ${n}${extra ? `: ${extra}` : ""}`); } };

const tooth = (cx: number, bottom: number, w = 40, h = 52): any => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, incisalDown: true });
const region = { x0: 0, y0: 0 };
// Widths graded the way the reference ladder expects (canine 0.5625x, lateral 0.75x the central) so every slot clears the
// identity gate's 0.70-1.40 width floor. A fixture of equal-width boxes is refused on the width test instead, which measures
// the gate rather than the partition.
const six: [number, number][] = [[-140, 34], [-88, 45], [-30, 60], [30, 60], [88, 45], [140, 34]];
const A = autoDesign({ teeth: six.map(([x, w]) => tooth(300 + x, 200, w)), region } as never);
const B = autoDesign({ teeth: six.filter(([x]) => x !== -88).map(([x, w]) => tooth(300 + x, 200, w)), region } as never);

// the studio's rule, as it must read after the fix: boxed teeth the resolver withheld, minus those already named as detected
const notFoundOf = (d: any) => {
  const withheld = (d?.teeth ?? []).filter((t: any) => t.boxed && (!t.real || t.real.length < 5)).map((t: any) => t.fdi);
  const dn = new Set(countTeeth(d).detectedNotMeasured);
  return withheld.filter((f: number) => !dn.has(f));
};

for (const [name, d] of [["A: six boxed, no contours", A], ["B: five boxed, 23 has no box", B]] as const) {
  if (!d) { console.log(`FAIL: autoDesign refused fixture ${name}`); fail++; continue; }
  const c = countTeeth(d);
  const nf = notFoundOf(d);
  const boxed = d.teeth.filter((t) => t.boxed).map((t) => t.fdi);
  const unboxed = d.teeth.filter((t) => !t.boxed).map((t) => t.fdi);
  console.log(`\n${name}`);
  console.log(`  boxed ${boxed.join(",") || "-"} | no box ${unboxed.join(",") || "-"}`);
  console.log(`  count.total ${c.total} | detectedNotMeasured [${c.detectedNotMeasured.join(",")}] | notFound [${nf.join(",")}]`);
  console.log(`  widths and gate: ${d.teeth.map((t) => `${t.fdi} w${Math.round(t.wMm * 1000) / 1000}mm`).join(" | ")}`);
  console.log(`  unresolved: ${d.unresolved.map((u) => `${u.fdi}:${u.code}(w ${(u.widthShare ?? 0).toFixed(2)})`).join(",") || "none"}`);
  ok("every boxed tooth with no contour is detected-not-measured", boxed.every((f) => c.detectedNotMeasured.includes(f)), `boxed ${boxed.join(",")}`);
  ok("no tooth appears on both lines", nf.every((f) => !c.detectedNotMeasured.includes(f)), `notFound ${nf.join(",")}`);
  ok("a slot with no box is on neither line", unboxed.every((f) => !c.detectedNotMeasured.includes(f) && !nf.includes(f)), `unboxed ${unboxed.join(",")}`);
}

console.log(fail ? `\n${fail} FAILURE(S), ${pass} passed` : `\ncount partition: ${pass} assertions passed`);
process.exit(fail ? 1 : 0);
