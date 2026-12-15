/**
 * Regression: the drawn crown's cervical edge must sit on the gum margin, not on the SAM mask top, and the app must say which
 * source it used.
 *
 * Measured on image-6a3328bb (live, production 89a9297): all six drawn crowns started 16 to 37 px above the first
 * gum-to-tooth step in the same column, 9 to 20% of crown height. Measured on image-3ec59bb9: the mask top was already the
 * margin (1 px), so applying the per-position bias there shortened three crowns into the tooth by 13 px.
 *
 * The rule that came out of those two photos: a margin measured on the photo is used; the bias applies only where the row has a
 * margin but this tooth's columns disagreed; with no margin anywhere, nothing moves and the sentence says so.
 *
 * Run with `npm run test:design-margin`.
 */
import { placeCervicalEdge, outlineSentence } from "../client/src/lib/autoDesign";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };

// a realistic crown: 156 wide, 200 tall (width/height 0.78), top at y=0, incisal edge at y=200
const crown = (w = 156): { x: number; y: number }[] => {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= 10; i++) pts.push({ x: (i * w) / 10, y: 0 });
  for (let i = 1; i <= 10; i++) pts.push({ x: w, y: i * 20 });
  for (let i = 9; i >= 0; i--) pts.push({ x: (i * w) / 10, y: 200 });
  for (let i = 9; i >= 1; i--) pts.push({ x: 0, y: i * 20 });
  return pts;
};
const top = (p: { x: number; y: number }[]) => Math.min(...p.map((q) => q.y));
const bottom = (p: { x: number; y: number }[]) => Math.max(...p.map((q) => q.y));
const gumAt = (y: number) => [{ x: 20, y: y - 1 }, { x: 50, y }, { x: 80, y: y + 1 }];

// 1. a margin measured on the photo, and the trace agrees: use it, keep the incisal edge
{
  const r = placeCervicalEdge(crown(), gumAt(24), 2, 24, 40, 156);
  check("measured margin is used", r.from === "measured");
  check("top lands on the margin", Math.abs(top(r.draw) - 24) < 2.5, `top ${top(r.draw).toFixed(1)}`);
  check("incisal edge does not move", Math.abs(bottom(r.draw) - 200) < 0.01);
  check("shift is reported", Math.abs(r.shiftPx - 24) < 2.5, `${r.shiftPx} px`);
}

// 2. no margin anywhere on the row: nothing moves, and the sentence says so
{
  const central = placeCervicalEdge(crown(), null, 2, null, null, 156);
  check("no row margin leaves the outline alone", central.from === "unmeasured" && central.shiftPx === 0 && top(central.draw) === 0);
  const sentence = outlineSentence({ draw: [{ x: 0, y: 0 }], marginFrom: central.from });
  // The sentence used to end "outline left as traced". Since the crown top became a measured fact, the same place in the
  // sentence carries where the height came from, so what is asserted here is that the margin is called not measurable and
  // the outline is still the traced one, in the app's own words.
  check("the sentence says the margin is not measurable and the outline is the traced one", /outline from this tooth in the photo/.test(sentence) && /gum margin not measurable on this photo/.test(sentence), sentence);
}

// 3. the row has a margin but this tooth's columns did not agree: the bias applies and is reported
{
  const central = placeCervicalEdge(crown(), null, 2, null, 40, 156);
  check("central bias is 5% of the crown", central.from === "estimated" && Math.abs(top(central.draw) - 10) < 1, `top ${top(central.draw).toFixed(1)}`);
  const canine = placeCervicalEdge(crown(), null, 0, null, 40, 156);
  check("canine bias is 14% of the crown", Math.abs(top(canine.draw) - 28) < 1, `top ${top(canine.draw).toFixed(1)}`);
  check("canine bias is deeper than central", top(canine.draw) > top(central.draw));
}

// 4. a "margin" at the mask top is not a margin: with no row margin it moves nothing, with one it falls back to the bias
{
  const none = placeCervicalEdge(crown(), gumAt(1), 2, 1, null, 156);
  check("a margin at the mask top moves nothing", none.from === "unmeasured" && none.shiftPx === 0);
  const bias = placeCervicalEdge(crown(), gumAt(1), 2, 1, 40, 156);
  check("with a row margin it falls back to the bias", bias.from === "estimated" && top(bias.draw) > 5);
}

// 5. a "margin" deeper than 45% of the crown is a line through the crown, not a margin
{
  const r = placeCervicalEdge(crown(), gumAt(120), 2, 120, 40, 156);
  check("a line through the crown is refused", r.from === "estimated", `from ${r.from}`);
}

// 6. a measurement the traced points contradict is not trusted, and the bias takes over
{
  const r = placeCervicalEdge(crown(), gumAt(30), 2, 70, 40, 156);
  check("a contradicted measurement falls to the traced points, not the detector", r.from === "measured" && Math.abs(top(r.draw) - 30) < 2, `top ${top(r.draw).toFixed(1)}`);
}

// 7. the correction may not take the crown out of the width/height range the arch fit trusts
{
  // a crown already near the top of the range: shortening it by the bias would take it past the ceiling
  const wide = crown(210);
  const ratio = (d: { x: number; y: number }[]) => 210 / (Math.max(...d.map((q) => q.y)) - Math.min(...d.map((q) => q.y)));
  const r = placeCervicalEdge(wide, null, 2, null, 40, 210);
  check("a correction that leaves the physiological range is refused", r.shiftPx === 0 && ratio(r.draw) <= 1.10, `ratio ${ratio(r.draw).toFixed(3)}`);
  // and a crown comfortably inside the range is still corrected
  const ok = placeCervicalEdge(crown(156), null, 2, null, 40, 156);
  check("a crown inside the range is still corrected", ok.shiftPx > 5);
}

// 8. a tiny crown is left alone rather than divided by a height it does not have
{
  const tiny = crown().map((p) => ({ x: p.x * 0.05, y: p.y * 0.02 }));
  check("tiny crown is left alone", placeCervicalEdge(tiny, null, 2, null, 40, 8).shiftPx === 0);
}

// 9. the sentence always names the source it was given
{
  const rows = [
    { marginFrom: "measured" as const, draw: [{ x: 0, y: 0 }] },
    { marginFrom: "estimated" as const, draw: [{ x: 0, y: 0 }], marginShiftPx: 12 },
    { marginFrom: "unmeasured" as const },
  ];
  const bad = rows.filter((r) => {
    const s = outlineSentence(r);
    return r.marginFrom === "measured" ? !/measured on the photo/.test(s)
      : r.marginFrom === "estimated" ? !/estimated/.test(s)
      : !/not measurable/.test(s);
  });
  check("every sentence names the source it actually used", bad.length === 0, `${bad.length} mismatched`);
}

// 10. the bias does not fire when this mask is already at the row's margin line (the image-3ec59bb9 failure)
{
  const atLine = placeCervicalEdge(crown(), null, 2, null, 4, 156); // row margin only 4 px below this crown's top
  check("no bias where the mask is already at the row margin", atLine.from === "unmeasured" && atLine.shiftPx === 0);
  const high = placeCervicalEdge(crown(), null, 2, null, 60, 156);
  check("bias where the mask runs well above the row margin", high.from === "estimated" && high.shiftPx > 5);
}

console.log(failed === 0 ? "\ndesign margin: all checks passed" : `\ndesign margin: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
