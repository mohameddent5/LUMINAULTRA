/**
 * One short sentence for a line the design could not place on a tooth, or null when every line is placed.
 *
 * The page speaks only when something is wrong: a frame where every line attaches says nothing at all about attachment. When
 * one does not, the sentence names the line and the reason, because "a line could not be placed" without which line is a
 * sentence he cannot act on.
 */
export interface Unplaced {
  fdi: number | null;
  reason: string;
}

const why = (u: Unplaced): string => {
  const t = u.fdi === null ? "a line with no tooth name" : `tooth ${u.fdi}`;
  if (u.reason === "no names") return `${t} has no tooth recorded`;
  if (u.reason === "ambiguous") return `two lines claim ${t}`;
  if (u.reason === "stale") return `${t} is not in this row`;
  return `no line carries ${t}`;
};

export function unplacedSentence(unplaced: Unplaced[]): string | null {
  if (!unplaced.length) return null;
  const shown = unplaced.slice(0, 3).map(why);
  const more = unplaced.length - shown.length;
  const list = more > 0 ? `${shown.join("; ")}, and ${more} more` : shown.join("; ");
  const head = unplaced.length === 1 ? "One line is not placed on a tooth" : `${unplaced.length} lines are not placed on a tooth`;
  return `${head}: ${list}.`;
}
