/**
 * Width over height with both ends corrected, and the two width estimators kept apart.
 *
 * WHY THIS EXISTS. The port moved only the crown's top, and the ratio test that followed used one width
 * estimator, the median dark-line width. A median across rows includes the cervical third, where every
 * crown tapers, so it is smaller than the widest part, and a lateral tapers more than a central. That
 * alone could produce a low lateral-over-central ratio with no defect. So every ratio here is printed
 * twice, median over median and max over max, and a third time on the contour box width, and a finding
 * only stands if it survives all three.
 *
 * THREE HEIGHTS, EACH LABELLED WITH ITS DENOMINATOR ROWS:
 *   app       mask bottom - mask top            what the app uses today (both ends are the mask)
 *   port      mask bottom - margin              the port alone. NOT A CROWN HEIGHT: its bottom is still the
 *                                               mask, and the mask bottom is wrong on every tooth here. Printed
 *                                               to show what half a fix would print, never to be used.
 *   full      incisal row - margin              the crown bounded by the true margin and the traced edge.
 *
 * THE INSTRUMENT FOR EACH NUMBER, named because they are not interchangeable:
 *   margin    this repo's port (client/src/lib/gumMargin.ts), median of the rows it accepts per tooth
 *   app/mask  /downloads/gum-margin-trace-9541337b.json, top and bot, which is the segmenter's box
 *   incisal   the renderer's traced incisal edge per tooth, from the renderer's own table, cross-checked
 *             against crown-dimensions-9537d200.txt's "edge" column where that column exists
 *   width     crown-dimensions-9537d200.txt: the median dark-line width and the widest single column the
 *             same finder returned. box is the drawn contour's x span, a third independent estimator.
 *
 * THE REFERENCE. crownHeight.ts:22 carries Gallucci 2003: natural central 0.86 to 0.92, and the pleasing
 * smile target 0.78 to 0.82 (detectionPriors idealCentral). Earlier runs compared against 0.75-0.85,
 * which is the number printed on the EstheticPanel row; it is not in detectionPriors. Both are printed so
 * the reference is on the page rather than in a habit. For laterals and canines the layer has no natural
 * band at all, only the possible range 0.6 to 1.0, so a band result there is a sanity check and is
 * labelled one.
 *
 * WHAT THIS CANNOT SETTLE. crown-dimensions-9537d200.txt's own closing paragraph says no proportion can
 * be read from this frame: no scale reference, and a close-up from slightly below the occlusal plane whose
 * central-over-lateral comes out 1.75 against an anatomy of 1.31. A ratio that is scale-free is not
 * projection-free. So the band comparison below is a check on direction and on gross error, not a verdict.
 */
import { readFileSync } from "node:fs";
import { gumMargin } from "../client/src/lib/gumMargin";

const dir = process.argv[2] ?? "/tmp/frames";
const meta = JSON.parse(readFileSync(`${dir}/clinical-sample.json`, "utf8")) as { w: number; h: number };
const px = new Uint8ClampedArray(readFileSync(`${dir}/clinical-sample.rgba`));
const trace = JSON.parse(readFileSync("script/data/gum-margin-trace.json", "utf8")) as Record<
  string,
  { X0: number; X1: number; top: number; bot: number; curve: Record<string, number> }
>;

interface Spec {
  fdi: string;
  cls: "central" | "lateral" | "canine" | "premolar";
  widthMed: number;
  widthMax: number;
  /** the renderer's traced incisal row, null when it drew nothing */
  edge: number | null;
  edgeNote: string;
  /**
   * Why this tooth's width is refused, from script/test-tooth-width.ts, or null when both of its
   * boundaries are contacts. A ratio for a tooth whose width the product will not measure is exactly the
   * kind of number that survives in a table after its basis has gone, so the ratio is withheld and the
   * reason printed in its place.
   */
  widthRefusal: string | null;
}
/** widths: crown-dimensions-9537d200.txt, width med/max columns. edge: the renderer's traced row. */
const SPEC: Spec[] = [
  { fdi: "11", cls: "central", widthMed: 224, widthMax: 234, edge: 417, edgeNote: "traced edge 420", widthRefusal: null },
  { fdi: "21", cls: "central", widthMed: 222, widthMax: 248, edge: 405, edgeNote: "traced edge 407", widthRefusal: "distal embrasure" },
  { fdi: "12", cls: "lateral", widthMed: 128, widthMax: 144, edge: 385, edgeNote: "traced edge not recorded", widthRefusal: null },
  { fdi: "22", cls: "lateral", widthMed: 109, widthMax: 122, edge: null, edgeNote: "no edge anywhere across its 97 columns", widthRefusal: "no contact with either neighbour" },
  { fdi: "13", cls: "canine", widthMed: 127, widthMax: 134, edge: 384, edgeNote: "traced edge 385", widthRefusal: null },
  { fdi: "23", cls: "canine", widthMed: 165, widthMax: 175, edge: 357, edgeNote: "traced edge 351 flanks / 363 cusp tip", widthRefusal: "mesial embrasure" },
  { fdi: "14", cls: "premolar", widthMed: 74, widthMax: 85, edge: 347, edgeNote: "traced edge 346", widthRefusal: "distal embrasure" },
];

/** detectionPriors.ts:250, printed here so the reference is on the page. */
const IDEAL_CENTRAL: [number, number] = [0.78, 0.82];
const NATURAL_CENTRAL: [number, number] = [0.86, 0.92];
const POSSIBLE: [number, number] = [0.6, 1.0];
const LATERAL_REL_IDEAL = 0.76;
const LATERAL_REL_TOL = 0.1;

const med = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : NaN);
const pad = (v: string | number, n: number) => String(v).padStart(n);
/** 0 inside the band, else the distance to the nearest edge. */
const bandDist = (v: number, [lo, hi]: [number, number]) => (v >= lo && v <= hi ? 0 : Math.min(Math.abs(v - lo), Math.abs(v - hi)));
const bandName = (v: number, [lo, hi]: [number, number]) => (v >= lo && v <= hi ? "in" : "out");

interface Line {
  fdi: string;
  cls: Spec["cls"];
  top: number;
  bot: number;
  margin: number;
  accepted: number;
  cols: number;
  edge: number | null;
  widthRefusal: string | null;
  widthMed: number;
  widthMax: number;
  boxW: number;
}

const lines: Line[] = [];
for (const s of SPEC) {
  const t = trace[s.fdi];
  const accepted: number[] = [];
  for (const xs of Object.keys(t.curve)) {
    const r = gumMargin(px, meta.w, meta.h, Number(xs), t.top, t.bot);
    if (r.ok) accepted.push(r.row);
  }
  lines.push({
    fdi: s.fdi,
    cls: s.cls,
    top: t.top,
    bot: t.bot,
    margin: med(accepted),
    accepted: accepted.length,
    cols: Object.keys(t.curve).length,
    edge: s.edge,
    widthRefusal: s.widthRefusal,
    widthMed: s.widthMed,
    widthMax: s.widthMax,
    boxW: Math.round(t.X1 - t.X0),
  });
}

console.log("THE ROWS BOTH ENDS, per tooth, so every ratio below can be recomputed from this table");
console.log("margin is the port's median accepted row over the columns named; a refusal there is a dash");
console.log("fdi  class     mask top  mask bot  margin  port cols  app crown  incisal  full crown  note");
for (const l of lines) {
  const app = l.bot - l.top;
  const full = l.edge === null ? null : l.edge - l.margin;
  const note = Number.isNaN(l.margin) ? "margin refused" : "";
  console.log(
    `${pad(l.fdi, 3)}  ${pad(l.cls, 9)} ${pad(l.top, 9)} ${pad(l.bot, 9)} ${pad(Number.isNaN(l.margin) ? "-" : l.margin, 7)} ${pad(`${l.accepted}/${l.cols}`, 10)} ${pad(app, 10)} ${pad(l.edge ?? "-", 8)} ${pad(full ?? "no edge", 11)}  ${note}`
  );
}

console.log("\nWIDTH OVER HEIGHT, three heights by two width estimators");
console.log("W/H = width / crown height. Every crown height here is the row difference named in its column:");
console.log("  app   = mask bot - mask top          port = mask bot - margin (HALF A FIX, not a crown height)");
console.log("  full  = incisal row - margin         reference: ideal central 0.78-0.82, natural central 0.86-0.92,");
console.log("          possible range for lateral and canine 0.6-1.0 (detectionPriors.ts:250-258)");
console.log("fdi  height  rows  W med  W/H med  ideal  natural   W max  W/H max  ideal  natural");
const kindRows: { fdi: string; kind: string; h: number; wm: number; wx: number }[] = [];
for (const l of lines) {
  const heights: [string, number | null][] = [
    ["app", l.bot - l.top],
    ["port", Number.isNaN(l.margin) ? null : l.bot - l.margin],
    ["full", l.edge === null || Number.isNaN(l.margin) ? null : l.edge - l.margin],
  ];
  for (const [kind, h] of heights) {
    if (h === null || h <= 0) {
      console.log(`${pad(l.fdi, 3)}  ${pad(kind, 6)} ${pad("-", 4)} ${pad(l.widthMed, 6)} ${pad("no height", 8)} ${pad("-", 6)} ${pad("-", 8)} ${pad(l.widthMax, 7)} ${pad("no height", 8)}`);
      continue;
    }
    if (l.widthRefusal) {
      console.log(
        `${pad(l.fdi, 3)}  ${pad(kind, 6)} ${pad(h, 4)} ${pad(l.widthMed, 6)} ${pad("no ratio", 8)} ${pad("-", 6)} ${pad("-", 8)} ${pad(l.widthMax, 7)} ${pad("no ratio", 8)}  width refused: ${l.widthRefusal}`
      );
      continue;
    }
    const rm = l.widthMed / h;
    const rx = l.widthMax / h;
    kindRows.push({ fdi: l.fdi, kind, h, wm: rm, wx: rx });
    console.log(
      `${pad(l.fdi, 3)}  ${pad(kind, 6)} ${pad(h, 4)} ${pad(l.widthMed, 6)} ${pad(rm.toFixed(2), 8)} ${pad(bandName(rm, IDEAL_CENTRAL), 6)} ${pad(bandName(rm, NATURAL_CENTRAL), 8)} ${pad(l.widthMax, 7)} ${pad(rx.toFixed(2), 8)} ${pad(bandName(rx, IDEAL_CENTRAL), 6)} ${pad(bandName(rx, NATURAL_CENTRAL), 8)}`
    );
  }
}

console.log("\nDOES THE FULL CORRECTION MOVE THE RATIO TOWARD THE REFERENCE? distance to the ideal band, median width");
console.log("only teeth whose width the product measures appear: 11, 12 and 13. The other four have a refused");
console.log("fdi  W/H app  W/H full   d app  d full  moved  (distance 0 means inside the band)");
let closer = 0;
let farther = 0;
for (const l of lines) {
  if (l.edge === null || Number.isNaN(l.margin) || l.widthRefusal) continue;
  const a = l.widthMed / (l.bot - l.top);
  const f = l.widthMed / (l.edge - l.margin);
  const da = bandDist(a, IDEAL_CENTRAL);
  const df = bandDist(f, IDEAL_CENTRAL);
  const moved = df < da ? "closer" : df > da ? "farther" : "same";
  if (moved === "closer") closer++;
  if (moved === "farther") farther++;
  console.log(`${pad(l.fdi, 3)} ${pad(a.toFixed(2), 8)} ${pad(f.toFixed(2), 9)} ${pad(da.toFixed(3), 7)} ${pad(df.toFixed(3), 7)}  ${moved}`);
}
console.log(`  closer ${closer} of ${closer + farther} teeth with both ends, farther ${farther}`);

console.log("\nLATERAL OVER CENTRAL, the 0.76 reference, all three width estimators");
console.log(`  reference ${LATERAL_REL_IDEAL} (EstheticPanel.tsx:226, published profile 7.0/9.0 = 0.78), tolerance +-${LATERAL_REL_TOL}`);
console.log("  pair   median/median  max/max  box/box   verdict on the two laterals' own widths");
const pairs: [string, string, string][] = [
  ["12", "11", "right lateral over right central"],
  ["22", "21", "left lateral over left central"],
];
for (const [lat, cen, label] of pairs) {
  const L = lines.find((x) => x.fdi === lat)!;
  const C = lines.find((x) => x.fdi === cen)!;
  if (L.widthRefusal || C.widthRefusal) {
    // no ratio where the product refuses the width: 22 has no contact with either neighbour and 21's
    // distal boundary is an embrasure, so this pair has no width to compare and no ratio is printed
    const why = [L.widthRefusal ? `${lat} ${L.widthRefusal}` : null, C.widthRefusal ? `${cen} ${C.widthRefusal}` : null]
      .filter(Boolean)
      .join("; ");
    console.log(`  ${lat}/${cen}  no ratio: width refused (${why})   (${label})`);
    continue;
  }
  const rm = L.widthMed / C.widthMed;
  const rx = L.widthMax / C.widthMax;
  const rb = L.boxW / C.boxW;
  const allLow = rm < LATERAL_REL_IDEAL - LATERAL_REL_TOL && rx < LATERAL_REL_IDEAL - LATERAL_REL_TOL && rb < LATERAL_REL_IDEAL - LATERAL_REL_TOL;
  console.log(
    `  ${lat}/${cen}  ${pad(rm.toFixed(3), 12)} ${pad(rx.toFixed(3), 8)} ${pad(rb.toFixed(3), 8)}   ${allLow ? "all three below the tolerance, so not a median-versus-max artefact" : "estimators disagree, so this is an estimator question"}  (${label})`
  );
}
console.log(`\n  widths, for the arithmetic above: ${lines.map((l) => `${l.fdi} ${l.widthMed}/${l.widthMax} box ${l.boxW}`).join("; ")}`);
