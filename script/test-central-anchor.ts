/**
 * Tests for the central-anchored prototype.
 *
 * What this proves: k comes from the two centrals alone, the outer four predictions follow the papers' ratios exactly,
 * a measured tooth is reported as measured and an unmeasured one as predicted, and the arch verdict fires on a shape
 * that is not an arch.
 * What it does not prove: that the anchor is right on any frame beyond the five measured on 2026-12-07.
 */
import { anchorFrontSix, CENTRAL_MM, LATERAL_TO_CENTRAL, CANINE_TO_LATERAL } from "../client/src/lib/centralAnchor";
import type { CrownBox } from "../client/src/lib/crownOrder";

let failures = 0;
const check = (name: string, cond: boolean, detail = ""): void => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
};

const box = (label: string, confidence: number, x0: number, x1: number): CrownBox => ({ label, confidence, x0, y0: 0, x1, y1: 100 });

const phone: CrownBox[] = [
  box("Canine", 0.8184, 518, 698),
  box("Lateral Incisor", 0.8599, 688, 929),
  box("Central Incisor", 0.9028, 918, 1219),
  box("Central Incisor", 0.9272, 1212, 1527),
  box("Lateral Incisor", 0.8211, 1506, 1723),
  box("Canine", 0.7777, 1709, 1870),
];
const out = anchorFrontSix(phone);
check("the anchor finds the frame", out.ok === true, out.ok ? "" : out.reason);
if (out.ok) {
  const expectedK = (301 + 315) / 2 / CENTRAL_MM;
  check("k is the mean central width over the paper's 8.13 mm", Math.abs(out.k - expectedK) < 1e-9, String(out.k));
  check("all six are measured, none predicted", out.teeth.every((t) => t.source === "measured"), out.teeth.map((t) => t.source).join(","));
  const latL = out.teeth[1];
  check(
    "the left lateral's prediction is 0.72 of its own central",
    Math.abs(latL.predictedMm - LATERAL_TO_CENTRAL.mean * (301 / out.k)) < 0.01,
    `${latL.predictedMm} against ${(LATERAL_TO_CENTRAL.mean * (301 / out.k)).toFixed(2)}`,
  );
  const canL = out.teeth[0];
  check(
    "the left canine's prediction is 0.80 of the left lateral's prediction",
    Math.abs(canL.predictedMm - CANINE_TO_LATERAL.mean * latL.predictedMm) < 0.01,
    `${canL.predictedMm} against ${(CANINE_TO_LATERAL.mean * latL.predictedMm).toFixed(2)}`,
  );
  check("this frame is an arch", out.arch.ok, out.arch.reasons.join("; "));
}

const broken: CrownBox[] = [
  box("Central Incisor", 0.9, 918, 1219),
  box("Central Incisor", 0.93, 1212, 1527),
  box("Lateral Incisor", 0.7, 1527, 1620),
  box("Canine", 0.7, 1620, 1779),
];
const brokenOut = anchorFrontSix(broken);
check("a non-arch is refused as a shape", brokenOut.ok === true && brokenOut.arch.ok === false, brokenOut.ok ? brokenOut.arch.reasons.join("; ") : brokenOut.reason);
if (brokenOut.ok) {
  check(
    "and the reason names the canine wider than its lateral",
    brokenOut.arch.reasons.some((r) => /canine R .* not narrower/.test(r)),
    brokenOut.arch.reasons.join("; "),
  );
  check("a tooth with no detection is reported as predicted, not measured", brokenOut.teeth[0].source === "predicted", brokenOut.teeth[0].source);
}

check("no centrals means no anchor", anchorFrontSix([box("Canine", 0.9, 0, 100)]).ok === false);

// A different detector's vocabulary feeds the same module without a rewrite: only the three names have to be mapped.
const foreign = [
  box("tooth_13", 0.8, 518, 698),
  box("tooth_12", 0.86, 688, 929),
  box("tooth_11", 0.9, 918, 1219),
  box("tooth_21", 0.93, 1212, 1527),
  box("tooth_22", 0.82, 1506, 1723),
  box("tooth_23", 0.78, 1709, 1870),
];
const mapped = anchorFrontSix(foreign, { central: ["tooth_11", "tooth_21"], lateral: ["tooth_12", "tooth_22"], canine: ["tooth_13", "tooth_23"] });
check("another detector's class names work through the label map", mapped.ok === true, mapped.ok ? "" : mapped.reason);
check("and the default names find nothing in that list", anchorFrontSix(foreign).ok === false);

console.log(failures ? `\n${failures} failure(s)` : "\nall central-anchor tests pass");
process.exit(failures ? 1 : 0);
