/**
 * One colour, one meaning, per tab.
 *
 * The Design tab uses orange for "this outline is approximated, not measured" - a confidence signal. The Tracing
 * tab used the same orange for "this outline overlaps its neighbour" - a defect. A dentist who learned the meaning
 * on one tab read the other tab wrong, which is why the overlap signal moved to red.
 *
 * This test reads the two drawing modules and holds the separation: the overlap stroke is not the approximate
 * colour, it is not green, and it is not the white used for a traced outline. It also fails if the Tracing tab's
 * legend stops naming the colour and saying what to do about it.
 *
 * Run with `npm run test-outline-colours`.
 */
import { readFileSync } from "node:fs";

let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };

const contour = readFileSync(new URL("../client/src/components/ContourEditor.tsx", import.meta.url), "utf8");
const design = readFileSync(new URL("../client/src/lib/designDraw.ts", import.meta.url), "utf8");

/** the colour the Design tab strokes an approximated outline with */
// the Design view now draws the proposed crown (t.poly) on every tooth, including one whose trace was refused; the
// colour is what this test is about, so the polygon in the pattern follows the drawing code
const APPROX = /if \(t\.approximate\) \{\s*halo\(toothPath\(t\.(?:poly|approximate\.outline)\), "(rgba?\([^)]+\))"/.exec(design)?.[1] ?? "";
const overlapMatch = /OVERLAP_RED\s*=\s*"(#[0-9a-fA-F]{6})"/.exec(contour)?.[1] ?? "";
const strokeLine = /g\.strokeStyle = hot \? ([A-Za-z_]+|"#[0-9a-fA-F]{6}") : "#ffffff"/.exec(contour);

console.log("The Design tab's approximate colour");
check("is declared", /^rgba?\(/.test(APPROX));
check("is orange", /rgba?\(251,\s*146,\s*60/.test(APPROX));

console.log("The Tracing tab's overlap colour");
check("is declared as OVERLAP_RED", /^#[0-9a-fA-F]{6}$/.test(overlapMatch));
check("is red", /^#(dc2626|ef4444|b91c1c|e11d48)$/i.test(overlapMatch));
check("is not the approximate colour", overlapMatch.toLowerCase() !== APPROX.toLowerCase());
check("is not green", !/^#(0|1|2|3|4|5|6)[0-9a-fA-F]/i.test(overlapMatch.slice(1)) || /^#(dc2626|ef4444|b91c1c)$/i.test(overlapMatch));
check("is not white, so it cannot be confused with a traced outline", overlapMatch.toLowerCase() !== "#ffffff");
check("the stroke actually uses it", !!strokeLine && strokeLine[1] === "OVERLAP_RED");

console.log("The Tracing tab says what the colour means and what to do");
const legend = /Red: ([^<]+)</.exec(contour)?.[1] ?? "";
check("names the colour red", legend.length > 0);
check("says the outline crosses its neighbour", /crosses its neighbour|overlaps its neighbour/i.test(legend));
check("says the overlap is reported, not removed", /reported, not removed/i.test(legend));
check("says what the dentist should do", /drag the blue points/i.test(legend));
check("does not still describe the outline as orange", !/orange outline/i.test(contour));

console.log(failed ? `outline-colours: ${failed} FAILED` : "outline-colours: all checks passed");
process.exit(failed ? 1 : 0);
