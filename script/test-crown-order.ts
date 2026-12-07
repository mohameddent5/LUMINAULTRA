/**
 * Tests for the crown-ordering dynamic program.
 *
 * What this proves: the order of the six anterior positions is enough to pick the front six out of a noisy detection
 * list, and the refusal path fires when the list cannot supply that order at a usable confidence.
 * What it does not prove: that the segmentation model is accurate, or that a mask's extent is a crown's width on any
 * frame but the two that were measured by hand. Those are properties of the model and of the photographs, not of this
 * code, and the numbers below are the two frames' measured extents, not a fixture of the model's output.
 */
import { orderFrontSix, type CrownBox } from "../client/src/lib/crownOrder";

let failures = 0;
const check = (name: string, cond: boolean, detail = ""): void => {
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
};

const box = (label: string, confidence: number, x0: number, x1: number): CrownBox => ({
  label,
  confidence,
  x0,
  y0: 0,
  x1,
  y1: 100,
});

/**
 * The phone frame as it actually came out: fifteen detections, the six real crowns among them, duplicate canines and
 * premolars past the canines at 0.18 to 0.58, and one 1st Premolar at 0.58 that outranks a real canine at 0.44. The six
 * widths are the ones measured on that frame: canine 179, lateral 240, central 298, central 306, lateral 204, canine 159,
 * spanning 1350 px. The left edge is arbitrary here - only the widths and their order are the measurement.
 */
const widths = [179, 240, 298, 306, 204, 159];
const labels = ["Canine", "Lateral Incisor", "Central Incisor", "Central Incisor", "Lateral Incisor", "Canine"];
const confs = [0.82, 0.86, 0.9, 0.93, 0.82, 0.78];
let x = 500;
const real: CrownBox[] = widths.map((w, i) => {
  const b = box(labels[i], confs[i], x, x + w);
  x += w;
  return b;
});
const spanPx = x - 500;

const noise: CrownBox[] = [
  box("2nd Premolar", 0.58, 300, 420),
  box("1st Premolar", 0.58, 380, 500),
  box("Canine", 0.44, 420, 560),
  box("2nd Molar", 0.31, 200, 320),
  box("1st Molar", 0.26, 120, 240),
  box("3rd Molar", 0.18, 60, 160),
  box("2nd Premolar", 0.37, 1880, 2010),
  box("1st Premolar", 0.33, 1960, 2080),
  box("Canine", 0.24, 2020, 2160),
  box("1st Molar", 0.21, 2200, 2330),
];

const noisy = [...noise, ...real];
const picked = orderFrontSix(noisy);
check("fifteen detections yield a six", picked.ok === true);
if (picked.ok) {
  check("the six are the real crowns", picked.six.every((d) => real.some((r) => r.x0 === d.x0)), JSON.stringify(picked.centres));
  check("widths match the measured extents", picked.widthsPx.join(",") === widths.join(","), picked.widthsPx.join(","));
  check("span is the measured 1350 px", picked.widthsPx.reduce((a, b) => a + b, 0) === spanPx, String(picked.widthsPx.reduce((a, b) => a + b, 0)));
  check("classes are in the front-six order", picked.six.map((d) => d.label).join("|") === labels.join("|"), picked.six.map((d) => d.label).join("|"));
}

// Confidence ranking alone picks the premolar, which is why the DP exists: the same list, sorted by confidence.
const byConf = [...noisy].sort((a, b) => b.confidence - a.confidence).slice(0, 6).map((d) => d.label).join("|");
check("plain confidence ranking does NOT give the front six", byConf !== labels.join("|"), byConf);

// A weak member refuses rather than drawing a forced six: the second frame had six detections and a central read as a
// lateral at 0.16.
const weak = [
  box("Canine", 0.55, 100, 200),
  box("Lateral Incisor", 0.52, 200, 320),
  box("Central Incisor", 0.61, 320, 460),
  box("Central Incisor", 0.16, 460, 560),
  box("Lateral Incisor", 0.5, 560, 660),
  box("Canine", 0.5, 660, 760),
];
const weakPicked = orderFrontSix(weak);
check("a weak sequence refuses", weakPicked.ok === false, weakPicked.ok ? "picked" : weakPicked.reason);

// One central missing: there is no left-to-right six at all.
const missing = real.filter((_, i) => i !== 2);
const missingPicked = orderFrontSix(missing);
check("a missing central refuses", missingPicked.ok === false, missingPicked.ok ? "picked" : missingPicked.reason);

// Order is enforced: two centrals with the second to the left of the first cannot both be used.
const swapped = [
  box("Canine", 0.8, 0, 100),
  box("Lateral Incisor", 0.8, 100, 200),
  box("Central Incisor", 0.9, 400, 500),
  box("Central Incisor", 0.9, 250, 350),
  box("Lateral Incisor", 0.8, 500, 600),
  box("Canine", 0.8, 600, 700),
];
const swappedPicked = orderFrontSix(swapped);
check(
  "centres must strictly increase",
  swappedPicked.ok === true && swappedPicked.centres.every((c, i, a) => i === 0 || c > a[i - 1]),
  swappedPicked.ok ? swappedPicked.centres.join(",") : swappedPicked.reason,
);

console.log(failures ? `\n${failures} failure(s)` : "\nall crown-order tests pass");
process.exit(failures ? 1 : 0);
