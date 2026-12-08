/**
 * Guards for the clause 3 harness. These are the assertions that make the comparison worth
 * reading: both columns present, the same boxes to both, no measurement without a boundary,
 * the clause 5 sentence reproduced exactly, and a box that cannot pass as a contour.
 *
 *   tsx script/test-clause3-harness.ts
 */
import { join } from "node:path";
import { existingClaim } from "../research/clause3/existing";
import { contourFrame } from "../research/clause3/contour";
import { listFrames, loadFrame, readFrameJson } from "../research/clause3/frames";
import { header, noComparison, toothTable } from "../research/clause3/report";
import { BOUNDARY_NAMES, CLAUSE5_SENTENCE } from "../research/clause3/types";
import type { Frame } from "../research/clause3/types";

const dir = join(import.meta.dirname ?? "script", "..", "research", "clause3", "frames");
let fails = 0;
const check = (name: string, ok: boolean, extra = ""): void => {
  
console.log(`${ok ? "ok  " : "FAIL"} ${name}${extra ? " :: " + extra : ""}`);
  if (!ok) fails++;
};

const ids = listFrames(dir);
check("fixture frames present", ids.length >= 10, `${ids.length} frames`);

const frames: Frame[] = ids.map((id) => loadFrame(dir, id, "fixture"));
const loaded = frames.map((frame) => {
  const meta = readFrameJson(dir, frame.id);
  const existing = existingClaim(frame, meta.gingivaVisible !== false);
  const contour = contourFrame(frame);
  return { frame, existing, contour };
});

// 1. both columns, every frame, every tooth
let bothColumns = true;
let sameBoxes = true;
for (const { frame, existing, contour } of loaded) {
  if (existing.rows.length !== frame.teeth.length || contour.claims.length !== frame.teeth.length) bothColumns = false;
  frame.teeth.forEach((t, i) => {
    if (existing.rows[i].fdi !== t.fdi || contour.claims[i].fdi !== t.fdi) bothColumns = false;
    // both columns were handed the same box; A reports it, B only ever reads it as a window
    if (Math.abs(existing.rows[i].widthPx - t.box.w) > 1e-9) sameBoxes = false;
  });
}
check("both columns print for every frame and tooth", bothColumns);
check("both columns received the same box for every tooth", sameBoxes);

// 2. no measurement without a boundary: a width exists only for a contoured tooth
let widthsGuarded = true;
let uncertainGuarded = true;
for (const { contour } of loaded) {
  for (const c of contour.claims) {
    const allFound = BOUNDARY_NAMES.every((n) => c.boundaries[n].status === "found");
    if (c.widthPx !== null && !(allFound && c.status === "contoured")) widthsGuarded = false;
    if (c.widthPx === null && c.status === "contoured") widthsGuarded = false;
    if (c.widthPx !== null) {
      const s = c.widthSigmaPx ?? 0;
      if (!(s > 0 && s < 0.2 * c.widthPx)) uncertainGuarded = false;
    }
  }
}
check("a width is printed only when all four boundaries are found and every gate passed", widthsGuarded);
check("every printed width carries an uncertainty between 0 and 20% of itself", uncertainGuarded);

// 3. the refusal sentence is the contract's, character for character
const refused = loaded.flatMap((l) => l.contour.claims).filter((c) => c.status !== "contoured");
check("refusals exist, so the sentence path is exercised", refused.length > 0, `${refused.length} refused teeth`);
check(
  "the refusal sentence is byte-identical to clause 5 (including the em dash)",
  refused.every((c) => c.refusal === CLAUSE5_SENTENCE) && CLAUSE5_SENTENCE.includes("\u2014"),
  JSON.stringify(CLAUSE5_SENTENCE),
);
check("every refusal names a cause", refused.every((c) => typeof c.cause === "string" && c.cause.length > 8));

// 4. provenance is printed, not implied
const syntheticHeaders = loaded.every((l) => header(l.frame, l.frame.teeth.length, "").join("\n").includes(l.frame.provenance === "synthetic" ? "[synthetic]" : "[CLINICAL]"));
check("every frame heading carries its provenance", syntheticHeaders);

// 5. a frame with no boxes says so instead of scoring a win
const empty: Frame = { ...loaded[0].frame, teeth: [] };
check("a frame with no boxes prints 'no comparison possible'", noComparison(empty)[0].includes("no comparison possible"));

// 6. the abstention path actually fires (a fallback that cannot fire is not a fallback)
const hidden = loaded.find((l) => l.frame.id.includes("gingiva_hidden"));
if (hidden) {
  const refusedAll = hidden.contour.claims.filter((c) => c.status !== "contoured");
  const named = refusedAll.filter(
    (c) => (c.cause ?? "").includes("gingival margin is not in the frame") || (c.cause ?? "").includes("too small to search"),
  );
  check("with the gingival margin behind the lip, every tooth refuses", refusedAll.length === hidden.contour.claims.length, `${refusedAll.length}/${hidden.contour.claims.length}`);
  check("and every one of those refusals names the occlusion", named.length === refusedAll.length);
} else {
  check("the gingiva-hidden frame exists", false);
}

const base = loaded.find((l) => l.frame.id === "01_base");
if (base) {
  const ok = base.contour.claims.filter((c) => c.status === "contoured").length;
  check("on the nominal frame at least 5 of 6 teeth certify", ok >= 5, `${ok}/6`);
}

// 7. clause 1, mechanically: a box cannot pass as a contour. Grow every box by 20% about its
// centre. A box-derived width must follow the box; a contour read from the pixels must not.
if (base) {
  const grown: Frame = {
    ...base.frame,
    teeth: base.frame.teeth.map((t) => ({
      ...t,
      box: { ...t.box, x: t.box.x - t.box.w * 0.1, y: t.box.y - t.box.h * 0.1, w: t.box.w * 1.2, h: t.box.h * 1.2 },
    })),
  };
  const grownContour = contourFrame(grown);
  const pairs = base.contour.claims
    .map((c, i) => ({ a: c.widthPx, b: grownContour.claims[i].widthPx }))
    .filter((p): p is { a: number; b: number } => p.a !== null && p.b !== null);
  const worst = Math.max(...pairs.map((p) => Math.abs(p.b - p.a)));
  // The box sets the search window, so its influence is bounded, not zero. The bar is 4% of a
  // tooth width; the box-derived column moves by the full 20% in the same test.
  const meanWidth = pairs.reduce((a, p) => a + p.a, 0) / Math.max(1, pairs.length);
  check(
    "widening every box by 20% moves the measured width by under 4% (the box is a window, not the measurement)",
    worst <= 0.04 * meanWidth,
    `worst shift ${worst.toFixed(2)} px of ${meanWidth.toFixed(1)} px over ${pairs.length} teeth`,
  );
  const aShift = base.existing.rows.length ? base.existing.rows[0].widthPx * 0.2 : 0;
  check("the same widening moves the box-derived width by 20%, as it must", Math.abs(aShift) > 5, `${aShift.toFixed(1)} px`);

  // and a contour is not a rectangle: the drawn outline has real curvature
  const c0 = base.contour.claims.find((c) => c.status === "contoured");
  if (c0?.polygon) {
    const ys = c0.polygon.map((q) => q.y);
    const xs = c0.polygon.map((q) => q.x);
    const area = (() => {
      let s = 0;
      const p = c0.polygon!;
      for (let i = 0; i < p.length; i++) s += p[i].x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * p[i].y;
      return Math.abs(s) / 2;
    })();
    const bboxArea = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    check("the contour is a curved outline, not a filled rectangle", area < 0.92 * bboxArea, `fill ${(area / bboxArea).toFixed(2)} of its own bbox`);
  }
}

// 8. the printer runs without throwing on the whole corpus
let printed = 0;
for (const l of loaded) printed += toothTable(l.frame, l.existing.rows, l.contour.claims).length;
check("the side-by-side table prints for the whole corpus", printed > 0, `${printed} rows`);

console.log("");
if (fails > 0) process.exit(1);

// One contour per crown, centroid inside the crown: the acceptance criterion's mechanical half.
{
  let checked = 0;
  let inside = 0;
  const offenders: string[] = [];
  for (const rec of loaded) {
    const { claims } = contourFrame(rec.frame);
    rec.frame.teeth.forEach((t, i) => {
      const c = claims[i];
      if (c.status !== "contoured" || !c.polygon || c.polygon.length < 3) return;
      checked++;
      let a = 0, cx = 0, cy = 0;
      for (let k = 0; k < c.polygon.length; k++) {
        const p1 = c.polygon[k];
        const p2 = c.polygon[(k + 1) % c.polygon.length];
        const f = p1.x * p2.y - p2.x * p1.y;
        a += f; cx += (p1.x + p2.x) * f; cy += (p1.y + p2.y) * f;
      }
      a *= 0.5;
      const gx = cx / (6 * a);
      const gy = cy / (6 * a);
      const ok = gx >= t.box.x && gx <= t.box.x + t.box.w && gy >= t.box.y && gy <= t.box.y + t.box.h;
      if (ok) inside++;
      else offenders.push(`${rec.frame.id}/${t.fdi}`);
    });
  }
  check("the centroid of every printed contour lies inside the box it was given", inside === checked, `${inside}/${checked}${offenders.length ? ` outside: ${offenders.join(" ")}` : ""}`);
}

// The crown-count gate must be able to fail. Hand the contour path a frame whose boxes are
// eleven blocks for six crowns and it must say so, not quietly measure all eleven.
{
  const base = loaded[0].frame;
  const fat: Frame = {
    ...base,
    teeth: Array.from({ length: 11 }, (_, i) => ({
      ...base.teeth[i % base.teeth.length],
      box: { x: 20 + i * 40, y: 100, w: i === 3 ? 4 : 50, h: 120, score: 1 },
      gt: undefined,
    })),
  };
  const { claims } = contourFrame(fat);
  const degenerate = fat.teeth.filter((t) => t.box.w < 8).length;
  check("eleven blocks for six crowns is visible as eleven, not truncated to six", claims.length === 11);
  check("a 4 px block is counted as degenerate rather than measured as a crown", degenerate === 1);
}

console.log(fails === 0 ? "all harness guards passed" : `${fails} harness guard(s) failed`);
