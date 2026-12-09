/**
 * WHAT EACH LABEL ON THE PHOTO SAYS, decided once.
 *
 * The photo carries one label per traced contour, and the label is the one place a dentist reads a number off the picture. The
 * set was built by skipping any contour whose FDI had no traced row, so on a case whose table named three teeth without a
 * confirmed outline the photo carried the word for one of them: 13 said "outline not confirmed" and 22 and 23 said nothing at
 * all, because their contours were found and refused and therefore have no traced row. A reader comparing the picture with
 * the table saw a picture that agreed with the table on one tooth and was silent on two.
 *
 * The set is now the table's own row set: every contour whose FDI the resolved object carries a state for. The word comes
 * from the same refusal text the table prints, so the picture cannot say "outline not confirmed" where the table says
 * something else, and cannot fall silent where the table speaks.
 */
import { refusalOfIdentity, refusalText, type UiLang } from "./withholdText";

export interface ChipEntry {
  fdi: number;
  text: string;
  /** true when the outline was not confirmed: the label carries the state's word, not a number */
  refused: boolean;
}

export function chipEntries(input: {
  /** the contours drawn on the photo, by the FDI the design gave them */
  contours: { fdi: number }[];
  /** the resolved object the table under the photo reads */
  resolved: { teeth: { fdi: number; identity: unknown; widthPctMeasured: unknown }[] } | null;
  /** teeth whose width the table withholds, from numberStatesForCase */
  widthWithheld: Set<number>;
  /** the traced width in millimetres per tooth, for the calibrated path */
  tracedMm: Map<number, number>;
  calibrated: boolean;
  lang: UiLang;
}): ChipEntry[] {
  const rvBy = new Map((input.resolved?.teeth ?? []).map((t) => [t.fdi, t]));
  const out: ChipEntry[] = [];
  for (const c of input.contours) {
    const r = rvBy.get(c.fdi);
    // no resolved state means the case carries no row for this contour either: there is no word to print and nothing to point at
    if (!r) continue;
    const st = refusalOfIdentity(r.identity);
    if (st) {
      out.push({ fdi: c.fdi, text: refusalText(st, input.lang), refused: true });
      continue;
    }
    const mm = input.tracedMm.get(c.fdi);
    let text: string;
    // WHERE THE TABLE WITHHOLDS THE WIDTH, THE CHIP SHOWS THE TOOTH NUMBER AND NO VALUE AT ALL: the photograph is where a
    // number reads most like a measurement, so it is the place to claim least.
    if (input.widthWithheld.has(c.fdi)) text = String(c.fdi);
    else if (input.calibrated && typeof mm === "number") text = `${mm.toFixed(1)} mm`;
    else if (r.widthPctMeasured && typeof r.widthPctMeasured === "object" && "value" in r.widthPctMeasured)
      text = `${Math.round((r.widthPctMeasured as { value: number }).value)} %`;
    else text = refusalText("no_reference", input.lang);
    out.push({ fdi: c.fdi, text, refused: false });
  }
  return out;
}
