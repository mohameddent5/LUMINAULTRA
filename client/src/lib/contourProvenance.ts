/**
 * Where each line in front of the dentist came from, one entry per contour, kept beside the polygons.
 *
 * Nothing here is inferred from geometry. A line's origin is set by the action that made it, at the moment it is made: the
 * finder drew it, he corrected it, he took a proposal and moved it, or he placed a tooth the finder never saw. A shape that
 * happens to match the finder's outline is not therefore the finder's, and a line dragged across the photograph keeps the
 * name and the origin it was made with.
 *
 * An outline he accepted as it stood is NOT a change of the line: it is drawn beside the app's own outline, so it is recorded
 * as what it is, a suggestion he accepted, and never as a measurement or as his line.
 *
 * The record carries the slot name and the band note for each line, and it travels with the row so the report can say what it
 * is looking at. A record read against another case's row is not this case's record, so it is stamped with the case key and
 * refused when they differ: the report must say it cannot tell rather than describe another photograph's lines.
 */
export type Origin = "finder" | "hand" | "proposal-moved" | "added";

export interface LineProvenance {
  /** the tooth the line was drawn as; null when it carries no tooth identity */
  fdi: number | null;
  /** where the shape came from */
  origin: Origin;
  /** the proposal's slot name, when the shape is a proposal he moved and took */
  fromProposal: number | null;
  /** a suggested outline he accepted as it stood, drawn beside this line: never a measurement, and never his line */
  acceptedUntouched: number | null;
  /** the enamel-band note measured on this line, when one was measured; a note on the line, never a finding about the patient */
  band: string | null;
  /** "split" when this line is one half of a line he split; null otherwise. The halves are not the app's outline and not his
   *  estimate: they are derived from the line they came from, and say so. */
  derivedBy: "split" | null;
  /** the tooth the line it was split from was drawn as, when that is known */
  splitFromFdi: number | null;
  /** the app's own outline for this tooth was refused by the width check: nothing derived from it may read as a finding */
  outlineRefused: boolean;
  /** how many photo pixels the mask this line was traced from was eroded by, before tracing; null when the line is not the app's
   *  own traced outline or no erosion was applied. Carried so the record can say an outline was eroded and by how much. */
  erosionPx: number | null;
  /** what the mask came in, when it came in more than one piece: the pieces dropped, their area, and whether together they are
   *  more than a tenth of the piece the outline was traced from. Carried so a half-outline cannot read as a whole crown. */
  maskFragments: { dropped: number; droppedArea: number; fragmented: boolean } | null;
}

export interface ProvenanceRecord {
  caseKey: string;
  lines: LineProvenance[];
  /** suggested outlines the app offered and could not put on a tooth, so they were refused rather than added: the one case
   *  where our failure would otherwise reach the drawing as his own work */
  refusedSuggestions: (number | null)[];
  /** teeth whose mask was there and whose outline was not traced, with the reason the tracer gave: a tooth with a mask and no
   *  outline must never be quiet, so the record says it and says why */
  refusedMasks: { fdi: number | null; why: string }[];
}

/** What the editor knows about one line when it decides its origin. Every field is a fact the editor recorded when the line
 *  was made; none is read off the shape. */
export interface LineFacts {
  /** the line this one was split from, when he split a line: the halves inherit its origin and are marked as derived */
  splitFrom?: { fdi: number | null; origin: Origin } | null;
  /** the proposal's slot name, when he took a proposal and moved it: his edit, with its origin */
  fromMovedProposal?: number | null;
  /** he changed the shape by hand */
  editedByHand?: boolean;
  /** he placed the line where the finder saw no tooth (an end tooth, an insert, a split, a moved proposal with no tooth) */
  added?: boolean;
}

/**
 * The origin of one line. The order matters and is the whole rule: a moved proposal is his edit with its origin, and stays
 * that even though he also edited it by hand; a line he placed himself is his estimate, not a finding; a line he corrected is
 * his edit of the finder's; anything else is the finder's own.
 */
export function originOf(f: LineFacts): { origin: Origin; fromProposal: number | null } {
  if (f.splitFrom) return { origin: f.splitFrom.origin, fromProposal: null };
  if (f.fromMovedProposal !== undefined && f.fromMovedProposal !== null) return { origin: "proposal-moved", fromProposal: f.fromMovedProposal };
  if (f.added) return { origin: "added", fromProposal: null };
  if (f.editedByHand) return { origin: "hand", fromProposal: null };
  return { origin: "finder", fromProposal: null };
}

export function buildRecord(caseKey: string, lines: LineProvenance[], refusedSuggestions: (number | null)[] = [], refusedMasks: { fdi: number | null; why: string }[] = []): ProvenanceRecord {
  return { caseKey, lines, refusedSuggestions, refusedMasks };
}

let record: ProvenanceRecord | null = null;
/** Fired when the record changes, so the report reads the record rather than a snapshot taken before the editor drew. */
export const PROVENANCE_EVENT = "lumina-provenance";
export function setProvenance(r: ProvenanceRecord | null): void {
  record = r;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PROVENANCE_EVENT));
}
/** The record for this case, or null when there is none or it belongs to another case. */
export function getProvenance(caseKey: string): ProvenanceRecord | null {
  if (!record) return null;
  return record.caseKey === caseKey ? record : null;
}

/**
 * The report's lines: one per outline, the tooth named, one fact each, in tooth order. Short on purpose - a dentist reads this
 * before he starts cutting, not as a reviewer.
 *
 * Nothing here says more than the record holds. A refused outline says it was refused and says it is not a finding; a suggestion
 * he accepted as it stood says so and says it is not a measurement; a line split from another says which tooth it came from. A
 * record that is missing or belongs to another photo produces one line saying the report cannot tell, and never a guess that the
 * outlines were the app's own.
 */
export function provenanceReportLines(rec: ProvenanceRecord | null): { title: string; lines: string[] } {
  const title = "Where each outline came from";
  if (!rec) return { title, lines: ["Not recorded for this photo, so this report cannot say."] };
  const order = (l: LineProvenance) => (l.fdi === null ? 999 : l.fdi);
  const lines = [...rec.lines].sort((a, b) => order(a) - order(b)).map((l) => {
    const name = l.fdi === null ? "No tooth name" : String(l.fdi);
    const parts = [ORIGIN_WORDS[l.origin]];
    if (l.derivedBy === "split") parts.push(l.splitFromFdi === null ? "split from a line with no tooth name" : `split from ${l.splitFromFdi}`);
    if (l.outlineRefused) parts.push("refused by the width check, so not a finding");
    if (l.acceptedUntouched !== null) parts.push("a suggestion he accepted as it stood, so not a measurement");
    if (l.erosionPx) parts.push(`traced from a mask eroded by ${l.erosionPx} px`);
    if (l.maskFragments && l.maskFragments.dropped > 0) {
      const f = l.maskFragments;
      parts.push(`traced from a mask that came in ${f.dropped + 1} pieces, ${f.droppedArea} px outside the kept one dropped${f.fragmented ? ", more than a tenth of it, so this outline may be one piece of the tooth" : ""}`);
    }
    if (l.band !== null) parts.push(l.band);
    return `${name}: ${parts.join("; ")}.`;
  });
  if (rec.refusedSuggestions.length) {
    const n = rec.refusedSuggestions.length;
    lines.push(n === 1
      ? "A suggested outline could not be placed on a tooth, so it was not used."
      : `${n} suggested outlines could not be placed on a tooth, so they were not used.`);
  }
  // A tooth whose mask was there and whose outline was not traced: named, with the tracer's own reason. The alternative is a tooth
  // that silently has no outline, which is the failure this record exists to prevent.
  for (const m of rec.refusedMasks) {
    lines.push(`${m.fdi === null ? "A tooth" : `tooth ${m.fdi}`}: the mask was there and no outline was traced (${m.why}).`);
  }
  return { title, lines };
}

/**
 * The take that must be refused rather than captioned. A suggestion the app could not put on a tooth is our failure, and adding
 * it to the drawing would hand it to the dentist as his own work: so it is refused, in his terms, and it stays a suggestion.
 */
export const TAKE_REFUSED_WHY = "the app drew no tooth where it sits";
export const takeRefusedText = (why: string = TAKE_REFUSED_WHY): string =>
  `Not taken: this outline could not be placed on a tooth, because ${why}. It stays a suggestion. To use it, insert a tooth there and drag it to fit.`;

/** The words the report uses for an origin. Kept here so the record and the report cannot drift apart. */
export const ORIGIN_WORDS: Record<Origin, string> = {
  finder: "the app's own outline",
  hand: "his correction of the app's outline",
  "proposal-moved": "his edit of a suggested outline",
  added: "a tooth he placed himself",
};
