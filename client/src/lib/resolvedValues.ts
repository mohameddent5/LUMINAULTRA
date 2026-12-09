// One data path for everything the report shows. The dialog, the PDF and Share each render this object; none of them decides a
// withholding rule for itself. The rules are the table in docs/value-dependencies.md: a value is withheld when any input it
// depends on is unverified, and the two kinds of blank are different codes.
import { IDENTITY_IOU_FLOOR, toothIdentity, type ContactExport } from "./contactExport";
import { noOutlineReason } from "./noOutlineReason";
import type { Pt } from "./contacts";

export type WithheldCode = "unverified" | "not_detected" | "no_contour" | "no_detection" | "no_traced_height";
export type ReferenceKind = "central_average" | "smile_width_fallback";
export type Resolved<T> = { value: T } | { withheld: WithheldCode; reason: string };

/**
 * A tooth whose boundary was never identified, in the two states that must never be one code:
 *   "no_contour"   a detection box exists and the outline did not trace: the finder found something and no measurement exists
 *   "no_detection" no box exists at all: this slot is not a detection, so nothing there was verified and nothing was refused
 * It is NOT a withheld identity. A withheld identity means a contour was found and did not pass the identity check; these
 * two mean no contour was ever found, so there was nothing to identify. Carrying them as `withheld` made every surface that
 * groups by the code print a detected-but-unmeasured tooth as "not verified" and then name it a second time beside the
 * count, which is the defect this shape removes. The sentence is the only thing that distinguishes the two states, and the
 * code is carried separately so a surface that wants to group them has to say which of the two it means.
 */
export type NotMeasuredCode = "no_contour" | "no_detection";
export type ToothIdentity = Resolved<{ iou: number }> | { notMeasured: NotMeasuredCode; reason: string };

export type ToothInput = { fdi: number; real?: Pt[]; /** the identity gate refused this position: a contour was found there and not identified as this tooth, which outranks "no contour" - a name was refused, and that is the fact the dentist has to see */ gateRefused?: string; /** whether a detection box existed for this slot, carried beside the outline from the design tooth so the missing-outline sentence names the state instead of a cause */ boxed?: boolean; poly?: Pt[]; /** the proposal's ratio against the app's anchor */ widthRel?: number; /** the traced width in millimetres, the measured column */ wMm?: number; wh?: number; tiltDeg?: number };

export type ResolvedTooth = {
  fdi: number;
  identity: ToothIdentity;
  /** the PROPOSAL's width ratio (widthRel): what the drawn outline is, not what the traced tooth measures */
  widthPct: Resolved<number>;
  /** the MEASURED width ratio (traced millimetres over the reference's own denominator): what the PDF's width column prints */
  widthPctMeasured: Resolved<number>;
  wh: Resolved<number>;
  tiltDeg: Resolved<number>;
};

export type ResolvedValues = {
  teeth: ResolvedTooth[];
  unverified: number[];
  notDetected: number[];
  /** The message the screen, the PDF and Share all print instead of a value. Empty when nothing is withheld. */
  namedMessage: string;
  widthColumnWithheld: boolean;
  /** The width reference the identity check selected, with its code, its inputs and its footer wording. */
  reference: ResolvedReference;
  identitySpread: IdentitySpread;
  /** the measured denominator every width ratio is taken against, and which reference supplied it */
  widthDenominatorMm: Resolved<{ mm: number; from: ReferenceState; n: number }>;
  centralDisagreement: CentralDisagreement;
  /** The geometry's own width basis string, kept for provenance only. The footer prints `reference.label`, not this. */
  widthBasis: string;
  contacts: ContactExport["contacts"];
  pitch: Resolved<{ px: number; basis: string }>;
  symmetry: Resolved<never> | { replaced: true; reason: string };
  cant: Resolved<number>;
  edgeHeightPct: Resolved<number>;
};

const CENTRALS = [11, 21];
const MIN_SURVIVING_CONTACTS = 3;

/** The reference rule and its three outcomes, written in docs/value-dependencies.md before this code. */
export type ReferenceState = ReferenceKind | "widths_refused";

/** The three outcomes, their codes and their footer wording. One table: export, PDF footer and dialog all read it. */
export const REFERENCE_WORDING: Record<ReferenceState, string> = {
  central_average: "Widths relative to the average of 11 and 21",
  smile_width_fallback: "Widths relative to total smile width (fallback) - not comparable with other photos",
  widths_refused: "No widths: the width reference could not be established",
};

export type ResolvedReference = {
  state: ReferenceState;
  /** the code that goes into the export, the PDF footer and the dialog: the state's own name */
  code: ReferenceState;
  /** the teeth every width on the page depends on under this state */
  dependsOn: number[];
  label: string;
  /** no width prints anywhere */
  withheld: boolean;
  /** every tooth whose identity failure moved the state */
  failed: number[];
  reason: string;
  /** true only for the two states that print widths */
  comparable: boolean;
  /** the design geometry was anchored on the other reference, so the page would draw on one and report against the other */
  mismatch: boolean;
  mismatchCode: "reference_mismatch" | null;
};

/**
 * Identity decides the reference, not the 0.85u-1.2u band. Three outcomes, and the third is a refusal rather than a quiet
 * default:
 *  - both centrals verify: the central average, and every width depends on 11 and 21;
 *  - a central fails and both outermost teeth verify: the smile-width fallback, labelled and not comparable with other photos;
 *  - a central fails and an end tooth fails: no widths anywhere, and the reason names every tooth that failed.
 */
/** The refusal sentence names the check, not a verdict on the tooth, and agrees with itself for one tooth or for several. */
const unconfirmed = (fdis: number[]) =>
  fdis.length === 1
    ? `the outline for ${fdis[0]} could not be confirmed as that tooth`
    : `the outlines for ${fdis.join(" and ")} could not be confirmed as those teeth`;

/**
 * WHICH WIDTHS THE DENOMINATOR USED, WHEN ONE OF THEM IS NOT PRINTED.
 *
 * The caption said "Denominator: the mean of the two traced centrals, 2 teeth" while the 21 row on the same page read
 * "withheld". A reader who tries to check 11's percentage by hand cannot: the average it is divided by includes a width the
 * page will not print. The ratio is not wrong - the traced width exists and the row is withheld for its own reason - but the
 * caption has to say which widths it used, so the arithmetic is stated rather than implied.
 */
export function denominatorWithheldNote(dependsOn: number[], withheld: Set<number> | number[] | Map<number, unknown>): string {
  const has = (f: number) => (Array.isArray(withheld) ? withheld.includes(f) : withheld.has(f));
  const hidden = (dependsOn ?? []).filter(has);
  if (!hidden.length) return "";
  const list = hidden.length === 1 ? `${hidden[0]}` : `${hidden.slice(0, -1).join(", ")} and ${hidden[hidden.length - 1]}`;
  return ` The width of ${list} is not printed on this page, so the ratio is taken against a traced width the page withholds: it cannot be checked by hand from the columns.`;
}

/** The same sentence in Arabic, so a page in Arabic does not drop the disclosure the English page carries. */
export function arabicDenominatorNote(dependsOn: number[], withheld: Set<number> | number[] | Map<number, unknown>): string {
  const has = (f: number) => (Array.isArray(withheld) ? withheld.includes(f) : withheld.has(f));
  const hidden = (dependsOn ?? []).filter(has);
  if (!hidden.length) return "";
  return ` عرض ${hidden.join(" و")} غير مطبوع على هذه الصفحة، فالنسبة مأخوذة من عرض متتبَّع لا تطبعه الصفحة: لا يمكن التحقق منها يدويًا من الأعمدة.`;
}

export function resolveReference(input: {
  verified: (fdi: number) => boolean;
  outermost: [number, number];
  designAnchor?: ReferenceKind;
}): ResolvedReference {
  const centralFails = CENTRALS.filter((f) => !input.verified(f));
  const endFails = input.outermost.filter((f) => !input.verified(f));
  const failed = Array.from(new Set([...centralFails, ...endFails])).sort((a, b) => a - b);
  let state: ReferenceState, dependsOn: number[], reason: string;
  if (!centralFails.length) {
    state = "central_average";
    dependsOn = [...CENTRALS];
    reason = "";
  } else if (!endFails.length) {
    state = "smile_width_fallback";
    dependsOn = [...input.outermost];
    reason = `${unconfirmed(centralFails)}, so the widths are relative to the two end teeth, ${input.outermost.join(" and ")}`;
  } else {
    state = "widths_refused";
    dependsOn = Array.from(new Set([...CENTRALS, ...input.outermost]));
    reason = `no widths: ${unconfirmed(failed)}, so neither the central average nor the smile-width fallback is available`;
  }
  const mismatch = state !== "widths_refused" && input.designAnchor !== undefined && input.designAnchor !== state;
  return {
    state,
    code: state,
    dependsOn,
    label: REFERENCE_WORDING[state],
    withheld: state === "widths_refused",
    failed,
    reason,
    comparable: state !== "widths_refused",
    mismatch,
    mismatchCode: mismatch ? "reference_mismatch" : null,
  };
}

export type ReferenceComparison =
  | { ok: true }
  | { ok: false; code: "mixed_reference_pair" | "reference_withheld"; reason: string };

/** Two documents on different references are not comparable, and the scorer refuses the pair rather than scoring it. */
export function compareReferences(a: ResolvedReference, b: ResolvedReference): ReferenceComparison {
  if (a.withheld || b.withheld)
    return { ok: false, code: "reference_withheld", reason: "a document whose widths are refused has no widths to compare" };
  if (a.state !== b.state)
    return { ok: false, code: "mixed_reference_pair", reason: `one document reports against the ${a.state} and the other against the ${b.state}; the two are different denominators and are not comparable` };
  return { ok: true };
}

/**
 * Identity is not accuracy: the 0.35 floor says "this is the right tooth", not "this outline is the right width". The measured
 * spread is reported so the export carries the numbers the decision was made on, and no stricter bar is invented here.
 */
export type IdentitySpread = { n: number; min: number; max: number } | null;

/**
 * The 11 against 21 disagreement, measured and never gated: real centrals differ a little. `levelPct` is null until a level is
 * derived from the fixtures, so `warned` is null ("not evaluated") rather than false ("clear").
 */
export type CentralDisagreement = { pctDiff: number | null; levelPct: number | null; warned: boolean | null; note: string };

const unverifiedReason = (fdi: number, iou: number) =>
  `tooth ${fdi} unverified: its traced outline overlaps the crown it is named for by ${iou.toFixed(2)}, under the ${IDENTITY_IOU_FLOOR} floor, so its outline does not match the proposal`;
const missingReason = (fdi: number, boxed?: boolean) => noOutlineReason(fdi, boxed === true);

export function resolveValues(input: {
  teeth: ToothInput[];
  /** Optional provenance only: the footer prints `reference.label`. */
  widthBasis?: string;
  /** Which reference the design geometry was anchored on (autoDesign's `basis.width`), so a page that would draw on one
   *  reference and report against the other carries `reference_mismatch` instead of disagreeing with itself silently. */
  designAnchor?: ReferenceKind;
  /** The two outermost teeth the smile-width fallback depends on. Derived from the design set when not given. */
  outermost?: [number, number];
  /** The traced smile width in millimetres, which is the fallback's denominator. Without it the fallback prints no measured ratio. */
  smileWidthMm?: number;
  /** the contact document; when absent the pitch is withheld and says no contacts were supplied rather than reading zero */
  doc?: Pick<ContactExport, "contacts" | "pitch">;
  cantDeg?: number;
  edgeHeightPct?: number;
}): ResolvedValues {
  // Identity is computed in one place, the same function the export uses, so a tooth cannot pass in the PDF and fail in the export.
  const iouByTooth = toothIdentity({ teeth: input.teeth });
  const ids = new Map<number, { iou: number; missing: boolean }>();
  for (const t of input.teeth) ids.set(t.fdi, { iou: iouByTooth.get(t.fdi) ?? 0, missing: !t.real || t.real.length < 3 });
  const unverified: number[] = [];
  const notDetected: number[] = [];
  const boxedByFdi = new Map(input.teeth.map((t) => [t.fdi, t.boxed === true]));
  for (const [fdi, v] of Array.from(ids.entries())) {
    // "not detected" is a claim about the finder, so it is only true where there is no box. A boxed tooth whose contour did
    // not trace is a detected tooth with no measurement, which is "unverified", and the two were the same code before this.
    // The list keeps its old shape: a missing contour is `notDetected` here (it is the list every "nothing to fit" caller
    // reads), while the tooth's own identity code below distinguishes a box with no contour from a slot with no box.
    if (v.missing) notDetected.push(fdi);
    else if (v.iou < IDENTITY_IOU_FLOOR) unverified.push(fdi);
  }
  unverified.sort((a, b) => a - b);
  notDetected.sort((a, b) => a - b);
  const bad = new Set([...unverified, ...notDetected]);
  const verified = (fdi: number) => ids.has(fdi) && !bad.has(fdi);

  // FDI runs outward from the midline, so the outermost tooth on each side of the arch is the HIGHEST number in that quadrant:
  // 13 rather than 11 on the right, 23 on the left.
  const spanTeeth = input.teeth.filter((t) => t.widthRel !== undefined && [1, 2, 3].includes(t.fdi % 10));
  const side = (lo: boolean) => {
    const q = (spanTeeth.length ? spanTeeth : input.teeth).filter((t) => lo === t.fdi < 20);
    return q.length ? Math.max(...q.map((t) => t.fdi)) : NaN;
  };
  const derived: [number, number] = [side(true), side(false)];
  const outermost: [number, number] =
    input.outermost ?? (Number.isFinite(derived[0]) && Number.isFinite(derived[1]) ? derived : ([...CENTRALS] as [number, number]));
  const reference = resolveReference({ verified, outermost, designAnchor: input.designAnchor });

  const wMmOf = (fdi: number) => input.teeth.find((t) => t.fdi === fdi)?.wMm;
  let denomMm: number | null = null;
  let denomN = 0;
  if (reference.state === "central_average") {
    const a = wMmOf(11), b = wMmOf(21);
    if (a !== undefined && b !== undefined) { denomMm = (a + b) / 2; denomN = 2; }
  } else if (reference.state === "smile_width_fallback") {
    if (input.smileWidthMm !== undefined) { denomMm = input.smileWidthMm; denomN = outermost.length; }
  }
  const widthDenominatorMm: Resolved<{ mm: number; from: ReferenceState; n: number }> = reference.withheld
    ? { withheld: "unverified", reason: reference.reason }
    : denomMm === null
      ? {
          withheld: "unverified",
          // Written for the dentist who reads it: the document prints this sentence after "No widths: ", so it names the missing
          // measurement in words, not the resolver's own state code (`central_average` / `smile_width_fallback`).
          reason:
            reference.state === "central_average"
              ? "11 and 21 were not both measured, so there is no width in millimetres to compare a width against"
              : "the total smile width has no value in millimetres, so there is nothing to compare a width against",
        }
      : { value: { mm: denomMm, from: reference.state, n: denomN } };

  const teeth: ResolvedTooth[] = input.teeth
    .slice()
    .sort((a, b) => a.fdi - b.fdi)
    .map((t) => {
      const v = ids.get(t.fdi) as { iou: number; missing: boolean };
      // A missing contour is its own state, not "not detected" (which is a claim about the finder and is false where a box
      // exists) and not "unverified" (which means a contour was found and failed identity). The sentence beside it already
      // says which of the two cases it is; this code is what lets every surface group them without re-reading the words.
      const missingCode: WithheldCode = t.boxed === true ? "no_contour" : "no_detection";
      // A gate refusal comes first: the position was looked at, a contour was there, and no tooth was named. Reporting that as
      // "no contour identified" would drop the one fact the case has about it. Only a position the gate never judged can be
      // "not measured for want of a contour".
      // The ordering must not hide the other fact. A slot can be refused by the gate AND have no traced contour, and a reader
      // told only "the identity check refused it" would take that for a check that ran on a boundary that existed. So when both
      // hold, the sentence says both.
      const refusedReason = `no tooth is named at this position: the contour there did not pass the identity check (${t.gateRefused}), so nothing at it is measured${v.missing ? ", and no contour traced there at all" : ""}`;
      const identity: ToothIdentity = t.gateRefused
        ? { withheld: "unverified", reason: refusedReason }
        : v.missing
        ? { notMeasured: missingCode as NotMeasuredCode, reason: missingReason(t.fdi, t.boxed) }
        : v.iou < IDENTITY_IOU_FLOOR
          ? { withheld: "unverified", reason: unverifiedReason(t.fdi, v.iou) }
          : { value: { iou: v.iou } };
      const ok = "value" in identity;
      const blank: { withheld: WithheldCode; reason: string } = t.gateRefused
        ? { withheld: "unverified", reason: refusedReason }
        : v.missing
        ? { withheld: missingCode, reason: missingReason(t.fdi, t.boxed) }
        : { withheld: "unverified", reason: unverifiedReason(t.fdi, v.iou) };
      return {
        fdi: t.fdi,
        identity,
        widthPct: ok && !reference.withheld && t.widthRel !== undefined ? { value: t.widthRel * 100 } : reference.withheld ? { withheld: "unverified" as const, reason: reference.reason } : blank,
        widthPctMeasured:
          ok && !reference.withheld && denomMm !== null && denomMm > 0 && t.wMm !== undefined
            ? { value: (t.wMm / denomMm) * 100 }
            : ("value" in widthDenominatorMm ? blank : { withheld: "unverified" as const, reason: ("withheld" in widthDenominatorMm ? widthDenominatorMm.reason : "") }),
        wh: ok && t.wh !== undefined
          ? { value: t.wh }
          : ok
            // The tooth's identity IS verified here; what is missing is a traced crown height. Saying "unverified, overlaps by 1.00" would
            // be false, so the reason names the real cause.
            ? { withheld: "no_traced_height" as const, reason: `tooth ${t.fdi} has no traced crown height, so its width-over-height is not measured` }
            : blank,
        tiltDeg: ok && t.tiltDeg !== undefined ? { value: t.tiltDeg } : blank,
      };
    });

  const verifiedIous = Array.from(ids.entries()).filter(([, v]) => !v.missing && v.iou >= IDENTITY_IOU_FLOOR).map(([, v]) => v.iou).sort((a, b) => a - b);
  const identitySpread: IdentitySpread = verifiedIous.length ? { n: verifiedIous.length, min: verifiedIous[0], max: verifiedIous[verifiedIous.length - 1] } : null;
  const w11 = input.teeth.find((t) => t.fdi === 11)?.widthRel;
  const w21 = input.teeth.find((t) => t.fdi === 21)?.widthRel;
  const pctDiff = w11 !== undefined && w21 !== undefined && w11 + w21 > 0 ? (Math.abs(w11 - w21) / ((w11 + w21) / 2)) * 100 : null;
  const centralDisagreement: CentralDisagreement = {
    pctDiff,
    levelPct: null,
    warned: null,
    note:
      pctDiff === null
        ? "one or both centrals has no measured width, so there is no split to report"
        : "no warning level has been derived from the fixtures yet; out1's 10% split is the first data point, so this is not evaluated rather than clear",
  };

  // The width column hangs off the reference, and the reference decides which teeth it depends on: the two centrals on the
  // central average, the two outermost teeth on the smile-width fallback. A tooth failing outside that set holds its own cell
  // only, which is why 22 and 23 failing leaves the other widths on f687dfecca alone.
  const widthColumnWithheld = reference.withheld;

  const namedMessage = bad.size
    ? `${[...unverified, ...notDetected].sort((a, b) => a - b).join(" and ")} unverified: traced outline doesn't match the proposal`
    : "";

  const contacts = input.doc?.contacts ?? [];
  const surviving = contacts.length;
  const pitch: Resolved<{ px: number; basis: string }> = !input.doc
    ? { withheld: "unverified", reason: "no contact document was supplied, so there is no pitch to report" }
    : surviving >= MIN_SURVIVING_CONTACTS && input.doc.pitch.px !== null
      ? { value: { px: input.doc.pitch.px, basis: `from ${surviving} surviving contacts` } }
      : { withheld: "unverified", reason: `the pitch needs at least ${MIN_SURVIVING_CONTACTS} surviving contacts and ${surviving} did` };

  const symmetry = bad.size
    ? { replaced: true as const, reason: namedMessage }
    : ({ value: undefined as never } as Resolved<never>);

  const cant: Resolved<number> = bad.size
    ? { withheld: "unverified", reason: "the cant draws on every contributing crown, and at least one is unverified" }
    : { value: input.cantDeg ?? 0 };

  const edgeHeightPct: Resolved<number> = CENTRALS.some((f) => bad.has(f))
    ? { withheld: "unverified", reason: "the edge height is measured on the two centrals and at least one is unverified" }
    : { value: input.edgeHeightPct ?? 0 };

  return { teeth, unverified, notDetected, namedMessage, widthColumnWithheld, reference, identitySpread, widthDenominatorMm, centralDisagreement, widthBasis: input.widthBasis ?? "", contacts, pitch, symmetry, cant, edgeHeightPct };
}

/**
 * The one adapter a renderer needs: a design in, the resolved object out. The PDF, the dialog and Share all call this rather than
 * reading `traced`, `widthRel` or their own copy of the central mean. Traced millimetres and axis tilt come from the design's own
 * traced rows, because those are measurements; the proposal's ratio stays in `widthPct` and is not what a width column prints.
 */
export function resolveFromDesign(input: {
  design: {
    teeth: { fdi: number; real?: Pt[]; boxed?: boolean; poly?: Pt[]; widthRel?: number; wh?: number; extra?: boolean; heightFrom?: string }[];
    /** the identity gate's refusals, by slot: a contour was found there and not identified as that tooth */
    unresolved?: { fdi: number; code: string }[];
    traced?: { fdi: number; wMm: number; wh: number | null; axisDeg: number | null }[];
    spanPx?: number;
    spanMm?: number;
    widthAnchor?: ReferenceKind;
    /** the count gate's object: which teeth this case is accountable for, and whether its own lists agree */
    count?: import("./toothCount").ToothCount;
  };
  doc?: Pick<ContactExport, "contacts" | "pitch">;
  cantDeg?: number;
  edgeHeightPct?: number;
}): ResolvedValues {
  const traced = new Map((input.design.traced ?? []).map((t) => [t.fdi, t]));
  // A validated tooth beside the front six is drawn in the clean view and is never part of a ratio, a midline or a correction
  // (DesignTooth.extra says so). It used to reach this resolver anyway, which is how the grade line came to count 7 teeth on a
  // frame whose per-tooth table listed 6. The count gate owns which teeth the case is accountable for; this reads that list.
  const accountable = input.design.count ? new Set(input.design.count.fdi) : null;
  // Every tooth the design carries reaches this resolver except the validated extras beside the front six. The count gate used
  // to filter here as well, and because the count was the traced survivors that filter silently removed the teeth the dentist
  // most needs to see: a slot with no box got no sentence at all, and a gate-refused contour never reached a surface.
  // The identity gate's refusals travel with the tooth: a slot the gate refused was looked at and not identified, which is a
  // different state from a slot whose outline never traced, and the resolver has to be told which one it is looking at.
  const refusedAt = new Map((input.design.unresolved ?? []).map((u) => [u.fdi, u.code]));
  const teeth: ToothInput[] = input.design.teeth.filter((t) => !t.extra).map((t) => {
    const tr = traced.get(t.fdi);
    // W/H is carried only from a traced ratio, which comes from a real margin. The proposal's own w/h is crown height = width / 0.78 by
    // construction (0.78 for every ratio tooth, always): a design constant, not an observation of this tooth. Where the lip covers the
    // neck the height is also only the visible part. Neither goes into a list headed as measured.
    return { fdi: t.fdi, real: t.real, boxed: t.boxed, gateRefused: refusedAt.get(t.fdi), poly: t.poly, widthRel: t.widthRel, wMm: tr?.wMm, wh: tr?.wh ?? undefined, tiltDeg: tr?.axisDeg ?? undefined };
  });
  return resolveValues({
    teeth,
    doc: input.doc,
    smileWidthMm: input.design.spanMm,
    designAnchor: input.design.widthAnchor,
    cantDeg: input.cantDeg,
    edgeHeightPct: input.edgeHeightPct,
  });
}


/**
 * The one place a tooth's width-over-height becomes something a surface acts on. studio's saved "width / crown height" entry and the
 * drawing label's colour and flag both come from here, so a test of this function is a test of those surfaces, and the two cannot
 * drift apart. A ratio exists only where the resolver carries one (a traced ratio); a withheld ratio writes no entry and has no
 * number to judge.
 */
export function whSurface(
  wh: Resolved<number>,
  /**
   * The reason the crown height was withheld, from the row that decided it (autoDesign's heightWithheld). The flag
   * is a projection of that one fact and is NOT a second test of the ratio: a ratio that looks wrong is what the
   * withheld height already says, and two independent tests of the same thing is how the table and the canvas end
   * up telling different stories about one tooth.
   */
  heightWithheld?: string | null,
): { entry: number | null; colour: "amber" | "slate"; checkByEye: boolean } {
  const v = "value" in wh && typeof wh.value === "number" && Number.isFinite(wh.value) ? wh.value : null;
  return { entry: v, colour: v !== null && Math.abs(v - 0.75) > 0.12 ? "amber" : "slate", checkByEye: !!heightWithheld };
}
