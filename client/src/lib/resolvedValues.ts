// One data path for everything the report shows. The dialog, the PDF and Share each render this object; none of them decides a
// withholding rule for itself. The rules are the table in docs/value-dependencies.md: a value is withheld when any input it
// depends on is unverified, and the two kinds of blank are different codes.
import { IDENTITY_IOU_FLOOR, polyIoU, type ContactExport } from "./contactExport";
import type { Pt } from "./contacts";

export type WithheldCode = "unverified" | "not_detected";
export type ReferenceKind = "central_average" | "smile_width_fallback";
export type Resolved<T> = { value: T } | { withheld: WithheldCode; reason: string };

export type ToothInput = { fdi: number; real?: Pt[]; poly?: Pt[]; widthRel?: number; wh?: number; tiltDeg?: number };

export type ResolvedTooth = {
  fdi: number;
  identity: Resolved<{ iou: number }>;
  widthPct: Resolved<number>;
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

/** The two references, their codes and their footer wording. One table: export, PDF footer and dialog all read it. */
export const REFERENCE_WORDING: Record<ReferenceKind, string> = {
  central_average: "Widths relative to the average of 11 and 21",
  smile_width_fallback: "Widths relative to total smile width (fallback) - not comparable with other photos",
};

export type ResolvedReference = {
  kind: ReferenceKind;
  /** the code that goes into the export, the PDF footer and the dialog */
  code: ReferenceKind | "reference_withheld";
  /** the teeth every width on the page depends on under this reference */
  dependsOn: number[];
  label: string;
  withheld: boolean;
  reason: string;
  /** the design geometry was anchored on the other reference, so the page would draw on one and report against the other */
  mismatch: boolean;
  mismatchCode: "reference_mismatch" | null;
};

/**
 * The reference is chosen by identity, not by the 0.85u-1.2u band (docs/value-dependencies.md, pre-registered 7 Dec 2026).
 * Central average when 11 and 21 both verify; the smile-width fallback otherwise, labelled; and the whole width column is
 * refused when the reference's own inputs fail.
 */
export function resolveReference(input: {
  verified: (fdi: number) => boolean;
  outermost: [number, number];
  designAnchor?: ReferenceKind;
}): ResolvedReference {
  const centralOk = CENTRALS.every((f) => input.verified(f));
  const kind: ReferenceKind = centralOk ? "central_average" : "smile_width_fallback";
  const dependsOn = centralOk ? [...CENTRALS] : [...input.outermost];
  const failed = dependsOn.filter((f) => !input.verified(f));
  const mismatch = input.designAnchor !== undefined && input.designAnchor !== kind;
  return {
    kind,
    code: failed.length ? "reference_withheld" : kind,
    dependsOn,
    label: REFERENCE_WORDING[kind],
    withheld: failed.length > 0,
    reason: failed.length
      ? `the ${kind === "central_average" ? "central average" : "smile-width fallback"} needs ${dependsOn.join(" and ")}, and ${failed.join(" and ")} failed identity`
      : "",
    mismatch,
    mismatchCode: mismatch ? "reference_mismatch" : null,
  };
}

export type ReferenceComparison =
  | { ok: true }
  | { ok: false; code: "mixed_reference_pair" | "reference_withheld"; reason: string };

/** Two documents on different references are not comparable, and the scorer refuses the pair rather than scoring it. */
export function compareReferences(a: ResolvedReference, b: ResolvedReference): ReferenceComparison {
  const withheld = [a, b].filter((r) => r.withheld);
  if (withheld.length) return { ok: false, code: "reference_withheld", reason: "a document whose width reference is withheld has no widths to compare" };
  if (a.kind !== b.kind)
    return { ok: false, code: "mixed_reference_pair", reason: `one document reports against the ${a.kind} and the other against the ${b.kind}; the two are different denominators and are not comparable` };
  return { ok: true };
}

const unverifiedReason = (fdi: number, iou: number) =>
  `tooth ${fdi} unverified: its traced outline overlaps the crown it is named for by ${iou.toFixed(2)}, under the ${IDENTITY_IOU_FLOOR} floor, so its outline does not match the proposal`;
const missingReason = (fdi: number) => `tooth ${fdi} not detected: there is no traced outline for it`;

export function resolveValues(input: {
  teeth: ToothInput[];
  /** Optional provenance only: the footer prints `reference.label`. */
  widthBasis?: string;
  /** Which reference the design geometry was anchored on (autoDesign's `basis.width`), so a page that would draw on one
   *  reference and report against the other carries `reference_mismatch` instead of disagreeing with itself silently. */
  designAnchor?: ReferenceKind;
  /** The two outermost teeth the smile-width fallback depends on. Derived from the design set when not given. */
  outermost?: [number, number];
  doc: Pick<ContactExport, "contacts" | "pitch">;
  cantDeg?: number;
  edgeHeightPct?: number;
}): ResolvedValues {
  const ids = new Map<number, { iou: number; missing: boolean }>();
  for (const t of input.teeth) {
    if (!t.real || t.real.length < 3) { ids.set(t.fdi, { iou: 0, missing: true }); continue; }
    const against = t.poly && t.poly.length >= 3 ? t.poly : t.real;
    ids.set(t.fdi, { iou: polyIoU(t.real, against), missing: false });
  }
  const unverified: number[] = [];
  const notDetected: number[] = [];
  for (const [fdi, v] of Array.from(ids.entries())) {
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

  const teeth: ResolvedTooth[] = input.teeth
    .slice()
    .sort((a, b) => a.fdi - b.fdi)
    .map((t) => {
      const v = ids.get(t.fdi) as { iou: number; missing: boolean };
      const identity: Resolved<{ iou: number }> = v.missing
        ? { withheld: "not_detected", reason: missingReason(t.fdi) }
        : v.iou < IDENTITY_IOU_FLOOR
          ? { withheld: "unverified", reason: unverifiedReason(t.fdi, v.iou) }
          : { value: { iou: v.iou } };
      const ok = "value" in identity;
      const blank: { withheld: WithheldCode; reason: string } = v.missing
        ? { withheld: "not_detected", reason: missingReason(t.fdi) }
        : { withheld: "unverified", reason: unverifiedReason(t.fdi, v.iou) };
      return {
        fdi: t.fdi,
        identity,
        widthPct: ok && !reference.withheld && t.widthRel !== undefined ? { value: t.widthRel * 100 } : reference.withheld ? { withheld: "unverified" as const, reason: reference.reason } : blank,
        wh: ok && t.wh !== undefined ? { value: t.wh } : blank,
        tiltDeg: ok && t.tiltDeg !== undefined ? { value: t.tiltDeg } : blank,
      };
    });

  // The width column hangs off the reference, and the reference decides which teeth it depends on: the two centrals on the
  // central average, the two outermost teeth on the smile-width fallback. A tooth failing outside that set holds its own cell
  // only, which is why 22 and 23 failing leaves the other widths on f687dfecca alone.
  const widthColumnWithheld = reference.withheld;

  const namedMessage = bad.size
    ? `${[...unverified, ...notDetected].sort((a, b) => a - b).join(" and ")} unverified: traced outline doesn't match the proposal`
    : "";

  const contacts = input.doc.contacts;
  const surviving = contacts.length;
  const pitch: Resolved<{ px: number; basis: string }> =
    surviving >= MIN_SURVIVING_CONTACTS && input.doc.pitch.px !== null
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

  return { teeth, unverified, notDetected, namedMessage, widthColumnWithheld, reference, widthBasis: input.widthBasis ?? "", contacts, pitch, symmetry, cant, edgeHeightPct };
}
