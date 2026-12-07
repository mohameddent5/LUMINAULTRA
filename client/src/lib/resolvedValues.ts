// One data path for everything the report shows. The dialog, the PDF and Share each render this object; none of them decides a
// withholding rule for itself. The rules are the table in docs/value-dependencies.md: a value is withheld when any input it
// depends on is unverified, and the two kinds of blank are different codes.
import { IDENTITY_IOU_FLOOR, polyIoU, type ContactExport } from "./contactExport";
import type { Pt } from "./contacts";

export type WithheldCode = "unverified" | "not_detected";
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
  widthBasis: string;
  contacts: ContactExport["contacts"];
  pitch: Resolved<{ px: number; basis: string }>;
  symmetry: Resolved<never> | { replaced: true; reason: string };
  cant: Resolved<number>;
  edgeHeightPct: Resolved<number>;
};

const CENTRALS = [11, 21];
const MIN_SURVIVING_CONTACTS = 3;

const unverifiedReason = (fdi: number, iou: number) =>
  `tooth ${fdi} unverified: its traced outline overlaps the crown it is named for by ${iou.toFixed(2)}, under the ${IDENTITY_IOU_FLOOR} floor, so its outline does not match the proposal`;
const missingReason = (fdi: number) => `tooth ${fdi} not detected: there is no traced outline for it`;

export function resolveValues(input: {
  teeth: ToothInput[];
  widthBasis: string;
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
        widthPct: ok && t.widthRel !== undefined ? { value: t.widthRel * 100 } : blank,
        wh: ok && t.wh !== undefined ? { value: t.wh } : blank,
        tiltDeg: ok && t.tiltDeg !== undefined ? { value: t.tiltDeg } : blank,
      };
    });

  // The width column hangs off the central reference, so one unverified central moves every ratio on the page.
  const widthColumnWithheld = CENTRALS.some((f) => bad.has(f));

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

  return { teeth, unverified, notDetected, namedMessage, widthColumnWithheld, widthBasis: input.widthBasis, contacts, pitch, symmetry, cant, edgeHeightPct };
}
