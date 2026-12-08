/**
 * The gum margin port's gate: the app's own module against the numbers the validated rule produces.
 *
 * TWO GATES, both hard. The port exits non-zero if either fails, because a port that is close but not equal
 * is a different rule wearing the same name.
 *
 *   A  every traced column of every tooth: every column the rule ACCEPTS must equal the trace exactly, and the
 *      per-tooth refusal counts must equal the Python's, by tooth. The Python's numbers were produced by
 *      script/gum-margin-rule.py on the same frame and are hardcoded here as the expected values.
 *   B  the 21 published points at 20, 50 and 80 per cent of each tooth: 12 exact of the 15 it scores, 6
 *      refused, with the same reasons.
 *
 * Frame data comes as a raw RGBA dump beside a small json, the convention the repo already uses for frames:
 *   /tmp/frames/clinical-sample.json  {w,h}
 *   /tmp/frames/clinical-sample.rgba  RGBA bytes
 * Make them with PIL from client/public/samples/clinical-sample.png, which is in the repo.
 */
import { readFileSync } from "node:fs";
import { gumMargin, frameColourCheck } from "../client/src/lib/gumMargin";

const dir = process.argv[2] ?? "/tmp/frames";
const meta = JSON.parse(readFileSync(`${dir}/clinical-sample.json`, "utf8")) as { w: number; h: number };
const px = new Uint8ClampedArray(readFileSync(`${dir}/clinical-sample.rgba`));
const trace = JSON.parse(readFileSync("script/data/gum-margin-trace.json", "utf8")) as Record<
  string,
  { X0: number; X1: number; top: number; bot: number; curve: Record<string, number> }
>;

// the Python's output on this frame, by tooth: traced columns, accepted, refused-undetermined, refused-saturated
const EXPECT: Record<string, { cols: number; scored: number; undetermined: number; saturated: number }> = {
  "23": { cols: 145, scored: 101, undetermined: 44, saturated: 0 },
  "22": { cols: 97, scored: 7, undetermined: 1, saturated: 89 },
  "21": { cols: 219, scored: 214, undetermined: 5, saturated: 0 },
  "14": { cols: 68, scored: 47, undetermined: 21, saturated: 0 },
  "13": { cols: 126, scored: 119, undetermined: 4, saturated: 3 },
  "12": { cols: 125, scored: 64, undetermined: 8, saturated: 53 },
  "11": { cols: 211, scored: 168, undetermined: 11, saturated: 32 },
};
/** Python's round() is half-to-even; Math.round is half-up. The published points were chosen with the
 *  former, so the port uses the same one or it scores a column the Python never looked at. */
const pyRound = (v: number) => {
  const f = Math.floor(v);
  const d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
};
const PUB: Record<string, [number, number, number]> = {
  "13": [237, 237, 256], "12": [238, 236, 257], "11": [247, 256, 259], "21": [255, 250, 243],
  "22": [339, 315, 329], "23": [240, 224, 223], "14": [248, 250, 261],
};

let failures = 0;
const fail = (msg: string) => { failures++; console.log(`  FAIL ${msg}`); };

console.log(`GATE A  every traced column, ${dir}/clinical-sample.rgba ${meta.w}x${meta.h}`);
console.log("fdi  cols  scored  exact  undetermined  saturated  short/no-crossing   expected");
let totCols = 0, totScored = 0, totExact = 0;
for (const fdi of Object.keys(trace).sort((a, b) => Number(b) - Number(a))) {
  const t = trace[fdi];
  const curve = t.curve;
  let scored = 0, exact = 0, undet = 0, sat = 0, other = 0;
  for (const [xs, row] of Object.entries(curve)) {
    const x = Number(xs);
    const r = gumMargin(px, meta.w, meta.h, x, t.top, t.bot);
    if (r.ok) { scored++; if (r.row === row) exact++; }
    else if (r.reason === "colour test does not determine the row") undet++;
    else if (r.reason === "colour test saturated" || r.reason === "floor test saturated") sat++;
    else other++;
  }
  const e = EXPECT[fdi];
  totCols += Object.keys(curve).length; totScored += scored; totExact += exact;
  const pad = (v: number | string, n: number) => String(v).padStart(n);
  console.log(`${pad(fdi, 3)} ${pad(Object.keys(curve).length, 5)} ${pad(scored, 7)} ${pad(exact, 6)} ${pad(undet, 13)} ${pad(sat, 10)} ${pad(other, 18)}   ${e.scored}/${e.cols}/${e.undetermined}/${e.saturated}`);
  if (scored !== e.scored) fail(`${fdi}: scored ${scored}, expected ${e.scored}`);
  if (exact !== scored) fail(`${fdi}: ${scored - exact} accepted columns do not match the trace`);
  if (undet !== e.undetermined) fail(`${fdi}: undetermined ${undet}, expected ${e.undetermined}`);
  if (sat !== e.saturated) fail(`${fdi}: saturated ${sat}, expected ${e.saturated}`);
}
console.log(`  totals: ${totCols} traced columns, ${totScored} scored, ${totExact} exact (${((100 * totExact) / Math.max(1, totScored)).toFixed(1)} per cent of scored)`);

console.log("\nGATE B  the 21 published points at 20, 50 and 80 per cent of each tooth");
let pScored = 0, pExact = 0;
const pRefused: string[] = [];
for (const fdi of Object.keys(PUB).sort((a, b) => Number(b) - Number(a))) {
  const t = trace[fdi];
  [0.2, 0.5, 0.8].forEach((frac, i) => {
    const x = pyRound(t.X0 + frac * (t.X1 - t.X0));
    const want = PUB[fdi][i];
    const r = gumMargin(px, meta.w, meta.h, x, t.top, t.bot);
    if (!r.ok) { pRefused.push(`${fdi}@${Math.round(frac * 100)}% (${r.reason})`); return; }
    pScored++; if (r.row === want) pExact++;
  });
}
console.log(`  exact ${pExact}/${pScored} scored, refused ${pRefused.length}`);
if (pRefused.length) console.log(`  refused at the gate: ${pRefused.join(", ")}`);
if (pExact !== 12 || pScored !== 15) fail(`published points: expected 12/15 exact with 6 refused, got ${pExact}/${pScored} with ${pRefused.length} refused`);

console.log("\nDENOMINATOR ROWS, per tooth, so every share and every height can be recomputed from the rows");
console.log("margin is the port's median row over the columns it accepts. trace median is the median over every");
console.log("traced column, printed beside it so a coverage-biased subset is visible instead of implied.");
console.log("height is mask bottom minus the port's margin: it is the SHARE-OF-MASK denominator and NOT a crown");
console.log("height, because its bottom end is still the mask, which is wrong on every tooth on this frame.");
console.log("fdi  traced  accepted  trace median  port median   d  mask top  mask bot  height  note");
for (const fdi of Object.keys(trace).sort((a, b) => Number(b) - Number(a))) {
  const t = trace[fdi];
  const all = Object.values(t.curve).sort((a, b) => a - b);
  const traceMed = all.length ? all[Math.floor(all.length / 2)] : NaN;
  const accepted: number[] = [];
  for (const xs of Object.keys(t.curve)) {
    const r = gumMargin(px, meta.w, meta.h, Number(xs), t.top, t.bot);
    if (r.ok) accepted.push(r.row);
  }
  const acc = accepted.sort((a, b) => a - b);
  const portMed = acc.length ? acc[Math.floor(acc.length / 2)] : NaN;
  const d = Number.isNaN(portMed) || Number.isNaN(traceMed) ? null : portMed - traceMed;
  const height = Number.isNaN(portMed) ? null : t.bot - portMed;
  const note =
    d === null ? "margin refused" : Math.abs(d) > 4 ? `accepted subset is biased: ${accepted.length} of ${all.length} columns` : "";
  const pad = (v: string | number, n: number) => String(v).padStart(n);
  console.log(
    `${pad(fdi, 3)} ${pad(all.length, 7)} ${pad(`${accepted.length}/${all.length}`, 9)} ${pad(traceMed, 13)} ${pad(Number.isNaN(portMed) ? "-" : portMed, 12)} ${pad(d ?? "-", 3)} ${pad(t.top, 9)} ${pad(t.bot, 9)} ${pad(height ?? "-", 7)}  ${note}`
  );
}

const fc = frameColourCheck(px, meta.w, meta.h, Object.values(trace));
console.log(`\nFRAME CHECK  R-G median ${fc?.median} 5th ${fc?.lo} 95th ${fc?.hi} threshold 72 -> ${fc?.inside ? "INSIDE, frame accepted" : "OUTSIDE, frame REFUSED"}`);

console.log(failures ? `\n${failures} FAILURE(S)` : "\nboth gates pass");
process.exit(failures ? 1 : 0);
