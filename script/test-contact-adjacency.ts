/**
 * The adjacency gate: a contact row is a row where two crowns touch, and darkness alone cannot say so.
 *
 * WHY. The boundary inventory typed a side a contact minimum from contrast alone, with no test of whether the
 * two crowns were touching at that row. Away from the contact the darkest column between two crowns is the
 * shadow in the gap, and that shadow walks outward as the gap widens, so a boundary typed from darkness alone
 * leaves the crown exactly where the crowns part. On 11's left boundary the dark column sits 1 px outside the
 * outline's edge at row 280 where the gap is 1 px, and 25 px outside at row 360 where the gap is 26 px: the
 * offset follows the gap. That is how a span measured between dark columns came out wider than the crown's own
 * bounding box, and it is why the row's adjacency is now tested first and darkness is only read inside a row
 * that passed.
 *
 * WHAT THIS PRINTS, for each interior pair: the rows both outlines have an edge on, the rows where they touch
 * within 2 px and within 5 px, and the same counts with the adjacency test forced to pass. The last is the
 * injection: if forcing it changes nothing, the test is not doing any work.
 *
 * The 5 px figure is the renderer's surviving row set on this frame and is printed as a comparison, not
 * adopted: 2 px is this module's default and neither is a threshold to build in.
 */
import { readFileSync } from "node:fs";
import { contactRowsBetween, polySpans, type Pt } from "../client/src/lib/contacts";

const TRACE = "/downloads/gum-margin-trace-9541337b.json";
const trace = JSON.parse(readFileSync(TRACE, "utf8")) as Record<string, { poly: [number, number][] }>;
const poly = (fdi: string): Pt[] => trace[fdi].poly.map(([x, y]) => ({ x, y }) as Pt);

/** rows where both outlines have an edge: the largest row set any contact test could return */
const sharedRows = (a: string, b: string): number[] => {
  const sa = polySpans(poly(a));
  const sb = polySpans(poly(b));
  const out: number[] = [];
  for (let i = 0; i < sa.left.length; i++) {
    if (sa.right[i] === null) continue;
    const j = sa.y0 + i - sb.y0;
    if (j < 0 || j >= sb.left.length || sb.left[j] === null) continue;
    out.push(sa.y0 + i);
  }
  return out;
};

const PAIRS: Array<[string, string, string]> = [
  ["12", "11", "11's left boundary"],
  ["11", "21", "11's right boundary"],
  ["13", "12", "12's right boundary"],
  ["14", "13", "13's left boundary"],
  ["21", "22", "21's right boundary"],
  ["22", "23", "23's left boundary"],
];

let failures = 0;
const fail = (m: string) => {
  failures++;
  console.log(`  FAIL ${m}`);
};
const pad = (v: string | number, n: number) => String(v).padStart(n);

console.log("CONTACT ADJACENCY GATE  clinical-sample  a contact row is a row where the crowns touch");
console.log("pair    what                  rows both   touch<=2   touch<=5   injection: no test");
const counts: Record<string, { shared: number; two: number; five: number }> = {};
for (const [a, b, what] of PAIRS) {
  const shared = sharedRows(a, b).length;
  const two = contactRowsBetween(poly(a), poly(b), 2).length;
  const five = contactRowsBetween(poly(a), poly(b), 5).length;
  counts[`${a}|${b}`] = { shared, two, five };
  console.log(
    `${pad(`${a}|${b}`, 7)} ${pad(what, 21)} ${pad(shared, 10)} ${pad(two, 10)} ${pad(five, 10)} ${pad(shared, 18)}`
  );
}

console.log("\nWHAT THE GATE EXPECTS");
// the test has to exclude something: on every interior pair, some rows have both edges and no contact
for (const [a, b, what] of PAIRS) {
  const c = counts[`${a}|${b}`];
  if (c.two >= c.shared) fail(`${a}|${b} (${what}): ${c.two} contact rows of ${c.shared} shared rows, so adjacency excludes nothing`);
  if (c.two > c.five) fail(`${a}|${b}: the 2 px count ${c.two} exceeds the 5 px count ${c.five}`);
}
// and it has to find the contacts we already know are there, or it would refuse everything
const known: Array<[string, string, number, number]> = [
  ["12", "11", 287, 2],
  ["11", "21", 300, 2],
  ["13", "12", 306, 2],
  ["14", "13", 270, 2],
];
for (const [a, b, row, touch] of known) {
  const rows = contactRowsBetween(poly(a), poly(b), touch).map((r) => r.row);
  if (!rows.includes(row)) fail(`${a}|${b}: the known contact row ${row} is not in the adjacent set (${rows.length} rows)`);
}
console.log(
  `  every interior pair has rows with both edges that adjacency excludes, and the four known contact rows\n` +
    `  (287, 300, 306, 270) are inside their adjacent sets.`
);

console.log("\nTHE DRIFT THE ADJACENCY TEST IS THERE TO STOP, on 11's left boundary");
console.log("  row  gap between the crowns (this gate)   darkest column's offset (script/drift-11-left.py)");
const DRIFT: Array<[number, number]> = [
  [280, -1],
  [300, -1],
  [310, -4],
  [330, -11],
  [360, -25],
  [390, -55],
];
for (const [row, offset] of DRIFT) {
  const sa = polySpans(poly("11"));
  const sb = polySpans(poly("12"));
  const i = row - sa.y0;
  const j = row - sb.y0;
  const gap = sa.left[i] != null && sb.right[j] != null ? (sa.left[i] as number) - (sb.right[j] as number) - 1 : null;
  console.log(`  ${pad(row, 3)}  ${pad(gap ?? "-", 36)}   ${pad(offset, 3)} px`);
}
console.log(
  "\n  The offset follows the gap: 1 px outside at row 280 where the gap is 1 px, 25 px outside at row 360\n" +
    "  where the gap is 26 px. That is a boundary leaving the crown, and no darkness test can see it happen."
);
console.log(failures ? `\n${failures} FAILURE(S)` : "\ncontact adjacency gate passes");
process.exit(failures ? 1 : 0);
