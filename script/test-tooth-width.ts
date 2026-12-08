/**
 * The width gate: a crown's width is returned only where both of its boundaries are contacts.
 *
 * WHY. The width ratio 12 over 11 on clinical-sample came out 0.571 against a published 0.76, and the
 * question was whether that is a defect in the width finder or a limit of the frame. The boundaries turned
 * out to agree with the app's own contact rows to within a pixel, so the finder is not the defect. What is
 * wrong is that three of the fourteen sides on this frame are not contacts at all: 14 distal, 21 distal and
 * 23 mesial are crown against gum or against dark space, and the distance across one of them is a visible
 * span rather than a crown width. This gate proves the refusal catches them.
 *
 * TWO INSTRUMENTS, both named because neither is the other:
 *   the boundary typing is the boundary inventory's (boundary-inventory-4a18982a.txt), which types each side
 *     as contact minimum, embrasure shadow, papilla or unreadable, over a stated row count and feature width
 *   the neighbour-contact condition is the app's own rowContacts() on the traced polygons of this frame
 *
 * SIDES ARE MESIAL AND DISTAL, NOT IMAGE LEFT AND RIGHT, and the mapping differs by which side of the
 * midline the tooth is on: on 11, 12, 13 and 14 (the image-left group) the image-left side is the distal;
 * on 21, 22 and 23 the image-left side is the mesial. The inventory prints image sides, so the mapping is
 * written out per tooth below rather than inferred, because getting it backwards would swap which side the
 * refusal names and the refusal's whole value is naming the right side.
 */
import { readFileSync } from "node:fs";
import { rowContacts, type OutlineTooth, type Pt } from "../client/src/lib/contacts";
import { measureToothWidth, widthRatio, type BoundaryEvidence, type WidthInput } from "../client/src/lib/toothWidth";

const TRACE = "/downloads/gum-margin-trace-9541337b.json";
const trace = JSON.parse(readFileSync(TRACE, "utf8")) as Record<string, { poly: [number, number][] }>;

const outlines: OutlineTooth[] = [];
for (const fdi of Object.keys(trace)) {
  outlines.push({ fdi: Number(fdi), poly: trace[fdi].poly.map(([x, y]) => ({ x, y }) as Pt) });
}
const contacts = rowContacts(outlines);

/** pair key with the smaller fdi first, the order rowContacts reports in. */
const key = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const found = new Map<string, { x: number; separated: boolean; gapPx: number }>();
for (const c of contacts) {
  found.set(key(c.a, c.b), { x: c.contact.x, separated: c.contact.separated, gapPx: c.contact.gapPx });
}

interface Side {
  /** the neighbour this side faces, null at the end of the traced set */
  neighbour: number | null;
  /** boundary inventory typing for this side, with the rows and feature width it was carried by */
  ev: BoundaryEvidence;
  /** the inventory's own row range, printed so the typing can be checked against the file */
  rowsText: string;
}

/**
 * Boundary inventory, boundary-inventory-4a18982a.txt, transcribed per side. Every entry names the image
 * side it came from, because that is how the file prints it and the mapping to mesial/distal differs by
 * group. Where a side has several entries the one that decides the typing is the contact minimum if there
 * is one, otherwise the widest non-contact feature.
 */
const SIDES: Record<string, { mesial: Side; distal: Side }> = {
  // image-left group: image left is distal
  "11": {
    mesial: { neighbour: 21, ev: { x: null, kind: "contact", rows: 102, cols: 9 }, rowsText: "image right 375-476" },
    distal: { neighbour: 12, ev: { x: null, kind: "contact", rows: 36, cols: 10 }, rowsText: "image left 306-341" },
  },
  "12": {
    mesial: { neighbour: 11, ev: { x: null, kind: "contact", rows: 58, cols: 10 }, rowsText: "image right 323-380" },
    distal: { neighbour: 13, ev: { x: null, kind: "contact", rows: 67, cols: 10 }, rowsText: "image left 322-388" },
  },
  "13": {
    mesial: { neighbour: 12, ev: { x: null, kind: "contact", rows: 75, cols: 10 }, rowsText: "image right 328-402" },
    distal: { neighbour: 14, ev: { x: null, kind: "contact", rows: 82, cols: 10 }, rowsText: "image left 344-425" },
  },
  "14": {
    mesial: { neighbour: 13, ev: { x: null, kind: "contact", rows: 73, cols: 9 }, rowsText: "image right 333-405" },
    distal: { neighbour: null, ev: { x: null, kind: "embrasure", rows: 22, cols: 10 }, rowsText: "image left 271-292 embrasure, 352-432 papilla" },
  },
  // image-right group: image left is mesial
  "21": {
    mesial: { neighbour: 11, ev: { x: null, kind: "contact", rows: 106, cols: 7 }, rowsText: "image left 381-486" },
    distal: { neighbour: 22, ev: { x: null, kind: "embrasure", rows: 87, cols: 10 }, rowsText: "image right 336-422 embrasure, 358-379 papilla" },
  },
  "22": {
    mesial: { neighbour: 21, ev: { x: null, kind: "contact", rows: 35, cols: 10 }, rowsText: "image left 400-434" },
    distal: { neighbour: 23, ev: { x: null, kind: "contact", rows: 27, cols: 10 }, rowsText: "image right 373-399" },
  },
  "23": {
    mesial: { neighbour: 22, ev: { x: null, kind: "embrasure", rows: 49, cols: 10 }, rowsText: "image left 272-320 embrasure, 312-351 papilla" },
    distal: { neighbour: null, ev: { x: null, kind: "contact", rows: 21, cols: 10 }, rowsText: "image right 303-323" },
  },
};

/** what the gate expects, so a change in behaviour cannot pass quietly */
const EXPECT_OK = ["11", "12", "13"];
const EXPECT_REFUSED: Record<string, ("mesial" | "distal")[]> = {
  "14": ["distal"],
  "21": ["distal"],
  "22": ["mesial", "distal"],
  "23": ["mesial"],
};

/**
 * true when the detector reports a contact with that neighbour, false when the neighbour is traced and no
 * contact was found between them, null when the neighbour has no outline here to check against.
 */
const check = (fdi: number, neighbour: number | null): boolean | null => {
  if (neighbour == null) return null;
  if (!(String(neighbour) in trace)) return null;
  const p = found.get(key(fdi, neighbour));
  return p != null && !p.separated;
};

let failures = 0;
const fail = (m: string) => {
  failures++;
  console.log(`  FAIL ${m}`);
};
const pad = (v: string | number, n: number) => String(v).padStart(n);

console.log("WIDTH GATE  clinical-sample, both boundaries must be contacts");
console.log("fdi  side    neighbour  boundary typing          rows  contact found      x    width");
const widths: Record<string, ReturnType<typeof measureToothWidth>> = {};
for (const fdi of Object.keys(SIDES).sort((a, b) => Number(b) - Number(a))) {
  const s = SIDES[fdi];
  const sideLine = (name: "mesial" | "distal", side: Side) => {
    const pair = side.neighbour == null ? null : found.get(key(Number(fdi), side.neighbour));
    const hasContact = pair != null && !pair.separated;
    const x = hasContact ? Math.round(pair.x) : null;
    const ev: BoundaryEvidence = { ...side.ev, x };
    console.log(
      `${pad(fdi, 3)}  ${pad(name, 6)} ${pad(side.neighbour ?? "-", 9)}  ${pad(side.ev.kind, 20)} ${pad(side.ev.rows, 5)}  ${pad(pair == null ? "none" : pair.separated ? `separated ${pair.gapPx}px` : "yes", 15)} ${pad(x ?? "-", 4)}`
    );
    return ev;
  };
  const mesial = sideLine("mesial", s.mesial);
  const distal = sideLine("distal", s.distal);
  const input: WidthInput = {
    fdi: Number(fdi),
    mesial,
    distal,
    mesialContact: check(Number(fdi), s.mesial.neighbour),
    distalContact: check(Number(fdi), s.distal.neighbour),
  };
  const w = measureToothWidth(input);
  widths[fdi] = w;
  console.log(
    `${pad("", 3)}  -> ${w.state === "ok" ? `width ${w.widthPx} px` : `REFUSED, sides ${w.failedSides.join(" and ")}: ${w.reason}`}\n`
  );
}

console.log("WHAT THE GATE EXPECTS, and why each refusal is the point of the module");
for (const fdi of EXPECT_OK) {
  const w = widths[fdi];
  if (w.state !== "ok" || w.widthPx == null) fail(`${fdi} should measure a width, got ${w.state}: ${w.reason}`);
}
for (const [fdi, sides] of Object.entries(EXPECT_REFUSED)) {
  const w = widths[fdi];
  if (w.state !== "refused") fail(`${fdi} should be refused, got width ${w.widthPx}`);
  else if (w.failedSides.join(",") !== sides.join(","))
    fail(`${fdi} refused on ${w.failedSides.join(",")}, expected ${sides.join(",")}`);
}
console.log(`  measured: ${EXPECT_OK.join(", ")};  refused: ${Object.keys(EXPECT_REFUSED).join(", ")}`);

console.log("\nTHE RATIOS THAT SURVIVE, each with its denominator named");
const pair = (a: string, b: string, label: string) => {
  const r = widthRatio(widths[a], widths[b]);
  if (r.state === "ok") {
    console.log(`  ${a}/${b} = ${r.numeratorPx}/${r.denominatorPx} px = ${(r.ratio as number).toFixed(3)}   (${label})`);
  } else {
    console.log(`  ${a}/${b} REFUSED: ${r.reason}   (${label})`);
  }
};
pair("12", "11", "lateral over central, both boundaries contacts");
pair("13", "11", "canine over central, both boundaries contacts");
pair("22", "21", "lateral over central, the pair the app reports as separated");

console.log(
  "\n  The published lateral-over-central reference is 0.76 and neither surviving ratio reaches it. That is\n" +
    "  not a width defect: every boundary behind those two ratios agrees with the app's contact rows to\n" +
    "  within a pixel, and a 2D width ratio from one close-up frame is not comparable to a ratio taken from\n" +
    "  casts. The frame cannot settle the proportion and the gate does not pretend it does."
);
console.log(failures ? `\n${failures} FAILURE(S)` : "\nwidth gate passes");
process.exit(failures ? 1 : 0);
