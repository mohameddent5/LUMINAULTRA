/**
 * What a dentist reads in one row of the per-tooth table, and why a cell is blank when it is.
 *
 * THE RULE THIS MODULE ENFORCES: a number is printed only where the thing behind it was measured, and where it
 * was not, the cell says what is missing and what to look at. A number with no flag beside it is the one
 * failure a dentist cannot detect from the screen, so nothing here falls back to a neighbouring value, a box,
 * or a default.
 *
 * WIDTH. The width is the widest span between the crown's two boundaries over the rows both were read on,
 * measured on the outline's own edges. It is a crown width only where BOTH boundaries are interproximal
 * contacts, which means the rows where this crown and the one beside it actually touch (contacts.ts,
 * contactRowsBetween). Where a side is an open embrasure the distance across it is a visible span, not a
 * crown width, and the row prints no width and names the side.
 *
 * The quadrant decides which side is mesial: mesial faces the midline, which is image-right for quadrants 1
 * and 4 and image-left for quadrants 2 and 3.
 */
import { contactRowsBetween, type Pt } from "./contacts";
import { noOutlineReasonBare } from "./noOutlineReason";
import { refusalOfIdentity, refusalText } from "./withholdText";

export type SideCause = "open_embrasure" | "untraced" | null;

export interface SideBoundary {
  side: "mesial" | "distal";
  /** why this side is not a contact: the crowns are apart in the photograph, or there is no traced outline
   * for the neighbour at all. Two different claims, kept apart everywhere they are said. */
  cause: SideCause;
  /** the neighbour's name as a dentist reads it, e.g. "22 lateral", when it is known */
  neighbourName: string | null;
  /** rows on which this crown and its neighbour on that side touch */
  rows: number;
  /** rows on which both outlines had an edge to compare */
  sharedRows: number;
  isContact: boolean;
  /** dentist-facing reason when the side is not a contact, null when it is */
  reason: string | null;
}

export interface OutlineWidth {
  widthPx: number | null;
  /** rows both boundaries were read on: the denominator of the widest span */
  rows: number;
  rowRange: string | null;
  mesial: SideBoundary;
  distal: SideBoundary;
  reason: string | null;
}

/** The widest span of one outline over its rows, with the count and the row range. */
export function widestSpanOf(poly: Pt[]): { widthPx: number; rows: number; rowRange: string } | null {
  if (poly.length < 3) return null;
  const ys = poly.map((p) => p.y);
  const y0 = Math.ceil(Math.min(...ys));
  const y1 = Math.floor(Math.max(...ys));
  let best = -1;
  let count = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (let row = y0; row <= y1; row++) {
    const xs: number[] = [];
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k];
      const q = poly[(k + 1) % poly.length];
      if ((p.y <= row && q.y > row) || (q.y <= row && p.y > row)) xs.push(p.x + ((row - p.y) / (q.y - p.y)) * (q.x - p.x));
    }
    if (xs.length < 2) continue;
    const span = Math.max(...xs) - Math.min(...xs);
    count++;
    lo = Math.min(lo, row);
    hi = Math.max(hi, row);
    if (span > best) best = span;
  }
  if (count === 0) return null;
  return { widthPx: Math.round(best), rows: count, rowRange: `rows ${lo}-${hi}` };
}

const sideWord = (s: "mesial" | "distal") => s;

function sideBoundary(
  side: "mesial" | "distal",
  own: Pt[],
  neighbour: Pt[] | undefined,
  neighbourIsLeft: boolean,
  touchPx: number,
): SideBoundary {
  if (!neighbour) {
    return {
      side,
      cause: "untraced",
      neighbourName: null,
      rows: 0,
      sharedRows: 0,
      isContact: false,
      reason: `no outline was traced for the neighbour on the ${sideWord(side)} side, so there is no boundary there to measure across`,
    };
  }
  const rows = contactRowsBetween(neighbourIsLeft ? neighbour : own, neighbourIsLeft ? own : neighbour, touchPx);
  const ownYs = own.map((p) => p.y);
  const nbYs = neighbour.map((p) => p.y);
  const shared = Math.max(0, Math.min(Math.floor(Math.max(...ownYs)), Math.floor(Math.max(...nbYs))) - Math.ceil(Math.max(Math.min(...ownYs), Math.min(...nbYs))) + 1);
  return {
    side,
    cause: rows.length > 0 ? null : "open_embrasure",
    neighbourName: null,
    rows: rows.length,
    sharedRows: shared,
    isContact: rows.length > 0,
    reason:
      rows.length > 0
        ? null
        : `the ${sideWord(side)} boundary is an open embrasure: this crown and the one beside it touch on 0 of the ${shared} rows both were traced on, so the distance across it is a visible span and not a crown width`,
  };
}

/** One crown's width from its own outline, or the reason it has none. */
export function widthFromOutline(
  own: Pt[],
  left: Pt[] | undefined,
  right: Pt[] | undefined,
  fdi: number,
  /** the design tooth's own fact: a detection box existed for this slot, so an empty outline is a failed trace and not an empty slot */
  boxed: boolean,
  touchPx = 2,
  names?: { left?: string; right?: string },
): OutlineWidth {
  const quadrant = Math.floor(fdi / 10);
  const mesialIsRight = quadrant === 1 || quadrant === 4;
  const mesial = sideBoundary("mesial", own, mesialIsRight ? right : left, !mesialIsRight, touchPx);
  const distal = sideBoundary("distal", own, mesialIsRight ? left : right, mesialIsRight, touchPx);
  mesial.neighbourName = (mesialIsRight ? names?.right : names?.left) ?? null;
  distal.neighbourName = (mesialIsRight ? names?.left : names?.right) ?? null;
  const span = widestSpanOf(own);
  const faults = [mesial.reason, distal.reason].filter((r): r is string => r != null);
  if (!span) {
    return { widthPx: null, rows: 0, rowRange: null, mesial, distal, reason: noOutlineReasonBare(boxed) };
  }
  if (faults.length) {
    return { widthPx: null, rows: span.rows, rowRange: span.rowRange, mesial, distal, reason: `no width: ${faults.join("; ")}` };
  }
  return { widthPx: span.widthPx, rows: span.rows, rowRange: span.rowRange, mesial, distal, reason: null };
}

/**
 * WHICH ROW A TOOTH GETS, decided in one place so a test can see it. The per-tooth table listed rows by the design's traced
 * rows, so a tooth whose contour never traced appeared as "not verified" in every cell (a word that claims a verification was
 * attempted) and, once such a tooth stopped carrying a traced row, would have dropped out of the table altogether.
 *   "measured"     the tooth has a traced row: its numbers are printed
 *   "no_contour"   a detection box exists and no boundary was identified: clause 5's sentence, no number
 *   "no_detection" nothing was detected in the slot: the hedged sentence, no number
 *   "refused"      a contour was found and did not pass the identity check
 *   "not_read"     the case carries no record of this tooth at all
 */
export type RowState = "measured" | "no_contour" | "no_detection" | "refused" | "not_read";

export function rowStateOf(identity: unknown, hasTracedRow: boolean): RowState {
  const id = identity as { notMeasured?: string; withheld?: string } | undefined;
  if (id && typeof id === "object" && "notMeasured" in id) return id.notMeasured === "no_contour" ? "no_contour" : "no_detection";
  // A WITHHELD IDENTITY OUTRANKS THE ROW'S EXISTENCE. This branch used to come after the traced-row test, so a tooth whose
  // contour was found and then refused by the identity check still had a traced row and the row read "measured": the table
  // printed a width for a tooth that the report, the footer and the design card all withhold. A traced row is the INPUT to
  // the identity check, never a result of it, so it cannot outvote the check's answer.
  if (id && typeof id === "object" && "withheld" in id) return "refused";
  if (hasTracedRow) return "measured";
  if (!id) return "not_read";
  return "refused";
}

/* ---- one decision, asked by every surface that prints a number ---- */

/** Whether a number may be printed for one tooth, and when it may not, the words the table prints for the reason. */
export interface NumberState {
  ok: boolean;
  reason: string | null;
}

/**
 * THE ONE AUTHORITY FOR WHETHER A NUMBER MAY BE PRINTED, on any surface that prints one.
 *
 * The row state decides first and it outranks everything else: where the identity check refuses a tooth, no number appears
 * anywhere - not the table's cells, not the SVG title, not the PNG, not the report column - and every surface that would have
 * printed one names the row state's own reason instead. The edge tier keeps its authority over whether a FORM is drawn and
 * never gets a vote here. Where the row is measured but the width was withheld (an open embrasure, an untraced neighbour),
 * the reason is the table's own width note, verbatim, so the two surfaces cannot describe one tooth in two ways.
 */
export function numberStateOf(identity: unknown, hasTracedRow: boolean, w: OutlineWidth | null): NumberState {
  const state = rowStateOf(identity, hasTracedRow);
  if (state !== "measured") {
    const st = refusalOfIdentity(identity);
    return { ok: false, reason: refusalText(st ?? "not_read", "en") };
  }
  if (!w || w.widthPx == null) return { ok: false, reason: (w ? widthCellNote(w) : "") || "width withheld" };
  return { ok: true, reason: null };
}

/**
 * The state for every tooth the case carries, from the same three inputs the table's rows use: the resolver's identity for
 * the tooth, whether the design has a traced row for it, and the width read off the traced outlines with each tooth's
 * neighbours in the order they sit across the photo. One pass, so the export cannot decide a tooth differently from the
 * table that names it.
 */
export function numberStatesForCase(input: {
  teeth: { fdi: number; real?: Pt[] | null; boxed?: boolean }[];
  identities: { fdi: number; identity: unknown }[];
  tracedFdis: number[];
}): Map<number, NumberState> {
  const cx = (poly: Pt[]) => poly.reduce((a, p) => a + p.x, 0) / poly.length;
  const outlines = input.teeth.filter((t) => t.real && t.real.length).map((t) => ({ fdi: t.fdi, poly: t.real as Pt[] }));
  const order = [...outlines].sort((a, b) => cx(a.poly) - cx(b.poly));
  const neighbourOf = (fdi: number, side: "left" | "right") => {
    const i = order.findIndex((o) => o.fdi === fdi);
    if (i < 0) return undefined;
    const j = side === "left" ? i - 1 : i + 1;
    return j >= 0 && j < order.length ? order[j].poly : undefined;
  };
  const out = new Map<number, NumberState>();
  const fdis = Array.from(new Set([...input.identities.map((i) => i.fdi), ...input.teeth.map((t) => t.fdi)])).sort((a, b) => a - b);
  for (const fdi of fdis) {
    const identity = input.identities.find((i) => i.fdi === fdi)?.identity;
    const own = outlines.find((o) => o.fdi === fdi)?.poly ?? [];
    const boxed = input.teeth.find((t) => t.fdi === fdi)?.boxed === true;
    const w = own.length
      ? widthFromOutline(own, neighbourOf(fdi, "left"), neighbourOf(fdi, "right"), fdi, boxed)
      : null;
    out.set(fdi, numberStateOf(identity, input.tracedFdis.includes(fdi), w));
  }
  return out;
}

/**
 * The teeth whose WIDTH the per-tooth table withholds, for a surface that has no outlines of its own but must not print a number
 * the table refuses. It is the same pass as numberStatesForCase, reduced to the fdis whose reason is about the width, so a caller
 * cannot reach a different answer by asking a different question.
 */
export function withheldWidthFdis(
  design: { teeth: { fdi: number; real?: Pt[] | null; boxed?: boolean }[]; traced: { fdi: number }[] },
  identities: { fdi: number; identity: unknown }[],
): Set<number> {
  const out = new Set<number>();
  const states = numberStatesForCase({ teeth: design.teeth, identities, tracedFdis: design.traced.map((t) => t.fdi) });
  for (const [fdi, st] of states) if (!st.ok && (st.reason ?? "").startsWith("width withheld")) out.add(fdi);
  return out;
}

/* ---- the row a dentist reads: two scopes, and a cell is never empty ---- */

/**
 * THE SCOPE VOCABULARY. Two words, one meaning each, and the same word never carries both scopes:
 *   "not verified"  the whole row is out: the outline was not confirmed, so nothing about this tooth is
 *                   reported. The tooth name carries it, because a bare name with empty cells reads as a
 *                   layout fault on a printed page.
 *   "withheld"      one value is out and the rest of the row stands.
 *
 * A CELL NEVER RENDERS EMPTY, on either surface. Blank is the failure mode this exists to remove: a printed
 * page has no tooltip and no colour, so an empty cell reads as zero or as a broken layout, and both are claims.
 * No dash or hyphen ever goes in a numeric cell for the same reason.
 */
export type RowScope = "measured" | "in_part" | "not_verified";

export interface HeightResult {
  /** "ok" when a crown height was measured; "not_measured" when no margin was placed; "withheld" when a margin
   * was placed and the height it gives is out of proportion to the same crown's width */
  state: "ok" | "not_measured" | "withheld";
  px: number | null;
  /** the short words for the Note column, e.g. "the gum margin was placed at too few teeth for this photo to trust a height" */
  note: string | null;
  /** the full dentist-facing sentence, shown under the table */
  sentence: string | null;
}

export interface PresenceResult {
  state: "present" | "not_verified" | "undetermined";
  sentence: string | null;
}

export interface RowInput {
  fdi: number;
  /** "11 central", the name the row is titled with */
  label: string;
  width: OutlineWidth;
  height: HeightResult;
  presence: PresenceResult;
  /** mm per pixel, or null when no scale exists and the column prints pixels */
  mmPerPx: number | null;
  calibrated: boolean;
}

export interface RowCells {
  scope: RowScope;
  /** the row title; carries the scope when the whole row is out */
  name: string;
  width: string;
  height: string;
  ratio: string;
  note: string;
}

/**
 * A millimetre figure may appear only from a declared anchor and must name it. The assumed scale is the 8.5 mm central prior
 * over the traced central width: it is a design assumption, not a measurement of this frame, so it prints PIXELS, which is
 * what the column header and the table's caption have always said ("pixels, no mm scale"). Printing "mm (assumed)" under a
 * "Width px" heading put a millimetre in a pixel column and contradicted the caption in the same block. Only the caliper
 * supplies an anchor, and on that path the unit says which one.
 */
const fmt = (px: number, mmPerPx: number | null, calibrated: boolean): string => {
  if (!calibrated || mmPerPx == null) return `${Math.round(px)} px`;
  return `${(px * mmPerPx).toFixed(1)} mm (caliper calibrated)`;
};

/** What one row of the table says. Every branch returns text in every cell. */
export function toothRowCells(input: RowInput): RowCells {
  const { width, height, presence, mmPerPx, calibrated, label } = input;

  if (presence.state !== "present") {
    const word = presence.state === "not_verified" ? "outline not confirmed" : "undetermined";
    return {
      scope: "not_verified",
      name: `${label}, ${word}`,
      width: word,
      height: word,
      ratio: word,
      note:
        presence.state === "not_verified"
          ? "outline not confirmed"
          : "undetermined: this photograph cannot settle it",
    };
  }

  const widthText = width.widthPx == null ? "withheld" : fmt(width.widthPx, mmPerPx, calibrated);
  const heightText = height.state === "ok" && height.px != null ? fmt(height.px, mmPerPx, calibrated) : height.state === "ok" ? "not measured" : height.state === "withheld" ? "withheld" : "not measured";
  const ratioText =
    width.widthPx != null && height.state === "ok" && height.px != null
      ? `${Math.round((width.widthPx / height.px) * 100)}%`
      : "withheld";

  const notes: string[] = [];
  const wNote = widthCellNote(width);
  if (wNote) notes.push(wNote);
  // The withheld case carries no cause word until the renderer returns one that states the proportion reason: the short
  // word it returns today says the gum was read on the wrong structure, while the long sentence in the same cell says the
  // margin was found and the app does not claim which edge moved. A skimmed short word wins over a long sentence, so the
  // cell points at the reason instead of asserting one. The not_measured case states the one cause the app does know: no
  // margin was placed at the neck.
  // The two short words differ only in what is known. "out of proportion" says the height and the width of the same crown
  // disagree and claims nothing about which edge moved, so it cannot contradict the long reason beside it; deliberately
  // not "out of proportion to the width", because on a tooth whose own width is withheld that compares against a refused
  // number. "not placed" is the one cause the app does know at that tooth.
  if (height.state === "withheld") notes.push("height withheld: out of proportion");
  // THE NOTE SAYS WHAT THE RULE DECIDED, NOT WHAT THE RULE CANNOT SEE. It read "height withheld: gum margin not placed at
  // the neck", which is a claim about the photo, and it is false at a tooth whose own margin WAS placed: the case withholds
  // every height when the gum margin was placed at too few teeth to trust one (autoDesign's gumShown, nGumFound < 4), and
  // that decision reaches a tooth that would have stood on its own. The note now states the decision, which is true at every
  // row it is printed on, whatever the per-tooth facts are. Whether one placed margin should be enough for its own tooth is
  // a clinical question for the dentist, not a wording one, and it is open.
  else if (height.state === "not_measured") notes.push("height withheld: the gum margin was placed at too few teeth for this photo to trust a height");

  const scope: RowScope = width.widthPx == null || height.state !== "ok" ? "in_part" : "measured";
  return {
    scope,
    name: label,
    width: widthText,
    height: heightText,
    ratio: ratioText,
    note: notes.length ? notes.join("; ") : "",
  };
}

/** The cell's few words: one clause per refused side, mesial first then distal. */
export function widthCellNote(w: OutlineWidth): string {
  const refused = [w.mesial, w.distal].filter((s) => !s.isContact);
  if (!refused.length) return "";
  const words = (s: SideBoundary) => (s.cause === "untraced" ? "neighbour untraced" : "open embrasure");
  if (refused.length === 2 && refused[0].cause === refused[1].cause) return `width withheld: both sides ${words(refused[0])}`;
  return `width withheld: ${refused.map((s) => `${s.side} ${words(s)}`).join(", ")}`;
}

/**
 * The sentence a dentist reads under the table for a withheld width.
 *
 * One clause per refused side, mesial first then distal, joined into one sentence, and the requirement is stated
 * rather than apologised for: a width needs an edge on both sides. Where a side has no traced neighbour the
 * sentence says so plainly and once, without a double negative and without hedging on what may be visible: the
 * app has no outline there, so it cannot see anything there to describe.
 */
export function widthSentence(toothName: string, w: OutlineWidth): string | null {
  if (w.widthPx != null) return null;
  const refused = [w.mesial, w.distal].filter((s) => !s.isContact);
  if (!refused.length) return null;
  const fragment = (s: SideBoundary) =>
    s.cause === "untraced"
      ? `its ${s.side} side has no traced outline for the tooth beside it`
      : `its ${s.side} side follows the shadow in the open embrasure beside ${s.neighbourName ?? "the tooth next to it"}, where the two crowns do not touch in this photograph`;
  const joined = refused.map(fragment);
  const body = `${joined[0]}${joined[1] ? `, and ${joined[1]}` : ""}`;
  const clause = `${body[0].toUpperCase()}${body.slice(1)}, so there is no boundary there to measure across: a width needs an edge on both sides.`;
  const fault = refused.some((s) => s.cause === "untraced")
    ? " The photograph is not at fault and neither is this tooth; the outline beside it has not been traced."
    : "";
  const action = (s: SideBoundary) =>
    s.cause === "untraced" ? `trace the neighbouring tooth on its ${s.side} side` : `check the ${s.side} side of ${toothName} on the photo`;
  const actions = refused.map(action);
  const actionsText = `${actions[0][0].toUpperCase()}${actions[0].slice(1)}${actions[1] ? `, and ${actions[1]}` : ""}; this width will be measured against ${actions.length === 1 ? "it" : "both"}.`;
  return (
    `The width of ${toothName} is withheld. ${clause}${fault} ` +
    `This tooth's height and its width/height ratio stand, and so does every other tooth's width. ${actionsText}`
  );
}
