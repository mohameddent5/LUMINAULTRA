/**
 * What the drawing did with each line he drew, and the one sentence the page says about it.
 *
 * The direction matters. A line reaches the design on the tooth it was drawn on, or it does not, and when it does not the
 * page names the tooth and says what is true of the drawing. It never reports a tooth that simply has no line of his: that
 * tooth is drawn from the finder's own outline and nothing of his was lost, so there is nothing to say about it.
 *
 * The sentence is a fact about the drawing, not a warning: no "please check", no "attention". A frame where every line
 * landed says nothing at all.
 */
export type UnplacedReason = "unnamed" | "not-in-row" | "shared";
export interface Unplaced {
  /** the tooth the line was drawn on; null when the line carries no tooth name */
  fdi: number | null;
  reason: UnplacedReason;
  /** how many lines are in this state: two lines on one tooth, or several lines with no name */
  lines?: number;
}

/**
 * One pass over his lines against the teeth the drawing actually has. A line attaches when it names a tooth the drawing has
 * and it is the only line naming it: that is the same rule attachByIdentity applies when it decides which outline to draw,
 * so the record and the drawing cannot disagree.
 */
export function placeManualLines(names: (number | null)[], rowFdis: number[]): { attached: number; unplaced: Unplaced[] } {
  const unplaced: Unplaced[] = [];
  let attached = 0;
  let unnamed = 0;
  const count = new Map<number, number>();
  for (const n of names) {
    if (n === null) unnamed++;
    else count.set(n, (count.get(n) ?? 0) + 1);
  }
  for (const [fdi, lines] of [...count].sort((a, b) => a[0] - b[0])) {
    if (!rowFdis.includes(fdi)) unplaced.push({ fdi, reason: "not-in-row" });
    else if (lines > 1) unplaced.push({ fdi, reason: "shared", lines });
    else attached++;
  }
  if (unnamed) unplaced.push({ fdi: null, reason: "unnamed", lines: unnamed });
  return { attached, unplaced };
}

const word = (n: number) => (n === 2 ? "two" : n === 3 ? "three" : String(n));

/** One clause per unplaced entry, as a statement about the drawing. `total` is how many lines are unplaced altogether, so a
 *  clause can say "it" when there is only one and "one of them" when there are several. */
const why = (u: Unplaced, total: number): string => {
  const n = u.lines ?? 1;
  if (u.reason === "unnamed") {
    if (total === 1) return "it has no tooth named";
    return n === 1 ? "one of them has no tooth named" : `${n} of them have no tooth named`;
  }
  if (u.reason === "not-in-row") return `tooth ${u.fdi} is not on this drawing`;
  return `${word(n)} lines were drawn on tooth ${u.fdi}`;
};

export function unplacedSentence(unplaced: Unplaced[]): string | null {
  if (!unplaced.length) return null;
  const total = unplaced.reduce((s, u) => s + (u.lines ?? 1), 0);
  const shown = unplaced.slice(0, 3).map((u) => why(u, total));
  const more = unplaced.slice(3).reduce((s, u) => s + (u.lines ?? 1), 0);
  const list = more > 0 ? `${shown.join("; ")}, and ${more} more` : shown.join("; ");
  const head = total === 1 ? "One line is not on a tooth" : `${total} lines are not on a tooth`;
  return `${head}: ${list}.`;
}
