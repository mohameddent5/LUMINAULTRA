/**
 * The evidence gaps: five ids, a sentence in both locales, and a row only where a row was actually lost.
 *
 * Item 4 of the Dec 9 build order. The two checks that matter here are the ones that were broken before: a gap that took a
 * row off the page leaves a named row behind, and a gap that costs nothing does not print anything at all. Both are tested
 * through `screen()`, so the assertion is about the page and not about a helper.
 */
import { EVIDENCE_GAPS, detectGaps, gapRows, gapText, noContactSentence, type EvidenceGapId } from "../client/src/lib/evidenceGaps";
import { screen } from "../client/src/lib/screening";

let f = 0;
const check = (n: string, ok: boolean, extra = "") => {
  if (ok) console.log(`  ok   ${n}`);
  else {
    f++;
    console.log(`  FAIL ${n}${extra ? ` -> ${extra}` : ""}`);
  }
};

const tooth = (cx: number, bottom: number, w = 40, h = 52): any => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, incisalDown: true });
const region = { x0: 0, y0: 0 };
const teeth = (n = 6) => {
  const xs = n === 6 ? [-130, -86, -43, 43, 86, 130] : [-130, -86, -43, 43, 86].slice(0, n);
  return xs.map((x) => tooth(300 + x, 200));
};
/** A face with everything the five gaps need: pupils, both lips, the landmark set. */
const face = (over: Record<string, unknown> = {}): any => ({
  irisPx: 24,
  lowerLip: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: 200 + i * 33, y: 300 + Math.sin(i) * 6 })),
  ipl: [{ x: 100, y: 100 }, { x: 500, y: 100 }],
  mid: [{ x: 300, y: 50 }, { x: 300, y: 400 }],
  com: [{ x: 200, y: 200 }, { x: 400, y: 200 }],
  marks: { glabella: { x: 300, y: 40 }, subnasale: { x: 300, y: 210 }, stomion: { x: 300, y: 240 }, menton: { x: 300, y: 330 }, upperLip: { x: 300, y: 225 } },
  ...over,
});
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

console.log("\nthe vocabulary");
const ALL: EvidenceGapId[] = ["no_pupils", "lip_not_visible", "fewer_than_six_teeth", "no_dental_contact", "no_scale"];
check("five gaps, and no sixth hiding in the type", Object.keys(EVIDENCE_GAPS).sort().join() === [...ALL].sort().join());
for (const id of ALL) {
  const g = EVIDENCE_GAPS[id];
  check(`${id}: a sentence in English`, g.text.en.trim().length > 40);
  check(`${id}: a sentence in Arabic`, /[\u0600-\u06FF]/.test(g.text.ar) && g.text.ar.trim().length > 40);
  check(`${id}: gapText returns the same sentence as the table`, gapText(id, "en") === g.text.en && gapText(id, "ar") === g.text.ar);
  check(`${id}: says what it stops, or says it stops nothing`, Array.isArray(g.stops));
  check(`${id}: a gap that costs nothing names no row`, g.stops.length > 0 || id === "no_pupils", g.stops.join());
}
check("no_pupils states in its own sentence that the iris is never used as a scale", /never turns an iris width into millimetres/.test(EVIDENCE_GAPS.no_pupils.text.en));

console.log("\ndetection, from the evidence the app already holds");
check("a full frame has no gap", detectGaps({ face: face(), teeth: teeth(), region } as any, { pxPerMm: 5 }).length === 0, detectGaps({ face: face(), teeth: teeth(), region } as any, { pxPerMm: 5 }).join());
check("no pupils is detected", detectGaps({ face: face({ irisPx: undefined }), teeth: teeth(), region } as any, { pxPerMm: 5 }).includes("no_pupils"));
check("no lower lip is detected", detectGaps({ face: face({ lowerLip: undefined }), teeth: teeth(), region } as any, { pxPerMm: 5 }).includes("lip_not_visible"));
check("no upper lip landmark is detected", detectGaps({ face: face({ marks: { glabella: { x: 0, y: 0 }, subnasale: { x: 0, y: 0 }, stomion: { x: 0, y: 0 }, menton: { x: 0, y: 0 } } }), teeth: teeth(), region } as any, { pxPerMm: 5 }).includes("lip_not_visible"));
check("five front teeth is detected as fewer than six", detectGaps({ face: face(), teeth: teeth(5), region } as any, { pxPerMm: 5 }).includes("fewer_than_six_teeth"));
check("no caliper is detected as no scale", detectGaps({ face: face(), teeth: teeth(), region } as any).includes("no_scale"));

console.log("\nthe page: a row a gap took away leaves a name behind");
{
  const rows = screen({ face: face({ lowerLip: undefined }), teeth: teeth(), region } as any);
  check("the smile-arc row really is absent", !ids(rows).includes("smile-arc"));
  const gap = rows.find((r) => r.id === "gap-lip-not-visible");
  check("a lip gap row is printed in its place", !!gap, ids(rows).join());
  // the upper-lip landmark is present here, so the gum show is still printed and the sentence may not say it was lost
  check("...it names only the row it took", !!gap && /the smile arc is not read/.test(gap.note) && !/gum show/.test(gap.note), gap?.note);
  check("...it carries the route to close it", !!gap && /Retake with the lips in frame/.test(gap.note));
  check("...and it is a note, not a fault", gap?.level === "note");
  check("...and its value is not \"n/a\", which the report hides", gap?.value === "not measured", String(gap?.value));
}
{
  // both lip landmarks gone: the sentence names both rows, because both are gone
  const noMarks = { glabella: { x: 300, y: 40 }, subnasale: { x: 300, y: 210 }, stomion: { x: 300, y: 240 }, menton: { x: 300, y: 330 } };
  const rows = screen({ face: face({ lowerLip: undefined, marks: noMarks }), teeth: teeth(), region } as any);
  const gap = rows.find((r) => r.id === "gap-lip-not-visible");
  check("no lip landmarks at all: the sentence names both rows", !!gap && /smile arc and the gum show/.test(gap.note), gap?.note);
  check("...and the gum-show row really is gone there", !ids(rows).includes("gum-show"), ids(rows).join());
}
{
  const rows = screen({ face: face(), teeth: teeth(5), region } as any);
  const gap = rows.find((r) => r.id === "gap-fewer-than-six-teeth");
  check("five teeth: the arc is not classed and the row says why", !ids(rows).includes("smile-arc") && !!gap, ids(rows).join());
}
{
  const rows = screen({ face: face(), teeth: teeth(), region } as any);
  check("a full frame gets no gap row at all", !ids(rows).some((id) => id.startsWith("gap-")), ids(rows).join());
  // The arc row can also be absent for a reason that is NOT one of the five gaps (the lip curve did not yield a class). This
  // fixture is one: nothing claims the row was lost to a gap, which is the correct behaviour for gapRows and is exactly the
  // remaining hole named in the commit: a row that vanishes for a non-gap reason still leaves no name behind.
  check("a gap row never claims a row that was lost to something else", !rows.some((r) => r.id === "gap-lip-not-visible"), ids(rows).join());
}
{
  // the gaps that cost nothing print nothing, however often they are detected
  const inp: any = { face: face({ irisPx: undefined }), teeth: teeth(), region };
  const gaps = detectGaps(inp);
  check("no pupils and no scale are both detected here", gaps.includes("no_pupils") && gaps.includes("no_scale"), gaps.join());
  const rows = gapRows(inp, new Set(["eye-line"]));
  check("...and neither prints a row, because neither took one", !rows.some((r) => r.id.includes("pupil") || r.id.includes("scale")), rows.map((r) => r.id).join());
}
{
  // the guard that makes the row honest: a gap row cannot appear beside the row it says is missing
  const inp: any = { face: face({ lowerLip: undefined }), teeth: teeth(), region };
  const rows = gapRows(inp, new Set(["eye-line", "smile-arc", "gum-show"]));
  check("no gap row when the rows it names are present", rows.length === 0, rows.map((r) => r.id).join());
}

console.log("\nthe contact gap, as the report prints it");
{
  const one = noContactSentence(1, 6), none = noContactSentence(0, 6);
  console.log(`  ${one}`);
  check("it names the count it was read from", /1 of 6 teeth had a traced outline/.test(one) && /0 of 6 teeth/.test(none));
  check("it says a contact was not read, not that none exists", /not a contact that is missing, it is a contact that was not read/.test(one));
  check("it never says a contact passed", !/no contacts|passed|normal/i.test(one.replace("a contact that passed", "")));
  // one pair IS a contact, so the "no two neighbours" sentence would be false there
  const pair = noContactSentence(4, 6, 1);
  check("one pair read: a different sentence, and it does not claim nothing was verified", /Only one neighbouring pair was read/.test(pair) && !/No two neighbouring teeth/.test(pair), pair);
  check("...and it still refuses to call it a pass", /rather than a contact that passed/.test(pair));
}

console.log(f === 0 ? "\nevidence gaps: all checks passed" : `\nevidence gaps: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);
