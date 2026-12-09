import type { ScreenFinding } from "./screening";
import { axisReading, ratioReading } from "./assessmentFamilies";
import { formatCell } from "./measurement";
import { projectFinding } from "./findingView";
import { refusalText } from "./withholdText";
import { compareHomologousPairs } from "./refusedPairs";
import { denominatorWithheldNote, type ResolvedValues, type ReferenceState } from "./resolvedValues";
import type { AutoDesign } from "./autoDesign";
import { CONTACT_OVERLAP_SHARE, WIDTH_SHARE_CEILING, WIDTH_SHARE_FLOOR } from "./toothNameGate";
import { numberStatesForCase, rowStateOf } from "./toothRowStatus";

/**
 * THE SLOTS THE IDENTITY GATE REFUSED. A contour was found there and could not be confirmed as the tooth that position implies,
 * so it has no name and no row: it is not in `traced`, which is why the existing list functions cannot name it and this sentence
 * needs its own field. It names the POSITION and never a tooth, because which tooth is there is the thing that is undetermined.
 * Every number it prints carries its denominator and every limit its window, in the same sentence.
 */
const sideWord = (fdi: number) => (Math.floor(fdi / 10) === 1 ? "upper right" : "upper left");
const slotWord = (fdi: number) => (["", "central", "lateral", "canine"][fdi % 10] ?? "tooth");
const slotPlace = (fdi: number) => `the ${sideWord(fdi)} ${slotWord(fdi)} position (${fdi})`;

/** The two tests' outcomes for one refused slot, in the words a dentist reads, with the denominator of every ratio. */
export const unresolvedWhy = (u: AutoDesign["unresolved"][number]) => {
  const parts: string[] = [];
  if (u.code === "overlap" || u.code === "overlap_and_width")
    parts.push(
      `shares ${Math.round(u.overlapPx)} px of its ${Math.round(u.widthPx)} px span with the contour at ${u.overlapWith === null ? "the neighbouring" : `${u.overlapWith}'s`} position (${u.overlapShare.toFixed(2)} of the narrower crown, past the ${CONTACT_OVERLAP_SHARE.toFixed(2)} contact tolerance)`,
    );
  if (u.code === "width" || u.code === "overlap_and_width")
    parts.push(
      `measures ${u.widthShare.toFixed(2)} of the width the ${slotWord(u.fdi)} reference gives the slot (${Math.round(u.widthPx)} px against ${Math.round(u.refPx)} px, ${u.widthShare < WIDTH_SHARE_FLOOR ? `under the ${WIDTH_SHARE_FLOOR.toFixed(2)} floor` : `over the ${WIDTH_SHARE_CEILING.toFixed(2)} ceiling`})`,
    );
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", and ")} and ${parts[parts.length - 1]}`;
};

/**
 * The list form, in the words a dentist reads: which position could not be named, and why, without the pixels, the shares
 * or the thresholds. A pair that overlaps is one entry, because one cause is one thing to look at, and it says the
 * consequence: neither of the two can be identified. The numbers behind it are in unresolvedSentences, printed in the
 * full-details view where a reader who wants the mechanism can find it.
 */
export function unresolvedItems(d: AutoDesign | null): string[] {
  const us = d?.unresolved ?? [];
  const out: string[] = [];
  const done = new Set<number>();
  for (const u of us) {
    if (done.has(u.fdi)) continue;
    // The pair is named from the row itself, not from whether both slots were recorded: one slot is refused because it
    // overlaps the other, and that is true whether or not the other one also failed a test.
    const partnerFdi = u.overlapWith === null || u.overlapWith === undefined ? null : u.overlapWith;
    if (partnerFdi !== null) {
      done.add(u.fdi);
      done.add(partnerFdi);
      out.push(`no tooth named at ${slotPlace(u.fdi)} or ${slotPlace(partnerFdi)}: their outlines overlap each other, so neither can be identified`);
    } else {
      done.add(u.fdi);
      out.push(`no tooth named at ${slotPlace(u.fdi)}: the outline found there is not the shape that position implies`);
    }
  }
  return out;
}

/** The printed sentence, one per refused slot, so a hole in the list can never be read as a tooth that was not there. */
export function unresolvedSentences(d: AutoDesign | null): string[] {
  return (d?.unresolved ?? []).map(
    (u) =>
      `No tooth is named at ${slotPlace(u.fdi)}: the contour found there ${unresolvedWhy(u)}. ` +
      `Its identity is not established, so no width, height, axis tilt or correction is printed for it, and the count above leaves it out.`,
  );
}

/**
 * The withheld crown heights, built from the same rows the table reads, grouped by reason and naming the teeth: a count
 * tells a dentist nothing about which teeth, and d.lenSkipped carries no reasons at all. Each traced row sets one flag
 * where the decision was made (autoDesign.ts): heightNotPlaced when no margin was placed at that neck, heightNoGumLine
 * when a margin was placed but the gum line was found on too few teeth to be trusted, heightWithheld when the margin was
 * placed and the height it gives is out of proportion to the same crown's width. A row carries at most one.
 */
export const toothList = (fdis: number[], traced: AutoDesign["traced"]) => {
  const names = fdis.map((f) => `${f} ${(traced.find((t) => t.fdi === f)?.name ?? "tooth").toLowerCase()}`);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
};

/** The one grouping both surfaces read: the printed list and the browser's note, so the two cannot say different things. */
export function withheldByReason(d: AutoDesign | null) {
  if (!d) return { not_placed: [] as number[], no_gum_line: [] as number[], out_of_proportion: [] as number[], remainder: 0 };
  const pick = (k: "heightNotPlaced" | "heightNoGumLine" | "heightWithheld") => d.traced.filter((t) => (k === "heightWithheld" ? !!t.heightWithheld : !!t[k])).map((t) => t.fdi);
  const np = pick("heightNotPlaced"), ng = pick("heightNoGumLine"), op = pick("heightWithheld");
  return { not_placed: np, no_gum_line: ng, out_of_proportion: op, remainder: Math.max(0, d.lenSkipped - (np.length + ng.length + op.length)) };
}

export function withheldItems(d: AutoDesign | null): string[] {
  const g = withheldByReason(d);
  const out: string[] = [];
  // The reason leads and the teeth follow, the same order the screen note uses. A trailing parenthesis attaches to the last
  // name it follows, so "11 central, 12 lateral and 13 canine (out of proportion)" read as though only 13 were affected.
  if (g.not_placed.length) out.push(`crown height, gum margin not placed at the neck: ${toothList(g.not_placed, d!.traced)}`);
  if (g.no_gum_line.length) out.push(`crown height, gum line not found on enough teeth: ${toothList(g.no_gum_line, d!.traced)}`);
  if (g.out_of_proportion.length) out.push(`crown height, out of proportion: ${toothList(g.out_of_proportion, d!.traced)}`);
  // d.lenSkipped counts every withheld height. If the rows account for fewer than that, the page says so rather than dropping
  // teeth: a row whose reason was never recorded is still a tooth the dentist is not being shown.
  if (g.remainder > 0) out.push(`crown height, reason not recorded on the row: ${g.remainder} further tooth${g.remainder > 1 ? "s" : ""}`);
  // The slots the identity gate refused are listed after the withheld heights, because they are a different claim: no tooth is
  // named there at all, so there is no height, width or correction to withhold.
  out.push(...unresolvedItems(d));
  return out;
}

/**
 * The one-line note the design screen prints under the canvases. Composed from the same grouping the printed page reads, so
 * the two surfaces cannot say different things about one tooth. "Crown length" is gone because the table's header says height,
 * and the out-of-proportion row no longer hides under "the gum edge was unclear", a cause the app has not established for it.
 */
export function withheldBrowserNote(d: AutoDesign | null): string | null {
  if (!d) return null;
  const g = withheldByReason(d);
  const parts: string[] = [];
  // The reason leads and the teeth follow. A trailing parenthesis attaches to the last name, which read as though only that
  // tooth were affected; this order also matches the printed items, so the page and the screen read the same way.
  if (g.not_placed.length) parts.push(`Gum margin not placed at the neck: ${toothList(g.not_placed, d.traced)}.`);
  if (g.no_gum_line.length) parts.push(`Gum line not found on enough teeth: ${toothList(g.no_gum_line, d.traced)}.`);
  if (g.out_of_proportion.length) parts.push(`Out of proportion: ${toothList(g.out_of_proportion, d.traced)}.`);
  // A row whose reason was never recorded is still a tooth the dentist is not being shown, so the screen says so too.
  if (g.remainder > 0) parts.push(`Reason not recorded on the row: ${g.remainder} further tooth${g.remainder > 1 ? "s" : ""}.`);
  // The symptom sentence belongs only where a margin was actually not placed and no gum line was found: a tooth withheld for
  // its proportion had its margin found, so saying the lip covers the gum would be a cause the app has not established.
  // It states the symptom and not the cause, for the reason the capture verdict gives: this note knows the flag is unset, not
  // why, and a wrong cause sends the dentist to fix the wrong thing.
  const lip = !d.gumShown && g.not_placed.length > 0;
  // A refused slot is named on the screen too: a list that simply has one tooth fewer reads as a finder that missed one.
  for (const s of unresolvedItems(d)) parts.push(s.charAt(0).toUpperCase() + s.slice(1) + ".");
  if (!parts.length && !lip) return null;
  // "not measured on every tooth" is false when it is measured on none, which is the common case on a frame where the lip
  // covers the gum. A reader who checks "every" and finds none stops believing the rest of the note.
  const covered = g.not_placed.length + g.no_gum_line.length + g.out_of_proportion.length;
  const opening = d.traced.length > 0 && covered >= d.traced.length ? "No crown height is measured on this photo." : "Crown height is not measured on every tooth.";
  return (
    `${opening}${parts.length ? ` ${parts.join(" ")}` : ""}` +
    (lip ? " The gum margin was not visible in this photograph, so only the visible part of each tooth is drawn." : "") +
    " No crown-height corrections are listed."
  );
}

/** One explanatory sentence per reason in withheldItems, printed where the goal line sits. Same order, same teeth. */
export function withheldSentences(d: AutoDesign | null): string[] {
  if (!d) return [];
  const g = withheldByReason(d);
  const out: string[] = [];
  if (g.not_placed.length)
    out.push(
      `The gum margin was not placed at the neck on ${toothList(g.not_placed, d.traced)}, so no crown height is printed for ${g.not_placed.length > 1 ? "them" : "it"}. ` +
        (d.gumShown ? "" : "The gum margin was not visible in this photograph. ") +
        // The symptom, not the lip as a cause, and no hand placement offered: no control in the app places a margin, and a
        // crown height reads the enamel run's own top, so "place the margin by hand" promised a route that does not exist
        // (see the header of gumMargin.ts). The retake is the only route there is, so it is the only one named.
        `${g.not_placed.length > 1 ? "Their widths stand" : "Its width stands"}, and so does every other tooth's numbers. Retake the photograph with the lip held clear of the gum.`,
    );
  if (g.no_gum_line.length)
    out.push(
      `On ${toothList(g.no_gum_line, d.traced)} the margin was placed, but the gum line as a whole was found on too few teeth to be trusted, so no crown height is printed there. ` +
        `Their widths stand. Retake the photograph with the gum line visible on more teeth.`,
    );
  if (g.out_of_proportion.length)
    out.push(
      `On ${toothList(g.out_of_proportion, d.traced)} the margin was found, but the height it gives is out of proportion to the width of the same crown, so one of the two edges bounding that crown was read on the wrong structure. ` +
        `${g.out_of_proportion.length > 1 ? "Their widths stand" : "Its width stands"}. Check the neck and the biting edge of ${toothList(g.out_of_proportion, d.traced)} in Trace.`,
    );
  return out;
}

export interface DentistReportInput {
  before: HTMLCanvasElement; design: HTMLCanvasElement;
  rows: ScreenFinding[]; goals: Record<string, string>; sources: Record<string, [string, string]>;
  design3: AutoDesign | null; flags: string[];
  clinic: string; patient: string; caseId: string; date: string;
  captureLine: string; scaleLine: string; /** the analysis resolution, in its own sentence so it cannot be read as the confidence letter */ resolutionLine?: string | null; consentRecorded: boolean; /** true only with caliper calibration: the mm column is then a measurement, otherwise it is the assumed 8.5 mm central */ calibrated: boolean;
  /** every reported value, resolved once: the width column, its reference and the named message all come from this object */
  resolved: ResolvedValues;
  /** default view: image first, a handful of key numbers, nothing failed or unreliable; false = every row and note */ compact?: boolean;
}

const W = 1240, M = 56;
const INK = "#0f172a", SUB = "#475569", RULE = "#cbd5e1";
const DOT: Record<string, string> = { ok: "#16a34a", note: "#d97706", check: "#dc2626" };


/**
 * The three cells of a tooth's row: width, W/H, axis tilt. A tooth whose outline the resolved object refused gets none of
 * them. It used to skip only the width, so the page said in one line that no width, W/H or axis tilt is given for that tooth
 * and printed two of the three in the table above it, which is the refusal contradicted by its own report.
 */
export type ToothCells = {
  width: string | null;
  /** the W/H cell: the ratio when a crown height was measured, otherwise the state's own word ("no margin" for a neck where
   * nothing was placed, "withheld" for a height that was measured and not used). The reason prints once under the table. */
  wh: string | null;
  /** the axis cell: a number when the tilt was read, the word when it could not be */
  axis: string | null;
  /** why the axis could not be read, with the spread kept: printed under the table, never in the number slot */
  axisNote?: string | null;
};

/**
 * THE TABLE'S OWN WIDTH STATE, for this page's two tables.
 *
 * The report used to read only the identity refusal, so a tooth the per-tooth table withholds for want of a boundary still
 * printed a share of the central reference here ("21 central 101 %") and its estimated width in the column beside it. A number
 * one surface refuses may not survive on another, and the row state is the only authority for whether a number may be printed.
 * The state is the one the table uses, from the same function, never a second rule for this page.
 */
/**
 * ONE PASS OVER THE CASE'S TEETH, in the table's own vocabulary. The width map, the "no measurement" sentences and the cells
 * all read this, so no surface can reach a different answer by asking a different question.
 */
export function numberStatesOfCase(r: ResolvedValues, d: AutoDesign): Map<number, { ok: boolean; reason: string | null }> {
  try {
    return numberStatesForCase({
      teeth: d.teeth.map((t) => ({ fdi: t.fdi, real: t.real ?? null, boxed: t.boxed === true })),
      identities: r.teeth.map((x) => ({ fdi: x.fdi, identity: x.identity })),
      tracedFdis: d.traced.map((t) => t.fdi),
    });
  } catch {
    return new Map();
  }
}

function widthWithheldOf(r: ResolvedValues, d: AutoDesign): Map<number, string> {
  const out = new Map<number, string>();
  const states = numberStatesOfCase(r, d);
  if (!states.size) {
    for (const t of d.traced) out.set(t.fdi, refusalText("not_verified", "en"));
    return out;
  }
  for (const [fdi, st] of states) if (!st.ok && st.reason) out.set(fdi, st.reason);
  return out;
}

/**
 * THE TEETH THE PAGE PRINTS NO MEASUREMENT FOR, in the table's own words, from the table's own pass.
 *
 * This sentence was built from the resolved object's two refusal lists, so on a case whose table named three teeth it read
 * "Not verified, no measurement printed: 13, 23": 22 was a slot the finder never detected and it sat in neither list, so the
 * page left a tooth out of its own disclosure. "Not verified" is also the word this product retired (the identity word is
 * "outline not confirmed"), so the sentence kept the old vocabulary beside the table's new one.
 *
 * The set now comes from the pass the rows come from, and each group is named in the words its own row carries. A row that is
 * measured and whose width alone is out is not named here: its width cell says why, and a sentence about a withheld outline
 * would be a second, false reason for it.
 */
export function noMeasurementLines(d: AutoDesign | null, r: ResolvedValues): string[] {
  if (!d) return [];
  const groups: Record<string, number[]> = { refused: [], no_detection: [], no_contour: [], not_read: [] };
  // ONE SILENCE, ONE REASON. A slot the name gate refused has its whole cause written down by the sentence that owns it: the two
  // contours overlap each other, so neither can be identified (unresolvedSentences, built from d.unresolved). Naming that tooth
  // here as well gave the same tooth two reasons two lines apart - "did not pass the identity check" and "their outlines
  // overlap each other" - and a reader cannot tell which is the real cause, or that the first is the mechanism of the second.
  // The overlap is the cause; the identity check is how the app found it. The longer sentence owns the tooth.
  const namedByUnresolved = new Set((d.unresolved ?? []).map((u) => u.fdi));
  for (const [fdi, st] of numberStatesOfCase(r, d)) {
    if (st.ok) continue;
    if ((st.reason ?? "").startsWith("width withheld")) continue;
    if (namedByUnresolved.has(fdi)) continue;
    const state = rowStateOf(r.teeth.find((x) => x.fdi === fdi)?.identity, d.traced.some((t) => t.fdi === fdi));
    (groups[state] ??= []).push(fdi);
  }
  const list = (f: number[]) => (f.length <= 1 ? f.join("") : `${f.slice(0, -1).join(", ")} and ${f[f.length - 1]}`);
  const out: string[] = [];
  if (groups.refused.length) out.push(`Outline not confirmed, so no width, W/H or axis tilt is printed for ${list(groups.refused)}: the outline the finder returned there did not pass the identity check.`);
  if (groups.no_detection.length) out.push(`Nothing was detected in the slot at ${list(groups.no_detection)}, so no measurement is printed there.`);
  if (groups.no_contour.length) out.push(`No outline was traced at ${list(groups.no_contour)}, so no measurement is printed there.`);
  if (groups.not_read.length) out.push(`No record of a tooth at ${list(groups.not_read)}, so no measurement is printed there.`);
  return out;
}

export function toothRowCells(
  r: ResolvedValues,
  t: {
    fdi: number; wMm: number; wh: number | null; axisDeg?: number | null; axisSpreadDeg?: number;
    heightWithheld?: string | null; heightNotPlaced?: boolean; heightNoGumLine?: boolean;
  },
  calibrated: boolean,
  refused: Set<number> | number[],
  widthWithheld?: Map<number, string>,
  /**
   * THE CASE-LEVEL HEIGHT DECISION, the one the per-tooth table reads. When the gum line is found on too few teeth the case does
   * not stand behind any crown height (autoDesign's gumShown, nGumFound < 4), and the table prints "not measured" for the height
   * and "withheld" for the ratio on every row. This page printed the row's own dw/hm anyway - 12 read 0.80 with the table above
   * it saying no crown height is measured on this photo. A ratio is a width divided by a height: where the case withholds the
   * height there is no denominator, so there is no ratio to print, whatever the row computed for itself.
   */
  caseHeightWithheld?: boolean,
): ToothCells {
  const bad = refused instanceof Set ? refused : new Set(refused);
  const ax = axisReading(t);
  const ra = ratioReading(t, caseHeightWithheld);
  if (bad.has(t.fdi)) return { width: null, wh: null, axis: null, axisNote: null };
  return {
    // A withheld width prints the table's own reason in the cell the table fills, so the two surfaces say one thing.
    width: widthWithheld?.get(t.fdi) ?? widthCell(r, t),
    // The row vocabulary, not a cause. One word for three states said "withheld" over a neck where nothing was placed, and the
    // earlier "no gum margin" said a cause that is false for a tooth whose margin was found and whose height is out of
    // proportion. The cell now carries which state it is; the sentences under the table carry why.
    wh: ra.cell,
    // The axis row through the assessment shape: a number when the tilt was read, the word when it could not be, and the
    // spread in the note rather than in the column. It used to print "readings 34 degrees apart" into a column of degrees.
    // "unclear" is the word the page's own footer already promises for this state ("otherwise the cell reads unclear rather
    // than a number"), and it is the only one that fits: the axis column is 108 px wide and "not reliable, check by eye" is
    // 26 characters, which ran off the page edge and was clipped. The reason and the degrees print under the table.
    axis: ax.tilt ? formatCell(ax.tilt) : "unclear",
    axisNote: ax.refusal ?? ax.errorNote,
  };
}

/**
 * A WITHHELD WIDTH'S REASON IS A SENTENCE, AND THE COLUMN IS NOT WIDE ENOUGH FOR ONE.
 *
 * "width withheld: distal open embrasure" is 37 characters at 22 px in a column 280 px from the next one, so on the one-page
 * card it printed across the W/H column and over the word "withheld" that column was already printing. A reason a reader
 * cannot read is not a disclosure: the cell takes the state's own word, which is the word the neighbouring cell uses for the
 * same kind of hole, and the reason prints as a sentence under the table where it has the width to be read.
 */
export function widthCellForColumn(cell: string | null): { cell: string | null; reason: string | null } {
  if (cell && cell.startsWith("width withheld")) return { cell: "withheld", reason: cell };
  return { cell, reason: null };
}

/** The width column reads the resolved object and nothing else: its title, its cells and its reference all come from there. */
// The second width column is the share of the central reference on BOTH paths. On the calibrated path it used to print the
// millimetre figure, so the same string stood under two headings and the page showed one number twice. The millimetres live
// in the first column only, where the "est." heading and the note say what they are.
export const widthTitle = (r: ResolvedValues) => (r.reference.state === "smile_width_fallback" ? "Width vs smile width" : "Width vs central");

export const widthCell = (r: ResolvedValues, t: { fdi: number; wMm: number }) => {
  const rt = r.teeth.find((x) => x.fdi === t.fdi);
  if (!rt) return refusalText("not_read", "en");
  // A withheld width prints the reason the resolved values gave for it, so the page and the resolver cannot describe the same
  // tooth differently. "not found" was false for a tooth that was found, has a box and a traced row, and no traced outline.
  // A withheld width prints the reason the resolved object gave for it, whatever the code. The sentence is the one the
  // dentist reads ("the outline did not trace on this photo" / "nothing was detected in this slot ... if a tooth is there"),
  // and the generic word is not a substitute for it: a cell that says only "not verified" has dropped the one fact it had.
  // An identity failure keeps its one-word vocabulary ("not verified"); a tooth with no contour prints the sentence that
  // says so, because that sentence is the fact the reader needs and the word would drop it.
  // No contour was identified: the cell prints the sentence that says which of the two states it is (a box whose outline did
  // not trace, or a slot with no box), because that sentence is the fact the reader needs and a one-word code would drop it.
  if ("notMeasured" in rt.identity) return rt.identity.reason;
  if ("withheld" in rt.identity) return rt.identity.withheld === "unverified" ? refusalText("not_verified", "en") : rt.identity.reason;
  const v = rt.widthPctMeasured;
  if ("value" in v) return `${Math.round(v.value)} %`;
  // The identity check above passed, so a width missing from here is missing for a denominator reason, never for the outline.
  // Printing "not verified" on a cell whose outline the same object just verified accuses the evidence of a fault the
  // reference committed. The column-level case and this one are both "no reference", which is what is actually absent.
  return refusalText("no_reference", "en");
};

/** Why the column says what it says: the reference, how many teeth are in its denominator, and millimetres only when calibrated. */
// every branch ends in a full stop: the full report runs this note straight into the next sentence, so a missing stop
// printed as "...can print The design on the page..." with no break.
const stop = (x: string) => x.replace(/[.\s]*$/, ".") + " ";
/** The denominator, named in one place: the column's note and the footer both read it, so the page cannot call it two things. */
const denominatorName = (from: ReferenceState) => (from === "central_average" ? "the mean of the two traced centrals" : "the traced smile width");

export const widthNote = (r: ResolvedValues, calibrated: boolean, withheld?: Set<number> | number[] | Map<number, unknown>) => {
  if (r.widthColumnWithheld) return stop(`No widths: ${r.reference.reason.replace(/^no widths:\s*/i, "")}`);
  const d = r.widthDenominatorMm;
  if (!("value" in d)) return stop(`No widths: ${d.reason}`);
  // the denominator names the widths it used, and says so when one of them is not printed above (resolvedValues'
  // denominatorWithheldNote): a ratio a reader cannot check from the page must say why
  const tail = withheld ? denominatorWithheldNote(r.reference.dependsOn, withheld).trim() : "";
  return stop(`${r.reference.label}. Denominator: ${denominatorName(d.value.from)}, ${d.value.n} teeth${calibrated ? `, ${d.value.mm.toFixed(1)} mm` : ""}.${tail ? ` ${tail}` : ""}`);
};

/**
 * The footer's size sentence, and it is not a constant any more. It read "Sizes are shown relative to the central incisor",
 * singular, and that was wrong on both paths: the central path divides by the MEAN of 11 and 21, and the fallback divides by
 * the traced smile width. The footer now reads the same resolved object the column reads, so the two cannot drift, and it
 * claims no reference at all when the column printed none.
 */
export const footerSizeClause = (r: ResolvedValues, calibrated: boolean): string => {
  if (calibrated) return "";
  if (r.widthColumnWithheld) return " No width is shown: the width reference could not be established on this photo.";
  const d = r.widthDenominatorMm;
  if (!("value" in d)) return " No width is shown: the width reference has no value in millimetres on this photo.";
  return ` Sizes are shown relative to ${denominatorName(d.value.from)}, no mm.`;
};

function wrap(x: CanvasRenderingContext2D, text: string, px: number, y: number, maxW: number, lh: number): number {
  let line = "";
  for (const w of text.split(/\s+/)) {
    const t = line ? line + " " + w : w;
    if (x.measureText(t).width > maxW && line) { x.fillText(line, px, y); y += lh; line = w; } else line = t;
  }
  if (line) { x.fillText(line, px, y); y += lh; }
  return y;
}
function fit(x: CanvasRenderingContext2D, im: HTMLCanvasElement, px: number, py: number, w: number, h: number) {
  // whole image, never cropped
  const k = Math.min(w / im.width, h / im.height), dw = im.width * k, dh = im.height * k;
  x.fillStyle = "#0b1220"; x.fillRect(px, py, w, h);
  x.drawImage(im, px + (w - dw) / 2, py + (h - dh) / 2, dw, dh);
}

/** Dentist-facing one-page report: measured data first, per-metric status and confidence, what could not be measured, full-smile images. English only. */
export function renderDentistReport(i: DentistReportInput): HTMLCanvasElement {
  if (i.compact !== false) return renderCompact(i);
  const c = document.createElement("canvas");
  c.width = W; c.height = 4200;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, c.height);
  x.fillStyle = "#0b1220"; x.fillRect(0, 0, W, 120);
  x.fillStyle = "#fff"; x.font = "bold 40px sans-serif"; x.fillText("Smile analysis for the dentist", M, 62);
  x.font = "24px sans-serif"; x.fillStyle = "#67e8f9";
  x.fillText([i.clinic, i.date, i.patient ? "Patient: " + i.patient : "", i.caseId ? "Case " + i.caseId : ""].filter(Boolean).join("   |   "), M, 98);

  let y = 150;
  const iw = (W - 2 * M - 24) / 2, ih = Math.max(220, Math.min(520, Math.round(iw * Math.min(i.before.height / i.before.width, 0.75))));
  fit(x, i.before, M, y, iw, ih); fit(x, i.design, M + iw + 24, y, iw, ih);
  x.font = "bold 22px sans-serif"; x.fillStyle = "#fff";
  x.fillRect(M + 10, y + ih - 44, 100, 34); x.fillRect(M + iw + 34, y + ih - 44, 190, 34);
  x.fillStyle = INK; x.fillText("Photo", M + 24, y + ih - 19); x.fillText("Outline", M + iw + 44, y + ih - 19);
  y += ih + 40;

  const head = (t: string) => { x.fillStyle = INK; x.font = "bold 30px sans-serif"; x.fillText(t, M, y); y += 10; x.fillStyle = RULE; x.fillRect(M, y, W - 2 * M, 2); y += 30; };
  // Only rows whose value prints a number are counted here, and every row that is not counted is named in the footer list:
  // the old filter excluded the literal "n/a" and nothing else, so a refusal or a class was counted as a measurement.
  const split = reportRowSplit(i);
  const usable = split.measured;
  head(`Measured on this photo (${usable.length})`);
  x.font = "bold 20px sans-serif"; x.fillStyle = SUB;
  x.fillText("Measure", M + 30, y); x.fillText("Value", M + 500, y); x.fillText("Goal", M + 700, y); x.fillText("Basis", M + 930, y); y += 12;
  for (const r of usable) {
    y += 16;
    x.font = "22px sans-serif";
    const y0 = y + 14;
    x.fillStyle = DOT[r.level]; x.beginPath(); x.arc(M + 10, y0 - 7, 8, 0, 6.3); x.fill();
    x.fillStyle = INK;
    const lab = r.label.length > 60 ? r.label.slice(0, 58) + "..." : r.label;
    const ya = wrap(x, lab, M + 30, y0, 450, 26);
    x.font = "bold 22px sans-serif";
    const yb = wrap(x, r.value, M + 500, y0, 190, 26);
    x.font = "19px sans-serif"; x.fillStyle = SUB;
    const yc = wrap(x, i.goals[r.id] || "", M + 700, y0, 210, 24);
    const basis = r.range ? r.range : /mm/.test(r.value) ? "mm: " + i.scaleLine : "angle or ratio, no scale needed";
    const yd = wrap(x, basis, M + 930, y0, W - M - 930 - 4, 24);
    y = Math.max(ya, yb, yc, yd) - 8;
    x.fillStyle = "#e2e8f0"; x.fillRect(M, y, W - 2 * M, 1);
  }
  if (!usable.length) { x.font = "22px sans-serif"; x.fillStyle = SUB; x.fillText("No measurement was reliable on this photo.", M, y + 20); y += 40; }
  y += 14;
  x.font = "19px sans-serif"; x.fillStyle = SUB;
  x.fillText("Dot: green inside the goal, amber borderline, red outside. Goals are teaching norms, not diagnoses.", M, y + 14); y += 54;

  const d = i.design3;
  if (d && d.traced.length) {
    head("Teeth as traced (upper, photo-based)");
    x.font = "bold 20px sans-serif"; x.fillStyle = SUB;
    x.fillText("Tooth", M, y); x.fillText("Width (est.)", M + 330, y); x.fillText(widthTitle(i.resolved), M + 560, y); x.fillText("W/H", M + 840, y); x.fillText("Axis tilt", M + 1020, y); y += 12;
    // The column header carries why the column says what it says, so a reader of the column sees it without hunting the page.
    x.font = "18px sans-serif"; y = wrap(x, widthNote(i.resolved, i.calibrated, widthWithheldOf(i.resolved, d)), M, y + 22, W - 2 * M, 22);
    // A refused tooth is not drawn as a finding here either: its width, W/H and tilt cells are blank, not caveated.
    // The refusal comes from the one resolved object this report already reads, never recomputed here.
    const refusedSet = new Set<number>([...(i.resolved?.unverified ?? []), ...(i.resolved?.notDetected ?? [])]);
    const withheldSet = widthWithheldOf(i.resolved, d);
    // A tooth whose axis could not be read says why underneath the table, with the spread kept. The number slot holds
    // the word; the reason and the degrees live here.
    const axisNotes: string[] = [];
    for (const t of d.traced) {
      y += 30;
      x.font = "22px sans-serif"; x.fillStyle = INK;
      x.fillText(`${t.fdi} ${t.name.toLowerCase()}`, M, y);
      // Blank, not caveated: the tooth is named in the line below the table, and every numeric cell stays empty for a tooth
      // whose outline was refused, including the assumed mm column, which is a width and needs the same outline.
      const cells = toothRowCells(i.resolved, t, i.calibrated, refusedSet, withheldSet, !d.gumShown);
      // The estimated-width column is a number too: a tooth whose width is withheld prints neither it nor the share.
      if (cells.width !== null && !withheldSet.has(t.fdi)) {
        // The same rule as the page's table: mm only from the caliper anchor, pixels otherwise. wMm is millimetres by
        // construction, so the pixel figure is the traced width it was built from.
        x.fillText(i.calibrated ? `${t.wMm.toFixed(1)} mm (caliper calibrated)` : `${Math.round(t.wMm / d.mmPerPx)} px`, M + 330, y);
        x.fillText(cells.width, M + 560, y);
        x.fillText(cells.wh ?? "not measured", M + 840, y);
        x.fillText(cells.axis === null ? "unclear" : cells.axis, M + 1020, y);
      }
      if (cells.axisNote) axisNotes.push(`${t.fdi}: ${cells.axisNote}`);
    }
    for (const note of axisNotes) {
      y += 26; x.font = "18px sans-serif"; x.fillStyle = SUB;
      y = wrap(x, note, M, y, W - 2 * M, 22);
    }
    for (const line of noMeasurementLines(d, i.resolved)) {
      y += 32; x.font = "bold 20px sans-serif"; x.fillStyle = "#b91c1c";
      y = wrap(x, line, M, y, W - 2 * M, 26);
    }
    y += 36; x.font = "19px sans-serif"; x.fillStyle = SUB;
    y = wrap(x, `${widthNote(i.resolved, i.calibrated, withheldSet)}The design on the page may use idealized widths; this table lists the widths measured from the segmented regions of the photo. Widths are the widest horizontal extent of the segmented region for each tooth, scaled by the photo scale (${i.scaleLine}); they are not measured between two placed landmarks, so the table does not say at which row each width was taken. Widths of the side teeth read narrow in a frontal photograph because the arch curves away from the camera; they are not corrected for it. ${i.calibrated ? "The mm column is a measurement against the caliper width you entered, and it names that anchor." : "The width column is in PIXELS: no caliper was entered, so the frame has no millimetre anchor, and the 8.5 mm central is a design assumption rather than a measurement of this photo. Width vs central needs no scale and does not depend on that assumption."} W/H is shown only where a crown height was measured; reference band 0.5 to 1.15 is our own plausibility range, 0.75 to 0.80 is a teaching norm for frontal photos (perceived width over height, about 0.79 in one photo study); caliper studies on casts report higher ratios (about 0.87 to 0.92), so treat it as a guide, not a fault line. Axis tilt: the long axis of each traced outline against the facial-midline direction, after roll correction; three independent readings of the same outline (its shape moments, the line from its centre to its biting edge, and a fit of its two side borders) must agree within 12 degrees, otherwise the cell reads unclear rather than a number; a tooth under 10 px across is not read at all. + means the biting edge leans toward the image right.`, M, y, W - 2 * M, 26);
    y += 24;
  }

  if (d) {
    head("What each part of the outline is based on");
    x.font = "22px sans-serif"; x.fillStyle = INK;
    const b = d.basis;
    const nOut = d.traced.length + d.extra.length;
    const lines = [
      `Tooth outlines: each thin outline is the outline of one tooth detected in the photo (smoothed, small contact gaps closed, drawn 3% larger). ${nOut} upper ${nOut === 1 ? "tooth was" : "teeth were"} outlined (${d.extra.length ? `${d.traced.length} of the front six plus ${d.extra.length} further ${d.extra.length === 1 ? "tooth" : "teeth"}` : "the front six"}). A further tooth the finder returns next to the row (a premolar at the edge of the picture) is drawn and counted when its size and position fit the row; a contour that does not (a fold of lip, a cheek, a shadow) is not drawn and not counted. A tooth that was not detected has no outline; none is drawn from a template.`,
      `Midline: ${b.midline}`,
      `Incisal curve: ${d.incBasis}`,
      `Horizontal line: ${b.plane}`,
      `Widths in the table: the widest horizontal extent of each tooth's segmented region, scaled by the photo scale; not a measurement between two placed landmarks, so the table does not say at which row each width was taken. The outline is an estimate, not a measurement of the tooth.`,
      d.gumShown ? "Gum line: gum margin found on at least 4 teeth." : "Gum line: not found on enough teeth, so no gum line is drawn and no crown-height change is suggested.",
    ];
    for (const t of lines) y = wrap(x, "• " + t, M, y, W - 2 * M, 30);
    y += 20;
  }

  // everything the table did not print, refusals and classes alike, so nothing is dropped between the count and the list
  const bad = split.refused;
  head("Could not be measured or not reliable");
  x.font = "22px sans-serif"; x.fillStyle = INK;
  const items: string[] = [];
  for (const r of bad) items.push(`${r.label}${r.unreliable ? " (not reliable)" : " (not measured)"}`);
  for (const t of withheldItems(d)) items.push(t);
  if (d && !d.gumShown) items.push("gum line (not visible on enough teeth)");
  for (const f of i.flags) items.push(f);
  // Two blanket sentences stood here, and the worse one printed on the clean branch: "Everything the tool attempts was
  // measured" is false on a page carrying a goals column of teaching norms, an assumed-mm column and a table that withholds
  // teeth. What is true is narrower and checkable: what was refused, and what the Goal column is.
  const goalLine = "The Goal column is a teaching norm, not this patient's result.";
  y = wrap(
    x,
    items.length
      ? "Not shown because the evidence was too weak: " + items.join("; ") + ". " + goalLine
      : "No check on this page was refused: every row in the table above was measured on this photo. " + goalLine,
    M, y, W - 2 * M, 30,
  );
  // The numbers behind a refused slot belong in the full-details view, not in the band: the band names the position and the
  // clinical consequence, and here the pixels, the shares and the thresholds print with their denominators for a reader who
  // wants the mechanism. Same fields, one sentence each, so the two cannot disagree about which slot or which number.
  for (const s2 of withheldSentences(d)) y = wrap(x, s2, M, y, W - 2 * M, 30);
  if (!i.compact) for (const s2 of unresolvedSentences(d)) y = wrap(x, s2, M, y, W - 2 * M, 26);
  y += 20;

  head("Capture and consistency");
  x.font = "22px sans-serif"; x.fillStyle = INK;
  y = wrap(x, i.captureLine, M, y, W - 2 * M, 30);
  if (i.resolutionLine) y = wrap(x, i.resolutionLine, M, y, W - 2 * M, 26);
  for (const r of i.rows.filter((r) => /^(agree|frames|phone-tilt)$/.test(r.id))) y = wrap(x, `${r.label}: ${r.value}`, M, y, W - 2 * M, 30);
  y += 30;

  x.fillStyle = SUB; x.font = "19px sans-serif";
  y = wrap(x, `Software preview, for dentist review. One 2D photo: the design is an idealized proposal, not a diagnosis. ${i.consentRecorded ? "Patient consent recorded in the case." : ""}`, M, y, W - 2 * M, 26);
  y += 30;

  const out = document.createElement("canvas");
  out.width = W; out.height = Math.max(1000, Math.ceil(y));
  out.getContext("2d")!.drawImage(c, 0, 0);
  return out;
}

/**
 * Which rows this page measured and which it did not. One function, because the table, the heading's count and the footer's
 * list were three separate filters over the same rows, and they disagreed: a row whose value is a refusal or a class was
 * counted under a heading that says Measured and never named in the list of what was not. Everything that is not a
 * measurement is named there now, so a refusal cannot fall off the page by being uncounted.
 */
export function reportRowSplit(i: DentistReportInput): { measured: ScreenFinding[]; refused: ScreenFinding[] } {
  // these ids are capture and consistency lines, not measurements of the smile, and they print in their own section
  const notMeasurements = /^(agree|frames|phone-tilt|teeth-found|fdi-inventory)$/;
  const measured: ScreenFinding[] = [];
  const refused: ScreenFinding[] = [];
  for (const r of i.rows) {
    if (notMeasurements.test(r.id)) continue;
    if (!r.unreliable && isMeasuredValue(r.value)) measured.push(r);
    else refused.push(r);
  }
  return { measured, refused };
}

/**
 * The six cards: id, the label the card prints, and the reference the number is read against when the row's own label names
 * none. The reference is not decoration. "Incisal plane cant, 3.3 degrees" is a number a dentist can neither act on nor
 * check; "against the eye line" is what makes it one, and dropping it is the same defect the panel's caption had.
 */
const KEY: Array<[string, string, string]> = [
  ["midline", "Dental midline", "facial midline"],
  ["midline-angle", "Midline tilt", "facial midline"],
  ["incisal-plane", "Incisal plane cant", "image horizontal"],
  ["smile-arc", "Smile arc", "lower lip curve"],
  ["gum-show", "Gum show", "upper lip edge"],
  ["incisal-asym", "Central edge height", "the other central edge"],
];

/**
 * The reference a card prints. The row's own label wins when it names one, because the same metric is read against different
 * things on different photos: the cant is "Incisal plane cant vs eye line" when the eye line was found and "Incisal plane vs
 * image horizontal" when it was not, so a fixed string per metric would print the wrong axis on half the cases. The declared
 * reference is the fallback for the metrics whose label names none.
 */
export const shortRef = (label: string, fallback: string) => {
  const m = /\bvs\.?\s+(.+)$/i.exec(label);
  return (m ? m[1].replace(/\s*\(.*$/, "") : fallback).trim();
};

/**
 * The value as the card prints it. The parenthesis stays: on a cant it says which side sits lower and on a central edge it
 * says which edge, so stripping everything from the first bracket left the card with a number that had lost its side. It is
 * shortened, never cut away.
 */
export const shortVal = (v: string) => {
  // two rows write the side with the word "side" and one without, and both mean the same thing on a card
  const t = v
    .replace(/\s*\(patient's (left|right)(?: side)? lower\)/i, " ($1 lower)")
    .replace(/ of a central width of crown/, " of a central width");
  // A card holds a number, not a paragraph, and no value in this report ends in an ellipsis: a number that trails off is
  // worse than a short true one. A parenthetical that fits is kept, because on a cant it says which side sits lower; one
  // that does not fit is dropped whole and the full sentence stays in the full view.
  const open = t.indexOf("(");
  if (open > 0 && t.endsWith(")")) {
    const inner = t.slice(open + 1, -1);
    if (inner.length <= 40) return (t.slice(0, open).trimEnd() + " (" + inner + ")").slice(0, 96);
    return t.slice(0, open).trim();
  }
  return t.slice(0, 96);
};

/**
 * Whether a row's value is a measurement. A value that prints no number is a refusal ("not verified", "not measured") or a
 * class ("consonant"), and the footer already names both as not measured; counting them under a heading that says Measured
 * is one document telling a dentist two different things about the same row.
 */
export const isMeasuredValue = (v: string) => {
  const t = v.trim();
  if (/^(not measured|n\/a|not reliable|not shown|not verified|not found|not read|no reference)$/i.test(t)) return false;
  return /\d/.test(t);
};

/**
 * The dashed-outline note, as a pure function, for the reason compareHomologousPairs is one: it used to sit inside the canvas
 * draw and recompute both central widths with no refusal check, so a refused central still produced a percentage the table
 * beside it had just withheld. With either central refused there is no pair to compare, so there is no note and no number.
 */
export function dashedOutlineNote(
  traced: { fdi: number; wMm: number }[],
  refused: Set<number> | number[],
  opts?: { ratio?: number },
): string | null {
  const bad = refused instanceof Set ? refused : new Set(refused);
  if (bad.has(11) || bad.has(21)) return null;
  const c11 = traced.find((t) => t.fdi === 11), c21 = traced.find((t) => t.fdi === 21);
  if (!c11 || !c21) return null;
  const wide = Math.max(c11.wMm, c21.wMm), narrow = Math.min(c11.wMm, c21.wMm);
  if (!(narrow > 0) || wide / narrow <= (opts?.ratio ?? 1.15)) return null;
  const who = c11.wMm > c21.wMm ? "11" : "21";
  return `Dashed outline: ${who} is drawn dashed because it reads ${Math.round((wide / narrow - 1) * 100)}% wider than the other central. One of the two is probably merged with its neighbour or clipped at its distal edge, so check it in Trace before using either width.`;
}

/**
 * The cards the compact view prints: label, value, dot colour, and the reference the number is read against. Exported so a
 * check can assert that every card carries a reference and that the reference never shares pixels with the value.
 */
export function compactCards(i: DentistReportInput): Array<[string, string, string, string]> {
  const cards: Array<[string, string, string, string]> = [];
  for (const [id, lab, ref] of KEY) {
    const r = i.rows.find((q) => q.id === id);
    if (r && !r.unreliable && r.value !== "n/a") cards.push([lab, shortVal(r.value), DOT[r.level], shortRef(r.label, ref)]);
  }
  return cards;
}

/**
 * The card layout, measured rather than assumed. The value is set in bold at 24px and wraps, and the reference sits under it:
 * with a fixed card height a value that wrapped to a third line landed on the reference, which is the same defect as the
 * panel's caption over the photograph, one card smaller. So the height is computed from the wrapped value, and the draw and
 * any check read the same numbers.
 */
export const CARD = { labelPx: 20, valuePx: 24, valueLh: 28, refPx: 19, padTop: 32, gap: 10, padBottom: 14 };

export type CardBox = {
  x: number; y: number; w: number; h: number;
  label: string; value: string; ref: string; level: string;
  valueLines: string[];
  /** the baseline of the reference line: every value line ends above it, and that is what the check asserts */
  refY: number;
};

export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

export function cardBoxes(
  ctx: CanvasRenderingContext2D,
  cards: Array<[string, string, string, string]>,
  opts: { width?: number; gap?: number } = {},
): CardBox[] {
  const total = opts.width ?? W - 2 * M;
  const gap = opts.gap ?? 24;
  const cw = (total - gap * 2) / 3;
  const shown = cards.slice(0, 6);
  const boxes: CardBox[] = [];
  ctx.save();
  ctx.font = `bold ${CARD.valuePx}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  for (const [label, value, level, ref] of shown) {
    const valueLines = wrapLines(ctx, value, cw - 36);
    const h = CARD.padTop + valueLines.length * CARD.valueLh + CARD.gap + CARD.refPx + CARD.padBottom;
    boxes.push({ x: 0, y: 0, w: cw, h, label, value, ref, level, valueLines, refY: h - CARD.padBottom });
  }
  ctx.restore();
  return boxes;
}

/** Default view: the design image large, up to six key numbers, a small tooth table. Failed or unreliable checks are not listed here. */
function renderCompact(i: DentistReportInput): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W; c.height = 3000;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, c.height);
  x.fillStyle = "#0b1220"; x.fillRect(0, 0, W, 100);
  x.fillStyle = "#fff"; x.font = "bold 38px sans-serif"; x.fillText("Smile design", M, 54);
  x.font = "22px sans-serif"; x.fillStyle = "#67e8f9";
  x.fillText([i.date, i.caseId ? "Case " + i.caseId : ""].filter(Boolean).join("   |   "), M, 86);
  let y = 124;
  const iw = W - 2 * M, ih = Math.round(Math.min(760, iw * Math.min(i.design.height / i.design.width, 0.7)));
  fit(x, i.design, M, y, iw, ih); y += ih + 36;

  const cards = compactCards(i);
  const boxes = cardBoxes(x, cards);
  const cw = boxes.length ? boxes[0].w : (W - 2 * M - 48) / 3;
  // each row of cards is as tall as its tallest card, so a value that wraps to three lines pushes the reference down instead
  // of landing on it
  for (let k = 0; k < boxes.length; k += 3) {
    const row = boxes.slice(k, k + 3);
    const h = Math.max(...row.map((b) => b.h));
    row.forEach((b, j) => {
      const cx = M + j * (cw + 24), cy = y;
      x.fillStyle = "#f1f5f9"; x.fillRect(cx, cy, cw, h);
      x.fillStyle = b.level; x.fillRect(cx, cy, 8, h);
      x.fillStyle = SUB; x.font = `${CARD.labelPx}px sans-serif`; x.fillText(b.label, cx + 22, cy + CARD.padTop);
      x.fillStyle = INK; x.font = `bold ${CARD.valuePx}px sans-serif`;
      b.valueLines.forEach((line, i) => x.fillText(line, cx + 22, cy + CARD.padTop + 36 + i * CARD.valueLh));
      // the reference the number is read against, on a line of its own: a cant with no axis is a number a dentist cannot use
      x.fillStyle = SUB; x.font = `${CARD.refPx}px sans-serif`;
      x.fillText("against " + b.ref, cx + 22, cy + h - CARD.padBottom);
    });
    y += h + 16;
  }
  y += 4;

  const d = i.design3;
  if (d && d.traced.length) {
    x.fillStyle = SUB; x.font = "bold 20px sans-serif";
    x.fillText("Tooth", M, y); x.fillText(widthTitle(i.resolved), M + 300, y); x.fillText("W/H", M + 640, y); x.fillText("Axis tilt", M + 820, y); y += 10;
    x.font = "18px sans-serif"; y = wrap(x, widthNote(i.resolved, i.calibrated, widthWithheldOf(i.resolved, d)), M, y + 20, W - 2 * M, 22);
    // The one-page card prints no number for a refused tooth either: the three cells stay empty and the line under the
    // table names the teeth. The refusal is read from the resolved object this report already carries.
    const refusedCard = new Set<number>([...(i.resolved?.unverified ?? []), ...(i.resolved?.notDetected ?? [])]);
    const withheldCard = widthWithheldOf(i.resolved, d);
    const widthReasons: string[] = [];
    for (const t of d.traced) {
      y += 32; x.font = "22px sans-serif"; x.fillStyle = INK;
      x.fillText(`${t.fdi} ${t.name.toLowerCase()}`, M, y);
      const cells = toothRowCells(i.resolved, t, i.calibrated, refusedCard, withheldCard, !d.gumShown);
      // A bare "-" reads as "no value"; every blank now says why, so the card never withholds a number silently. A refused
      // tooth prints nothing at all in the three cells, which is what the note under the table says.
      // A withheld width prints the state's word here and its reason under the table: the sentence does not fit the column,
      // and set in the column it ran across the W/H cell.
      const wc = widthCellForColumn(cells.width);
      if (wc.reason) widthReasons.push(`Tooth ${t.fdi}, ${wc.reason}.`);
      if (wc.cell !== null) x.fillText(wc.cell, M + 300, y);
      if (cells.wh !== null) x.fillText(cells.wh, M + 640, y);
      if (cells.axis !== null) x.fillText(cells.axis, M + 820, y);
    }
    for (const line of widthReasons) {
      y += 30; x.font = "bold 20px sans-serif"; x.fillStyle = "#b91c1c";
      y = wrap(x, line, M, y, W - 2 * M, 26);
    }
    y += 30;
    for (const line of noMeasurementLines(d, i.resolved)) {
      x.font = "bold 20px sans-serif"; x.fillStyle = "#b91c1c";
      y = wrap(x, line, M, y, W - 2 * M, 26);
      y += 16;
    }
    // A one-page card that lists four teeth where six were found reads as a finder that missed two. The clinical entry for
    // each position that could not be named prints here, in the same words the full report's list uses; the pixels, the
    // shares and the thresholds stay in the full-details view, where a reader who wants the mechanism goes.
    const notNamed = withheldItems(d).filter((s2) => /no tooth named/.test(s2));
    if (notNamed.length) {
      x.font = "bold 20px sans-serif"; x.fillStyle = "#b91c1c";
      const slots = (d.unresolved ?? []).length;
      y = wrap(x, `Could not be named: ${notNamed.map((s2) => s2.replace(/^no tooth named at /, "")).join("; ")}. No width, height or axis tilt is printed for ${slots === 1 ? "it" : "them"}.`, M, y, W - 2 * M, 26);
      y += 16;
    }
    // An outline is drawn dashed when we do not trust it. The card used to leave the reader to guess why, so it says it:
    // one central reading much wider than the other means one of the two masks is probably merged with a neighbour or
    // clipped at its distal edge, and the wider of the two is the one drawn dashed.
    // Homologous teeth should not differ by more than the capture explains. The 20% is a working threshold we set, pending the
    // repeatability study of this tool's own reads: it is not a figure derived from a measured error, and the report prints no
    // error band anywhere.
    {
      // Only verified pairs are compared, and that rule now lives in one testable function rather than in this draw call.
      const { wide, refusedPairs } = compareHomologousPairs(d.traced, refusedCard);
      if (wide.length) {
        x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif";
        y = wrap(x, `Left and right do not match: ${wide.join("; ")}. That is past the 20% working threshold this tool applies to a pair, which we set pending the repeatability study: check both outlines in Trace before using either width.`, M, y + 6, W - 2 * M, 26);
      }
      if (refusedPairs.length) {
        x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif";
        y = wrap(x, `No left-right comparison for ${refusedPairs.join(", ")}: the outline of at least one side was not verified, so no width difference is computed there.`, M, y + 6, W - 2 * M, 26);
      }
    }
    // The dashed note reads the same two widths the table prints, so it reads the same refusals: with one central refused the
    // note is null and no percentage is computed for a pair the table has just withheld.
    const note = dashedOutlineNote(d.traced, refusedCard);
    if (note) {
      x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif";
      y = wrap(x, note, M, y + 6, W - 2 * M, 26);
    }
  }
  if (/Focus reading is low/.test(i.captureLine)) { x.fillStyle = "#b45309"; x.font = "bold 20px sans-serif"; y = wrap(x, "Soft photo: focus reading was low. The outlines may sit loosely, and the widths, W/H and axis tilt above are low confidence: treat them as a rough read, not a measurement. A sharper capture would help.", M, y + 6, W - 2 * M, 26); }
  x.fillStyle = SUB; x.font = "19px sans-serif";
  y = wrap(x, `Software preview for dentist review, not a diagnosis.${footerSizeClause(i.resolved, i.calibrated)} Tap "Full details" for every measure and note.`, M, y + 20, W - 2 * M, 26) + 20;
  const out = document.createElement("canvas");
  out.width = W; out.height = Math.ceil(y);
  out.getContext("2d")!.drawImage(c, 0, 0);
  return out;
}
