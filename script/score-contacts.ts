/**
 * Scores a frame's contacts against the marker's, by the rule fixed on 7 Dec 2026.
 *
 * usage:
 *   tsx script/score-contacts.ts --reference REF.json --candidate CAND.json [--json OUT.json]
 *   tsx script/score-contacts.ts --reference A.ref.json --candidate A.cand.json --reference B.ref.json --candidate B.cand.json
 *   tsx script/score-contacts.ts --selftest
 *
 * Reads only coordinates documents (client/src/lib/contactExport.ts owns the format). It does not read pixels, does not run
 * the pipeline, and prints no accuracy claim about the model: it reports the distance between the two sets of points that
 * the documents contain, with the landmark version and date on every line.
 */

import fs from "fs";
import { LANDMARK_V1, MODEL_LANDMARK, parseContactExport, type ContactExport } from "../client/src/lib/contactExport";
import { comparable, scoreSet } from "../client/src/lib/contactScore";

function arg(name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < process.argv.length; i++) if (process.argv[i] === name && process.argv[i + 1]) out.push(process.argv[i + 1]);
  return out;
}

function readDoc(path: string): ContactExport {
  return parseContactExport(JSON.parse(fs.readFileSync(path, "utf8")));
}

if (process.argv.includes("--selftest")) {
  // A tiny in-memory pair, so the runner can be checked without touching a real frame.
  const mk = (xs: number[], extra: Partial<ContactExport["contacts"][number]>[] = []): ContactExport => ({
    schema: "lumina.contacts/1",
    landmark: { ...LANDMARK_V1 },
    producer: { kind: "marker", name: "selftest", landmarkEmitted: LANDMARK_V1.id, landmarkVersion: LANDMARK_V1.version },
    frame: { id: "selftest", widthPx: 100, heightPx: 100 },
    pipeline: { commit: "selftest", config: "selftest" },
    gates: { traceValid: true, overlayChecked: null },
    pitch: { px: 10, basis: "selftest" },
    contacts: xs.map((x, i) => ({ i, a: 11 + i, b: 21 + i, x, y: 50, gapPx: 0, bandRows: 3, heightSharePct: 40, separated: false, closed: false, visible: true, note: "", ...(extra[i] ?? {}) })),
  });
  const ref = mk([10, 20, 30]);
  const same = mk([10, 20, 30]);
  const shifted = mk([12, 23, 29]);
  const a = scoreSet([{ reference: ref, candidate: same }]);
  const b = scoreSet([{ reference: ref, candidate: shifted }]);
  console.log(a.line);
  console.log(b.line);
  const okRun = a.framesIncluded === 1 && a.acrossFrames.medianOfMediansPx === 0;
  const okShift = b.framesIncluded === 1 && Math.abs((b.frames[0].open.worstPx ?? 0) - 3) < 1e-9;
  console.log(okRun && okShift ? "selftest ok" : "selftest FAILED");
  process.exit(okRun && okShift ? 0 : 1);
}

const refPaths = arg("--reference");
const candPaths = arg("--candidate");
if (!refPaths.length || refPaths.length !== candPaths.length) {
  console.error("need the same number of --reference and --candidate documents");
  process.exit(3);
}

const pairs: { reference: ContactExport; candidate: ContactExport }[] = [];
for (let i = 0; i < refPaths.length; i++) {
  let reference: ContactExport, candidate: ContactExport;
  try {
    reference = readDoc(refPaths[i]);
    candidate = readDoc(candPaths[i]);
  } catch (e) {
    console.error(`cannot read pair ${i + 1}: ${(e as Error).message}`);
    process.exit(3);
  }
  const why = comparable(reference, candidate);
  if (why) {
    console.error(`refusing to score: ${why}`);
    process.exit(2);
  }
  pairs.push({ reference, candidate });
}

const first = pairs[0];
console.log(`target: ${first.reference.landmark.version} (${first.reference.landmark.date}), landmark ${first.reference.landmark.id}`);
console.log(`reference: ${first.reference.producer.name} emits ${first.reference.producer.landmarkEmitted}`);
const emits = [...new Set(pairs.map((p) => p.candidate.producer.landmarkEmitted))];
const names = [...new Set(pairs.map((p) => p.candidate.producer.name))];
console.log(`candidate: ${names.join(", ")} emits ${emits.join(", ")}`);
if (emits.some((e) => e !== LANDMARK_V1.id)) {
  console.log(
    `note: the candidate emits ${emits.join(", ")}, not ${LANDMARK_V1.id}. This number is the distance from the v1 landmark to what the candidate emits, so it includes any definition mismatch and is not a localisation error alone.`,
  );
}
if (emits.includes(MODEL_LANDMARK)) console.log(`note: ${MODEL_LANDMARK} is the row where two traced outlines come closest, read from the app's own outlines.`);
const commits = [...new Set(pairs.map((p) => p.candidate.pipeline.commit))];
console.log(`candidate pipeline: commit ${commits.join(", ")}; config ${[...new Set(pairs.map((p) => p.candidate.pipeline.config))].join(", ")}`);

const set = scoreSet(pairs);
for (const f of set.frames) console.log(f.line);
console.log(set.line);

const out = arg("--json")[0];
if (out) {
  fs.writeFileSync(out, JSON.stringify({ target: first.reference.landmark, set }, null, 2));
  console.log(`wrote ${out}`);
}
process.exit(set.framesIncluded ? 0 : 4);
