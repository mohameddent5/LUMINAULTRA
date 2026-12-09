/**
 * Writes `script/fixtures/screen-projection-pins.json`: the exact output of the display projection across the three
 * states and the indeterminate reasons, so a change to how a finding is worded shows up as a diff in review.
 *
 * A real-frame pin was considered and rejected: today's real-frame rows print a number that a 1.4 mm boundary error
 * does not support, so pinning them would set a target that says keep doing the wrong thing. These pins fix the
 * projection, which is the property commit 1 is about.
 *
 * Run: npx tsx script/pin-projection.ts --write   (only when the projection is deliberately changed)
 */
import { writeFileSync } from "node:fs";
import { assess, windowOf, type WindowSource } from "../client/src/lib/assessment";
import { projectFinding } from "../client/src/lib/findingView";
import { estimatedNoSd, measured, notObservable } from "../client/src/lib/measurement";

const UNCAL: WindowSource = { kind: "uncalibrated", label: "ours, no calibration" };
const win = windowOf("w", "mm", 0.3, 1.2, UNCAL);
const asym = windowOf("asym", "mm", null, 0.5, UNCAL);

export const CASES = [
  assess("within_mm", "zenith offset", measured(0.8, 0.05, "mm", "probe"), win),
  assess("deviation_mm", "zenith offset", measured(2.0, 0.1, "mm", "probe"), win),
  assess("wide_error", "zenith offset", measured(0.70, 2.12, "mm", "probe"), win),
  assess("edge_of_window", "zenith offset", measured(1.15, 0.1, "mm", "probe"), win),
  assess("no_sd", "zenith offset", estimatedNoSd(0.9, "mm", "iris", "prior", "iris size not measured"), win),
  assess("not_observable", "zenith offset", notObservable("mm", "margin not visible"), win),
  assess("one_sided_within", "asymmetry", measured(0.1, 0.1, "mm", "mirror"), asym),
  assess("one_sided_wide", "asymmetry", measured(0.9, 2.0, "mm", "mirror"), asym),
];

const out = CASES.map((f) => ({ id: f.id, status: f.status, limiting: f.limiting, projected: projectFinding(f) }));
if (process.argv.includes("--write")) {
  writeFileSync("script/fixtures/screen-projection-pins.json", JSON.stringify(out, null, 2) + "\n");
  console.log(`wrote ${out.length} pins`);
} else {
  console.log(JSON.stringify(out, null, 2));
}
