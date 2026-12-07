// The mechanical comparison for the hand-labelled fixture. The criterion was committed 7 Dec 2026 17:56 EET and AMENDED the same
// evening, both before any label existed (docs/hand-label-protocol.md). This only applies the amended rule.
//
// Two readings per frame, never averaged across frames:
//   1. contamination check: hand-vs-proposal overlap ABOVE hand-vs-hand overlap means the labels were anchored on the proposal.
//   2. accuracy reading: the gap between the two overlaps, read against the hand's own noise.
// Three named outcomes per frame: contaminated, inconclusive, independent and distinguishable. A contaminated or inconclusive frame
// is NOT SCORED, so it can never be read as a pass or a fail.
//
// usage: npx tsx script/label-score.ts --frame face2:pass1.json:pass2.json:proposal.json [--frame out1:...]
// a field may be empty when it does not exist yet: --frame face2:pass1.json:pass2.json:
import { readFileSync, existsSync } from "node:fs";
import { polyIoU } from "../client/src/lib/contactExport";

const X = 0.15; // chosen, not derived
const TRIPWIRE = 0.05; // chosen, not derived: the flag is raised only beyond this margin, so ordinary noise does not flag a clean frame
const SEEN_FRAMES = new Set(["out1", "face3b", "f687dfecca"]);
type Pt = { x: number; y: number };
type Tooth = { fdi: number | null; label?: string; outline?: number[][]; poly?: number[][] };
type Doc = { frame?: string; criterion?: Record<string, unknown>; provenance?: Record<string, unknown>; teeth: Tooth[] };

const argv = process.argv.slice(2);
const specs = argv.reduce<string[]>((a, v, i) => (v === "--frame" && argv[i + 1] ? [...a, argv[i + 1]] : a), []);
if (!specs.length) { console.error("usage: --frame name:passA.json:passB.json:proposal.json (repeat per frame)"); process.exit(2); }

const read = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Doc;
const pts = (o?: number[][]) => (o ?? []).map(([x, y]) => ({ x, y })) as Pt[];
// A hand label carries `outline`; a proposal exported by the app carries `poly`. Either is an outline here.
const outlineOf = (t: Tooth) => t.outline ?? t.poly;
const usable = (d: Doc) => d.teeth.filter((t) => t.fdi !== null && (t.label ?? "tooth") === "tooth" && pts(outlineOf(t)).length >= 3);
const toMap = (d: Doc) => new Map(usable(d).map((t) => [t.fdi as number, pts(outlineOf(t))]));
const excluded = (d: Doc) => d.teeth.filter((t) => t.fdi === null || t.label === "unclear" || t.label === "absent");

// Refuse to score without the committed-and-amended criterion block, and refuse a silently edited one.
const frames = specs.map((spec) => {
  const [name, a, b, p] = spec.split(":");
  const hand = read(a);
  const c = hand.criterion;
  if (!c || c.x === undefined || !c.original) {
    console.error("REFUSED: " + name + " has no criterion block at the top of the fixture file. Nothing is scored.");
    process.exit(5);
  }
  if (Math.abs(Number(c.x) - X) > 1e-9) {
    console.error("REFUSED: " + name + " carries x=" + c.x + "; the committed margin is " + X + ".");
    process.exit(6);
  }
  if (!c.amended || !Array.isArray(c.outcomes) || (c.outcomes as string[]).length !== 3) {
    console.error("REFUSED: " + name + " carries the original criterion without the amendment (three outcomes, two readings).");
    process.exit(7);
  }
  const prov = (hand.provenance ?? {}) as Record<string, unknown>;
  if (prov.hadSeenTracedOutlines !== "yes" && prov.hadSeenTracedOutlines !== "no") {
    console.error("REFUSED: " + name + " does not record whether the traced outlines had been seen before labelling.");
    process.exit(8);
  }
  return { name, hand, hand2: b && existsSync(b) ? read(b) : null, proposal: p && existsSync(p) ? read(p) : null, prov };
});

const c0 = frames[0].hand.criterion as Record<string, unknown>;
console.log("criterion: original committed " + (c0.committed ?? "?") + ", amended " + c0.amended);
console.log("margin " + X + " (chosen, not derived); outcomes: contaminated / inconclusive / independent and distinguishable\n");

const summary: string[] = [];
for (const f of frames) {
  console.log("=== frame " + f.name);
  console.log("  provenance: who=" + (f.prov.whoPlaced ?? "?") + " | placed=" + (f.prov.placedAt ?? "?"));
  console.log("  had seen the traced outlines before labelling: " + String(f.prov.hadSeenTracedOutlines));
  const H = toMap(f.hand), H2 = f.hand2 ? toMap(f.hand2) : null, P = f.proposal ? toMap(f.proposal) : null;
  const ex = excluded(f.hand);
  if (ex.length) console.log("  excluded (unclear, absent or unnumbered): " + ex.map((t) => (t.fdi ?? "?") + " " + (t.label ?? "?")).join(", "));

  const rows = Array.from(H.keys()).sort((a, b) => a - b).map((fdi) => ({
    fdi,
    hh: H2 && H2.has(fdi) ? polyIoU(H.get(fdi)!, H2.get(fdi)!) : null,
    hp: P && P.has(fdi) ? polyIoU(H.get(fdi)!, P.get(fdi)!) : null,
  }));
  console.log("  fdi   hand-vs-hand   hand-vs-proposal");
  for (const r of rows) {
    console.log("  " + String(r.fdi).padEnd(5) + " " + (r.hh === null ? "not measured" : r.hh.toFixed(3)).padStart(13) + " " + (r.hp === null ? "none" : r.hp.toFixed(3)).padStart(16));
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const hh = mean(rows.map((r) => r.hh).filter((v): v is number => v !== null));
  const hp = mean(rows.map((r) => r.hp).filter((v): v is number => v !== null));
  if (hh === null || hp === null) {
    console.log("  OUTCOME: NOT EVALUATED - " + (hh === null ? "no second pass, so the hand's own noise is not measured" : "no proposal on this frame") + ". Not a pass and not a fail.");
    summary.push(f.name + ": not evaluated");
    console.log();
    continue;
  }
  const noise = 1 - hh, gap = hh - hp;
  console.log("  raw overlaps: hand-vs-hand " + hh.toFixed(3) + " | hand-vs-proposal " + hp.toFixed(3) + " | noise (hand's own disagreement) " + noise.toFixed(3) + " | gap " + gap.toFixed(3));
  const excess = hp - hh;
  console.log("  contamination flag: " + (excess > TRIPWIRE
    ? "RAISED - hand-vs-proposal exceeds hand-vs-hand by " + excess.toFixed(3) + ", beyond the " + TRIPWIRE + " margin"
    : "not raised - no contamination signal" + (excess > 0 ? " (excess " + excess.toFixed(3) + " inside the " + TRIPWIRE + " margin, which is not the same as clean)" : "")));
  if (f.prov.hadSeenTracedOutlines === "yes" || SEEN_FRAMES.has(f.name)) {
    console.log("  limit on this frame: only face2 may be called clean. The traced outlines had been seen here, so this tripwire catches only gross anchoring; subtle anchoring would pass it.");
  }
  if (excess > TRIPWIRE) {
    console.log("  OUTCOME: CONTAMINATED - the labels match the proposal (" + hp.toFixed(3) + ") better than they match the second pass (" + hh.toFixed(3) + ") beyond the margin, so they were anchored on it. The fixture is void on this frame, whatever the accuracy reading says.");
    console.log("  NOT SCORED: no accuracy reading is printed for a contaminated frame.");
    summary.push(f.name + ": CONTAMINATED (void)");
  } else if (gap <= noise) {
    console.log("  OUTCOME: INCONCLUSIVE - the gap " + gap.toFixed(3) + " sits inside the hand's own disagreement " + noise.toFixed(3) + ", so this frame cannot separate the two.");
    console.log("  NOT SCORED: inconclusive is neither a pass nor a fail.");
    summary.push(f.name + ": INCONCLUSIVE (gap " + gap.toFixed(3) + " inside noise " + noise.toFixed(3) + ")");
  } else {
    console.log("  OUTCOME: INDEPENDENT AND DISTINGUISHABLE - no contamination signal, and the gap " + gap.toFixed(3) + " is larger than the noise " + noise.toFixed(3) + ".");
    console.log("  accuracy reading: " + (gap >= X
      ? "the gap clears the " + X + " margin (chosen, not derived)"
      : "the gap is below the " + X + " margin (chosen, not derived), so it is distinguishable but modest") + ".");
    summary.push(f.name + ": INDEPENDENT AND DISTINGUISHABLE (gap " + gap.toFixed(3) + ", noise " + noise.toFixed(3) + ")");
  }
  console.log();
}
console.log("per frame, no average across frames:");
for (const s of summary) console.log("  " + s);
console.log("\nclaim: an independent check on " + frames.length + " frame(s). It can show the proposal is not a copy of the hand labels; it cannot show the pipeline is accurate in general.");
