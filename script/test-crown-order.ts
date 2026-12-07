/**
 * Tests for the crown-ordering dynamic program.
 *
 * What this proves: the order of the six anterior positions, with overlapping duplicates collapsed first, picks the front
 * six out of a noisy detection list; a confident but anatomically impossible six is refused on its proportions rather
 * than its confidence; and the refusal path fires when the list cannot supply that order at a usable confidence.
 * What it does not prove: that the segmentation model is accurate, or that a mask's extent is a crown's width on any
 * frame but the two that were measured by hand. Those are properties of the model and of the photographs, not of this
 * code, and the numbers below are the two frames' measured extents, not a fixture of the model's output.
 */
import { collapseDuplicates, orderFrontSix, type CrownBox } from "../client/src/lib/crownOrder";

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
  box("Canine", 0.8, 0, 60),
  box("Lateral Incisor", 0.8, 60, 135),
  box("Central Incisor", 0.9, 400, 500),
  box("Central Incisor", 0.9, 250, 350),
  box("Lateral Incisor", 0.8, 500, 575),
  box("Canine", 0.8, 575, 635),
];
const swappedPicked = orderFrontSix(swapped);
check(
  "centres must strictly increase",
  swappedPicked.ok === true && swappedPicked.centres.every((c, i, a) => i === 0 || c > a[i - 1]),
  swappedPicked.ok ? swappedPicked.centres.join(",") : swappedPicked.reason,
);

/**
 * The duplicate collapse, on the pairs that broke the published sample frame: the same region reported under two classes
 * at almost the same place. A Lateral at cx 1074.5 confidence 0.56 and a Canine at cx 1075.6 confidence 0.44 are one
 * region; so are a Central at 1124.5 confidence 0.48 and a Canine at 1124.8 confidence 0.50. The boxes below carry those
 * confidences and classes but are placed well apart, because what is under test is the rule and not the frame's layout:
 * on the real frame the two pairs sit only 50 px apart, so the same rule can also merge a lateral with a central, which
 * removes a tooth and makes the search refuse rather than pick a wrong six.
 */
const dupes: CrownBox[] = [
  { label: "Lateral Incisor", confidence: 0.56, x0: 300, y0: 200, x1: 409, y1: 320 },
  { label: "Canine", confidence: 0.44, x0: 300, y0: 200, x1: 411, y1: 322 },
  { label: "Central Incisor", confidence: 0.48, x0: 600, y0: 200, x1: 709, y1: 320 },
  { label: "Canine", confidence: 0.5, x0: 600, y0: 200, x1: 710, y1: 321 },
];
const collapsed = collapseDuplicates(dupes);
check("a duplicate pair collapses to one box", collapsed.length === 2, String(collapsed.length));
check(
  "the collapse keeps the more confident box of each pair, whatever its class",
  collapsed.map((d) => `${d.label}@${d.confidence}`).sort().join("|") === "Canine@0.5|Lateral Incisor@0.56",
  collapsed.map((d) => `${d.label}@${d.confidence}`).join(","),
);

/**
 * The failing six the model actually produced on the published sample frame, all confident and all in order: widths 76,
 * 135, 221, 223, 93, 159 px. Canine/central comes to 0.34 and 0.71, lateral/central to 0.61 and 0.42. The 0.34 and the
 * 0.42 are not anatomy: one box is a sliver at the frame edge and one is a blob low on the crown. Confidence cannot see
 * that; the proportion check can, so this must refuse even at confidence 0.6 throughout.
 */
const sampleFail: CrownBox[] = [76, 135, 221, 223, 93, 159].map((w, i) => {
  const start = [200, 276, 411, 632, 855, 948][i];
  return { label: labels[i], confidence: 0.6, x0: start, y0: 100, x1: start + w, y1: 200 };
});
const sampleOut = orderFrontSix(sampleFail);
check("a confident but anatomically impossible six is refused", sampleOut.ok === false, sampleOut.ok ? "picked" : sampleOut.reason);
check(
  "the refusal names the proportions, not the confidence",
  sampleOut.ok === false && /proportions/.test(sampleOut.reason),
  sampleOut.ok ? "" : sampleOut.reason,
);

/**
 * The phone frame's own fifteen detections, as the model returned them. This is the one frame whose six was checked by
 * eye against the crowns, so it is the regression that the collapse and the proportion checks must not break. Widths here
 * are the model's boxes: 180, 241, 301, 315, 217, 161 px.
 */
const phoneFrame: CrownBox[] = [
  { label: "Central Incisor", confidence: 0.9272, x0: 1212, y0: 1236, x1: 1527, y1: 1572 },
  { label: "Central Incisor", confidence: 0.9028, x0: 918, y0: 1289, x1: 1219, y1: 1557 },
  { label: "Lateral Incisor", confidence: 0.8599, x0: 688, y0: 1282, x1: 929, y1: 1540 },
  { label: "Lateral Incisor", confidence: 0.8211, x0: 1506, y0: 1212, x1: 1723, y1: 1501 },
  { label: "Canine", confidence: 0.8184, x0: 518, y0: 1202, x1: 698, y1: 1489 },
  { label: "Canine", confidence: 0.7777, x0: 1709, y0: 1107, x1: 1870, y1: 1423 },
  { label: "1st Premolar", confidence: 0.5793, x0: 1860, y0: 1110, x1: 2008, y1: 1301 },
  { label: "Canine", confidence: 0.5632, x0: 1628, y0: 1360, x1: 1761, y1: 1534 },
  { label: "Canine", confidence: 0.3601, x0: 1854, y0: 1113, x1: 2012, y1: 1302 },
  { label: "1st Premolar", confidence: 0.3003, x0: 1764, y0: 1333, x1: 1880, y1: 1488 },
  { label: "1st Premolar", confidence: 0.2964, x0: 453, y0: 1230, x1: 544, y1: 1404 },
  { label: "Canine", confidence: 0.282, x0: 1738, y0: 1317, x1: 1878, y1: 1475 },
  { label: "1st Premolar", confidence: 0.2231, x0: 1856, y0: 1292, x1: 1941, y1: 1405 },
  { label: "1st Premolar", confidence: 0.2043, x0: 401, y0: 1198, x1: 542, y1: 1364 },
  { label: "2nd Premolar", confidence: 0.1755, x0: 1863, y0: 1300, x1: 1943, y1: 1412 },
];
const phoneOut = orderFrontSix(phoneFrame);
check("the phone frame still yields its six", phoneOut.ok === true, phoneOut.ok ? "" : phoneOut.reason);
if (phoneOut.ok) {
  check(
    "and they are the same six crowns",
    phoneOut.six.map((d) => d.x0).join(",") === "518,688,918,1212,1506,1709",
    phoneOut.six.map((d) => d.x0).join(","),
  );
  check("with the same widths", phoneOut.widthsPx.join(",") === "180,241,301,315,217,161", phoneOut.widthsPx.join(","));
  check("the collapse removed the overlapping premolar duplicates", phoneOut.collapsed > 0, String(phoneOut.collapsed));
}

console.log(failures ? `\n${failures} failure(s)` : "\nall crown-order tests pass");
process.exit(failures ? 1 : 0);
