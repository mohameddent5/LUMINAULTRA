/**
 * Imported outlines as proposals: parse, refuse, name, overlap. Run with `npm run test:proposals`.
 *
 * The three rules the module states are the three things tested here: a refusal is always named with its index and reason, a
 * name comes only from a midline the app actually has, and nothing in this path produces a measurement.
 */
import { BAND_FLAG, bandNote, lipShare, nameProposals, overlapPairs, parseProposals, type Proposal } from "../client/src/lib/proposalImport";
import { LIP_STEP } from "../client/src/lib/autoDesign";

let f = 0;
const check = (n: string, ok: boolean, extra = "") => {
  if (ok) console.log(`  ok   ${n}`);
  else {
    f++;
    console.log(`  FAIL ${n}${extra ? ` -> ${extra}` : ""}`);
  }
};

const frame = { width: 600, height: 400 };
const box = (cx: number, w = 40) => ({ x0: cx - w / 2, y0: 150, x1: cx + w / 2, y1: 210 });
const poly = (cx: number, w = 40) => [
  [cx - w / 2, 150],
  [cx + w / 2, 150],
  [cx + w / 2, 210],
  [cx - w / 2, 210],
];

console.log("\nparsing");
{
  const doc = JSON.stringify({
    outlines: [
      { points: poly(260), box: box(260), source: "finder v3" },
      { points: poly(300).map(([x, y]) => ({ x, y })) }, // points as objects, no box
    ],
  });
  const r = parseProposals(doc, frame);
  check("two outlines read", r.proposals.length === 2 && r.rejected.length === 0, JSON.stringify(r.rejected));
  check("the box from the file is kept", r.proposals[0].box.x0 === 240 && r.proposals[0].box.x1 === 280);
  check("a missing box is computed from the points", r.proposals[1].box.x0 === 280 && r.proposals[1].box.y1 === 210);
  check("the source is carried", r.proposals[0].source === "finder v3" && r.proposals[1].source === "imported outlines");
  check("a bare array is accepted too", parseProposals(JSON.stringify([{ points: poly(300) }]), frame).proposals.length === 1);
}

console.log("\nwhat cannot be placed is named, not dropped");
{
  const doc = JSON.stringify({
    outlines: [
      { points: poly(300) },
      { points: [[10, 10], [20, 20]] },
      { points: [[10, 10], [20, 20], [900, 30]] },
      { points: [[10, 10], [10, 10], [10, 10]] },
      { points: [[1, 1], [2, 2], ["x", 3]] },
      "not an object",
    ],
  });
  const r = parseProposals(doc, frame);
  console.log(`  kept ${r.proposals.length}, refused ${r.rejected.length}: ${r.rejected.map((x) => `${x.index}: ${x.reason}`).join(" | ")}`);
  check("one kept, five refused, every refusal with its index", r.proposals.length === 1 && r.rejected.length === 5);
  check("too few points is its own reason", /at least 3/.test(r.rejected.find((x) => x.index === 1)!.reason));
  check("a point outside the photo is refused, not clipped", /outside the 600 by 400 photo/.test(r.rejected.find((x) => x.index === 2)!.reason));
  check("a degenerate outline is refused", /no area/.test(r.rejected.find((x) => x.index === 3)!.reason));
  check("a bad point is its own reason", /not a finite x\/y pair/.test(r.rejected.find((x) => x.index === 4)!.reason));
  check("not JSON at all is reported, not thrown", (() => {
    const bad = parseProposals("{oops", frame);
    return bad.proposals.length === 0 && /not JSON/.test(bad.rejected[0].reason);
  })());
  check("a file with no outlines array is reported", /no outlines array/.test(parseProposals('{"teeth":[]}', frame).rejected[0].reason));
}

console.log("\nnaming, from the app's own midline and nothing else");
{
  const doc = JSON.stringify({ outlines: [{ points: poly(260) }, { points: poly(340) }, { points: poly(220) }] });
  const base = parseProposals(doc, frame).proposals;
  const named = nameProposals(base, 300);
  console.log(`  midline 300: ${named.map((p) => `${Math.round((p.box.x0 + p.box.x1) / 2)}->${p.name}`).join(", ")}`);
  check("left of the midline is the patient's right (11, 12 ...)", named[0].name === 11 && named[2].name === 12, String(named.map((p) => p.name)));
  check("right of the midline is the patient's left (21 ...)", named[1].name === 21);
  const unnamed = nameProposals(base, null);
  check("no midline: every proposal stays unnamed", unnamed.every((p) => p.name === null));
  check("...and nothing else about the proposal changes", JSON.stringify(unnamed.map((p) => p.pts)) === JSON.stringify(base.map((p) => p.pts)));
}

console.log("\noverlap is reported, never removed");
{
  const doc = JSON.stringify({ outlines: [{ points: poly(300) }, { points: poly(310) }, { points: poly(500) }] });
  const ps = parseProposals(doc, frame).proposals;
  const pairs = overlapPairs(ps);
  console.log(`  ${pairs.map((p) => `${p.a}-${p.b} share ${p.share.toFixed(2)}`).join(", ") || "none"}`);
  check("the overlapping pair is found", pairs.length === 1 && pairs[0].a === 0 && pairs[0].b === 1);
  check("...with the share of the smaller covered", pairs[0].share > 0.4 && pairs[0].share <= 1);
  check("...and both proposals are still there", ps.length === 3);
}

console.log("\nnothing here is a measurement");
{
  const doc = JSON.stringify({ outlines: [{ points: poly(300) }] });
  const p: Proposal = parseProposals(doc, frame).proposals[0];
  const keys = Object.keys(p).sort().join();
  check("a proposal carries a shape, a box, a name and a source, and no number", keys === "box,name,pts,source", keys);
}

console.log("\nthe enamel band, as a flag");
{
  const W = 40, H = 60;
  const mk = (lipRows: number) => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4, lip = y >= H - lipRows;
      data[k] = lip ? 245 : 190; data[k + 1] = 100; data[k + 2] = 100; data[k + 3] = 255;
    }
    return { data, width: W, height: H };
  };
  const rect = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  check("enamel alone reads no lip", lipShare(rect, mk(0)).share === 0);
  const band = lipShare(rect, mk(12));
  check("a 12-row lip band over 60 rows reads a fifth of the area", Math.abs(band.share - 0.2) < 0.001, JSON.stringify(band));
  check("the denominator is the shape's own pixel count", band.total === W * H && band.lip === W * 12, `${band.total}/${band.lip}`);
  check("a fifth on lip is flagged, one short sentence", bandNote(band.share) === "20% of this shape reads lip", String(bandNote(band.share)));
  check("a shape inside the band is not flagged", bandNote(0.05) === null);
  check("the flag does not block anything: it returns a sentence, not a refusal", typeof bandNote(0.9) === "string");
  check("the cut is the module's stated flag", BAND_FLAG === 0.15);
  check("the level is autoDesign's own lip step, not a second copy of the number", LIP_STEP === 40);
}

console.log(f === 0 ? "\nproposals: all checks passed" : `\nproposals: ${f} FAILED`);
process.exit(f === 0 ? 0 : 1);
