/**
 * NO STRING THAT NAMES A UNIT MAY BE A CONSTANT.
 *
 * The absence sentence shipped wrong twice: it described the frame's anchor while the file it sat in printed millimetres, and it
 * sat three bullets above a line saying size labels are pixels. Each time the number was right and the sentence was about a
 * different object. This gate walks the surfaces that print a unit - the card band, the exported SVG, the report's column note,
 * the report's share cell, the footer - in both states, collects every unit token in each, and fails if any of them disagrees
 * with the state the surface was rendered in.
 *
 * The rule the check enforces, in the words of the finding it prints:
 *   calibrated    a size is in millimetres: no pixel figure, and never "millimetres are absent".
 *   uncalibrated  no millimetre figure at all, and the sentence says what the file holds instead of calling millimetres absent.
 *   both          no document carries two units.
 *
 * Run with: npm run test:units
 */
import assert from "node:assert/strict";
import { crownOf, canvasSentence } from "../client/src/lib/panelRender";
import { designSvg } from "../client/src/lib/designExport";
import { resolveFromDesign } from "../client/src/lib/resolvedValues";
import { footerSizeClause, widthCell, widthNote, widthTitle } from "../client/src/lib/dentistReport";

let failures = 0;
const fail = (m: string) => {
  console.log(`  FAIL ${m}`);
  failures++;
};

const box = (x: number, y: number, w = 60, h = 80) => {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    out.push({ x: x + w / 2 + (w / 2) * Math.cos(a), y: y + h / 2 + (h / 2) * Math.sin(a) });
  }
  return out;
};
const design = () => ({
  teeth: [11, 12, 13, 21, 22, 23].map((fdi, i) => ({ fdi, real: box(i * 70, 100), poly: box(i * 70, 100), widthRel: 1, wh: 0.85, boxed: true })),
  traced: [11, 12, 13, 21, 22, 23].map((fdi) => ({ fdi, wMm: 8.5, wh: 0.85, axisDeg: 0 })),
  mmPerPx: 0.05,
  scaleTag: "assumed",
});
const d = design();
const r = resolveFromDesign({ design: d as never });
const crowns = d.teeth.map((t) => crownOf(t.fdi, t.real, 6, false, false, 0, null, false, 0, "verified")).filter((c): c is NonNullable<typeof c> => !!c);
const band = { width: 720, rows: [] as string[], size: 12, lineHeight: 16, pad: 10, tag: "provisional", tagSize: 12, fill: "#ffffff", ink: "#1f2937", tagFill: "#b45309", height: 60, wrap: (t: string) => [t] };

const MM_FIGURE = /\d+(?:\.\d+)?\s?mm\b/;
const PX_FIGURE = /\d+(?:\.\d+)?\s?px\b/;
const ABSENCE = /millimetres are absent/i;

/** null when the surface agrees with the state it was rendered in, otherwise the finding, in one sentence. */
function verdict(name: string, text: string, calibrated: boolean): string | null {
  const mm = MM_FIGURE.test(text);
  const px = PX_FIGURE.test(text);
  const absence = ABSENCE.test(text);
  if (mm && px) return `${name}: two units in one document`;
  if (calibrated) {
    if (px) return `${name}: rendered calibrated, yet it prints a pixel size`;
    if (absence) return `${name}: rendered calibrated, yet it says millimetres are absent`;
  } else {
    if (mm) return `${name}: rendered uncalibrated, yet it prints a millimetre figure`;
    if (absence) return `${name}: it says millimetres are absent instead of saying what the file holds`;
  }
  return null;
}

for (const calibrated of [true, false]) {
  const state = calibrated ? "calibrated" : "uncalibrated";
  console.log(`\n${state.toUpperCase()}`);
  const sentence = canvasSentence(crowns, calibrated);
  const svg = designSvg(crowns, d.mmPerPx, calibrated ? "calibrated" : d.scaleTag, { ...band, rows: [sentence] } as never);
  const tooth = { fdi: 11, wMm: 8.5, wh: 0.85, axisDeg: 0 };
  const surfaces: [string, string][] = [
    ["card band", sentence],
    ["exported svg", svg],
    ["report column note", widthNote(r, calibrated)],
    ["report footer", footerSizeClause(r, calibrated)],
    ["report share cell", widthCell(r, tooth)],
    ["report column heading", widthTitle(r)],
  ];
  for (const [name, text] of surfaces) {
    const tokens = [...(text.match(new RegExp(`${MM_FIGURE.source}|${PX_FIGURE.source}`, "g")) ?? [])];
    const v = verdict(name, text, calibrated);
    console.log(`  ${v ? "FAIL" : "ok  "} ${name}: ${tokens.length ? tokens.join(", ") : "no unit figure"}`);
    if (v) fail(v);
  }
}

// THE CHECK ITSELF MUST BE ABLE TO FAIL. The sentence that shipped twice, beside a millimetre title, is the document this forbids.
{
  const shipped = "#11: 9.5 x 12.0 mm (caliper calibrated) Millimetres are absent because the frame has none.";
  assert.ok(verdict("injected", shipped, true), "the check does not see the sentence that shipped twice");
  assert.equal(verdict("injected both", "#11: 9.5 mm and 190 px in one line", true), "injected both: two units in one document", "the check does not see two units in one document");
  assert.ok(verdict("injected px", "#11: 189 x 237 px (no millimetre scale) Bar: 10 mm", false), "the check does not see a millimetre figure on the uncalibrated path");
  console.log("\n  ok   the check bites on the sentence that shipped twice, and on a stray millimetre on the uncalibrated path");
}

console.log(failures ? `\n${failures} FAILURE(S)` : "\nunit strings: every surface agrees with the state it was rendered in");
process.exit(failures ? 1 : 0);
