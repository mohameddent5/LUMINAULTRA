/**
 * The per-tooth tag on a proposed design outline: it says where the geometry is ANCHORED, and nothing more.
 *
 * The defect this pins down. The tag used to read "traced" for any tooth whose detected box came within 25% of the
 * ratio width. No polygon in proposedOutline is traced from the image: every point is generated from the ratio widths,
 * rounded corners and a fitted cervical curve. So the word claimed a measurement the geometry never made, on the same
 * surface that shows the word "measured" for a number that was actually measured.
 *
 * The tag now reads "box" (the detected box's width agreed with the ratio width and was not flagged, so that box's top
 * and incisal edge set the anchors) or "ratio" (the box was missing, off-size or flagged, so the ratios stood in).
 * The last check is the property that matters: no distance between a box and the ratio width can reach the word
 * "traced", because the word is not in the vocabulary at all.
 */
import { proposeOutline, ANCHOR_SOURCES, type ProposedTooth } from "../client/src/lib/proposedOutline";
import type { Tooth } from "../client/src/lib/smileEngine";

let fails = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? " :: " + extra : ""}`); if (!ok) fails++; };

const MID = 500;
// the widths the module's own ratios give for a span of 18.5 px a side: central 8, lateral 6, canine 4.5
const WIDTHS = [8, 6, 4.5];
const tooth = (id: number, cx: number, bw: number, by = 100, bh = 60): Tooth => ({
  id, cx, cy: by + bh / 2, area: bw * bh, tilt: 0, incisalDown: true, solidity: 0.9,
  bx: cx - bw / 2, by, bw, bh, mw: Math.max(1, bw - 6),
  full: null as unknown as ImageData, own: null as unknown as ImageData,
});

/** six teeth, three a side, mirrored about MID; scale[i] widens or narrows that pair's detected box */
const frame = (scale: [number, number, number] = [1, 1, 1]): Tooth[] => {
  const up: Tooth[] = [];
  let l = MID, r = MID;
  for (let i = 0; i < 3; i++) {
    const w = WIDTHS[i] * scale[i];
    up.push(tooth(10 + i, l - w / 2, w)); // left of the midline
    up.push(tooth(20 + i, r + w / 2, w)); // right of the midline
    l -= w; r += w;
  }
  return up;
};

const tags = (teeth: ProposedTooth[]) => teeth.map((t) => `${t.label}:${t.src}`).join(" ");

// 1. the boxes agree with the ratios exactly: every tooth is anchored on its box
const agree = proposeOutline(frame(), { x0: 0, y0: 0 }, true);
check("a design is drawn for six agreeing boxes", agree.ok, agree.ok ? `${agree.teeth.length} teeth` : agree.reason);
const a = agree.ok ? agree.teeth : [];
check("every tooth whose box agrees is tagged box", a.length === 6 && a.every((t) => t.src === "box"), tags(a));

// 2. the vocabulary itself: two words, neither of them a claim of tracing
check("the tag vocabulary is box and ratio", ANCHOR_SOURCES.length === 2 && ANCHOR_SOURCES.join(",") === "box,ratio", ANCHOR_SOURCES.join(","));
check("the word traced is not in the vocabulary", !(ANCHOR_SOURCES as readonly string[]).includes("traced"), ANCHOR_SOURCES.join(","));

// 3. the property: no distance reaches "traced". Sweep one pair's box from half the ratio width to twice it, which
//    crosses the 25% tolerance in both directions, and read every tag on the way. (A uniform scale cannot cross the
//    tolerance: the ratio widths are shares of the span, so scaling every box scales the span with them.)
const seen = new Set<string>();
let swept = 0;
for (const s of [0.5, 0.7, 0.85, 0.95, 1, 1.05, 1.2, 1.24, 1.26, 1.4, 1.7, 2]) {
  const p = proposeOutline(frame([1, 1, s]), { x0: 0, y0: 0 }, true);
  if (!p.ok) continue;
  swept++;
  for (const t of p.teeth) seen.add(t.src);
}
check("a sweep of box widths from 0.5x to 2x never tags a tooth traced", swept === 12 && !seen.has("traced"), `${swept} widths, tags seen: ${[...seen].sort().join(",")}`);
check("the sweep does cross the tolerance, so both tags are reachable", seen.has("box") && seen.has("ratio"), [...seen].sort().join(","));

// 4. an off-size box falls to ratio: the canine pair is 40% wider than its ratio width
const wide = proposeOutline(frame([1, 1, 1.4]), { x0: 0, y0: 0 }, true);
const w = wide.ok ? wide.teeth : [];
check("a box 40% wider than the ratio is tagged ratio", w.filter((t) => t.label === "canine").every((t) => t.src === "ratio"), tags(w));
check("its neighbours are still tagged box", w.filter((t) => t.label === "central").every((t) => t.src === "box"), tags(w));

// 5. a flagged box falls to ratio at a distance of zero: the lateral's width is exactly the ratio width, and the
//    CHECK flag alone has to decide the tag. This is the half of the rule a distance test cannot reach.
const flagged = proposeOutline(frame(), { x0: 0, y0: 0 }, true, null, [11]);
const f = flagged.ok ? flagged.teeth : [];
check("a flagged box is tagged ratio even when its width agrees exactly", f.filter((t) => t.label === "lateral").every((t) => t.src === "ratio"), tags(f));
check("the unflagged teeth beside it are still tagged box", f.filter((t) => t.label === "central").every((t) => t.src === "box"), tags(f));

// 6. the words the dentist reads: no note may say traced, and the tag's meaning is stated
const notes = agree.ok ? agree.notes : [];
check("no note says traced", notes.every((n) => !/traced/i.test(n)), `${notes.length} notes`);
check("a note says what box and ratio mean", notes.some((n) => /"box"/.test(n) && /"ratio"/.test(n)), "");

console.log(`\noutline: ${fails} FAILED`);
if (fails) process.exit(1);
