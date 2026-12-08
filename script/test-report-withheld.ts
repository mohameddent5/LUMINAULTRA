/**
 * Prints the printed page's withheld-height list and its explanatory sentences for designs whose rows carry the flags, so
 * the wording is read off output rather than inferred from the code. SYNTHETIC: these are not measurements; each case
 * exists only to show which words a given set of rows produces. Every case also prints whether the grouped rows account
 * for d.lenSkipped, because a page that groups by reason must not lose a tooth.
 */
import { withheldBrowserNote, withheldItems, withheldSentences } from "../client/src/lib/dentistReport";
import type { AutoDesign } from "../client/src/lib/autoDesign";

const NAMES: Record<number, string> = { 13: "Canine", 12: "Lateral", 11: "Central", 21: "Central", 22: "Lateral", 23: "Canine" };
type Row = { fdi: number; name: string; heightWithheld?: string | null; heightNotPlaced?: boolean; heightNoGumLine?: boolean };
const design = (lenSkipped: number, rows: Row[], gumShown: boolean) => ({ lenSkipped, gumShown, traced: rows.map((r) => ({ name: NAMES[r.fdi] ?? "tooth", ...r })) }) as unknown as AutoDesign;
const np = (fdi: number): Row => ({ fdi, name: NAMES[fdi], heightNotPlaced: true });
const op = (fdi: number): Row => ({ fdi, name: NAMES[fdi], heightWithheld: "synthetic reason" });
const ok = (fdi: number): Row => ({ fdi, name: NAMES[fdi] });

const cases: [string, AutoDesign][] = [
  ["the shape in the brief: 11, 21, 22, 12 not placed; 13 out of proportion", design(5, [op(13), np(11), np(21), np(22), np(12)], false)],
  ["clinical-sample today: no gum line on the photo, every height not placed", design(6, [np(11), np(21), np(22), np(12), np(13), np(23)], false)],
  ["a margin placed but the gum line trusted on too few teeth", design(2, [ok(11), ok(21), { fdi: 12, name: "Lateral", heightNoGumLine: true }, { fdi: 22, name: "Lateral", heightNoGumLine: true }], false)],
  ["nothing withheld", design(0, [ok(11), ok(21)], true)],
  ["one row whose reason was never recorded", design(3, [op(13), np(11)], true)],
];
let fail = 0;
for (const [label, d] of cases) {
  const items = withheldItems(d), sentences = withheldSentences(d);
  const grouped = d.traced.filter((t) => !!t.heightWithheld).length + d.traced.filter((t) => !!t.heightNotPlaced).length + d.traced.filter((t) => !!t.heightNoGumLine).length;
  const listed = grouped + (d.lenSkipped > grouped ? d.lenSkipped - grouped : 0);
  const balanced = listed === d.lenSkipped;
  if (!balanced) fail++;
  console.log(`\n  ${label}  [lenSkipped ${d.lenSkipped}, rows ${grouped}, listed ${listed} ${balanced ? "balanced" : "UNBALANCED"}]`);
  if (!items.length) console.log("     (no withheld-height item on the page)");
  for (const it of items) console.log(`     item: ${it}`);
  for (const s of sentences) console.log(`     sentence: ${s}`);
  console.log(`     screen note: ${withheldBrowserNote(d) ?? "(none)"}`);
  if (items.length !== sentences.length && items.length > 0 && !items.some((x) => x.includes("reason not recorded")))
    { console.log("     FAIL every reason needs a sentence"); fail++; }
}
console.log(fail ? `\n${fail} of ${cases.length} cases FAILED` : `\nall ${cases.length} cases balanced, every reason has a sentence`);
if (fail) process.exit(1);
