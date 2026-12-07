// The mechanical comparison for the hand-labelled fixture (docs/hand-label-protocol.md). It does not decide anything new: the
// criterion was written down before any label existed, and this only applies it.
//
// 1) hand-versus-hand: two passes over the same frame -> the noise floor, the LOWEST per-tooth IoU, not the mean.
// 2) hand-versus-proposal: the frozen hand outline against the app's traced outline for the same FDI.
// The fixture counts as independent when hand-versus-proposal falls BELOW the noise floor on at least half the labelled teeth.
// With no second pass the criterion is NOT EVALUATED, never a pass.
//
// usage: npx tsx script/label-score.ts --hand a.json [--hand2 b.json] [--proposal polys.json]
import { readFileSync } from "node:fs";
import { polyIoU } from "../client/src/lib/contactExport";

type Pt = { x: number; y: number };
type Label = { frame?: string; provenance?: { proposalSeenBeforeFreeze?: boolean | null; whoPlaced?: string }; teeth: { fdi: number | null; label: string; outline?: number[][] }[] };
const argv = process.argv.slice(2);
const flag = (n: string, d: string | null = null) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const asPts = (o?: number[][]) => (o ?? []).map(([x, y]) => ({ x, y })) as Pt[];

const hand = read(flag("--hand")!) as Label;
const hand2Path = flag("--hand2");
const proposalPath = flag("--proposal");
const usable = (l: Label) => l.teeth.filter((t) => t.fdi !== null && (t.label === "tooth" || !t.label) && asPts(t.outline).length >= 3);
const byFdi = (l: Label) => new Map(usable(l).map((t) => [t.fdi as number, asPts(t.outline)]));
const excluded = (l: Label) => l.teeth.filter((t) => t.fdi === null || t.label === "unclear" || t.label === "absent");

const H = byFdi(hand);
console.log(`hand labels: ${flag("--hand")} (${usable(hand).length} teeth with an outline, ${excluded(hand).length} excluded as unclear, absent or unnumbered)`);
if (excluded(hand).length) console.log(`  excluded: ${excluded(hand).map((t) => `${t.fdi ?? "?"} ${t.label}`).join(", ")}`);

// 1) The hand's own noise floor.
let floor: number | null = null;
if (hand2Path) {
  const H2 = byFdi(read(hand2Path) as Label);
  const shared = Array.from(H.keys()).filter((f) => H2.has(f));
  const rows = shared.map((f) => ({ fdi: f, iou: polyIoU(H.get(f)!, H2.get(f)!) }));
  rows.sort((a, b) => a.iou - b.iou);
  console.log(`\nhand versus hand (${rows.length} teeth in both passes):`);
  for (const r of rows) console.log(`  ${r.fdi}: IoU ${r.iou.toFixed(3)}`);
  floor = rows.length ? rows[0].iou : null;
  console.log(`  noise floor = the lowest of these, ${floor === null ? "not measurable" : floor.toFixed(3)}`);
} else {
  console.log("\nhand versus hand: NOT MEASURED (no second pass given)");
}

// 2) Hand against the proposal.
let verdict = "not evaluated";
if (!proposalPath) {
  console.log("\nhand versus proposal: NOT RUN (no --proposal given)");
} else {
  const raw = read(proposalPath);
  const list = (Array.isArray(raw) ? raw : raw.teeth ?? []) as { fdi: number; poly?: number[][]; real?: number[][] }[];
  const P = new Map(list.filter((t) => (t.poly ?? t.real)).map((t) => [t.fdi, asPts(t.poly ?? t.real)]));
  if (hand.provenance && hand.provenance.proposalSeenBeforeFreeze !== false) {
    console.log("\nREFUSED: the provenance does not record that the proposal was unseen before the labels were frozen.");
    console.log("The comparison is not run, because a label placed after seeing the proposal cannot test it.");
    process.exit(5);
  }
  const rows = Array.from(H.keys()).filter((f) => P.has(f)).map((f) => ({ fdi: f, iou: polyIoU(H.get(f)!, P.get(f)!) }));
  rows.sort((a, b) => a.iou - b.iou);
  console.log(`\nhand versus proposal (${rows.length} teeth in both):`);
  for (const r of rows) console.log(`  ${r.fdi}: IoU ${r.iou.toFixed(3)}`);
  if (floor === null) {
    console.log("\nCRITERION: NOT EVALUATED - the hand's own noise floor was not measured, so nothing can be called independent.");
  } else {
    const below = rows.filter((r) => r.iou < floor).length;
    const half = rows.length / 2;
    verdict = below >= half ? "independent" : "not shown independent";
    console.log(`\nCRITERION: ${below} of ${rows.length} teeth fall below the noise floor of ${floor.toFixed(3)}; the bar is at least half.`);
    console.log(`VERDICT: ${verdict}`);
  }
}
console.log(`\nThis is an independent check on ${usable(hand).length ? "one frame so far" : "no frame yet"}. With three or four frames it can show the proposal is not a copy of the hand labels; it cannot show the pipeline is accurate in general.`);
