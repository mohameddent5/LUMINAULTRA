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
import {
  measureToothWidth,
  widestSpan,
  widthRatio,
  type BoundaryEvidence,
  type RowSpan,
  type WidthInput,
} from "../client/src/lib/toothWidth";

const TRACE = "/downloads/gum-margin-trace-9541337b.json";
const trace = JSON.parse(readFileSync(TRACE, "utf8")) as Record<string, { poly: [number, number][] }>;

const outlines: OutlineTooth[] = [];
for (const fdi of Object.keys(trace)) {
  outlines.push({ fdi: Number(fdi), poly: trace[fdi].poly.map(([x, y]) => ({ x, y }) as Pt) });
}
const contacts = rowContacts(outlines);

/**
 * Every row of a traced outline, with its leftmost and rightmost column on that row.
 *
 * The outline is a closed contour, so the row's edges are where its edges cross that row: a row is scanned
 * and the crossings taken, rather than reading the vertices, because a vertex row is one row out of many and
 * reading vertices alone leaves most rows without both edges and reports a zero span on the rest.
 */
const ROWS = new Map<string, Map<number, { lo: number; hi: number }>>();
for (const fdi of Object.keys(trace)) {
  const poly = trace[fdi].poly;
  const ys = poly.map(([, y]) => y);
  const m = new Map<number, { lo: number; hi: number }>();
  for (let row = Math.floor(Math.min(...ys)); row <= Math.ceil(Math.max(...ys)); row++) {
    const xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      if ((y1 <= row && row < y2) || (y2 <= row && row < y1)) xs.push(x1 + ((row - y1) / (y2 - y1)) * (x2 - x1));
    }
    if (xs.length >= 2) m.set(row, { lo: Math.min(...xs), hi: Math.max(...xs) });
  }
  ROWS.set(fdi, m);
}

/** mesial is the image-right side on 11, 12, 13, 14 and the image-left side on 21, 22, 23 */
const MESIAL_IS_RIGHT: Record<string, boolean> = {
  "11": true,
  "12": true,
  "13": true,
  "14": true,
  "21": false,
  "22": false,
  "23": false,
};

/** the outline's own boundary column on every row it has one: the profile the widest span is taken over */
const profileFor = (fdi: string, side: "mesial" | "distal"): RowSpan[] => {
  const right = side === "mesial" ? MESIAL_IS_RIGHT[fdi] : !MESIAL_IS_RIGHT[fdi];
  const out: RowSpan[] = [];
  for (const [row, e] of ROWS.get(fdi) ?? []) out.push({ row, x: Math.round(right ? e.hi : e.lo) });
  return out.sort((a, b) => a.row - b.row);
};

/** the widest row of an outline, so a maximum over rows can be checked against the outline's bounding box */
const bboxWidth = (fdi: string): number => {
  const xs = trace[fdi].poly.map(([x]) => x);
  return Math.max(...xs) - Math.min(...xs);
};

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

/**
 * the row of the closest approach between a crown and any of its neighbours: for each contact, both teeth
 * are recorded, and the smallest gap wins, so the row is the one where the two crowns come closest.
 */
const contactRows = new Map<string, { row: number; gapPx: number }>();
for (const c of contacts) {
  const row = Math.round(c.contact.y);
  for (const fdi of [c.a, c.b]) {
    const k = String(fdi);
    const cur = contactRows.get(k);
    if (!cur || c.contact.gapPx < cur.gapPx) contactRows.set(k, { row, gapPx: c.contact.gapPx });
  }
}

console.log("WIDTH GATE  clinical-sample, both boundaries must be contacts");
console.log("fdi  side    neighbour  boundary typing          rows  contact found      x    width");
const widths: Record<string, ReturnType<typeof measureToothWidth>> = {};
for (const fdi of Object.keys(SIDES).sort((a, b) => Number(b) - Number(a))) {
  const s = SIDES[fdi];
  const sideLine = (name: "mesial" | "distal", side: Side) => {
    const pair = side.neighbour == null ? null : found.get(key(Number(fdi), side.neighbour));
    const hasContact = pair != null && !pair.separated;
    const x = hasContact ? Math.round(pair.x) : null;
    const ev: BoundaryEvidence = { ...side.ev, x, profile: profileFor(fdi, name) };
    console.log(
      `${pad(fdi, 3)}  ${pad(name, 6)} ${pad(side.neighbour ?? "-", 9)}  ${pad(side.ev.kind, 20)} ${pad(side.ev.rows, 5)}  ${pad(pair == null ? "none" : pair.separated ? `separated ${pair.gapPx}px` : "yes", 15)} ${pad(x ?? "-", 4)}`
    );
    return ev;
  };
  const mesial = sideLine("mesial", s.mesial);
  const distal = sideLine("distal", s.distal);
  const input: WidthInput = {
    fdi: Number(fdi),
    contactRow: contactRows.get(fdi)?.row ?? null,
    mesial,
    distal,
    mesialContact: check(Number(fdi), s.mesial.neighbour),
    distalContact: check(Number(fdi), s.distal.neighbour),
  };
  const w = measureToothWidth(input);
  widths[fdi] = w;
  if (w.state === "ok") {
    console.log(
      `${pad("", 3)}  -> width ${w.widthPx} px, the widest span over the ${w.widthRows} rows both boundaries were ` +
        `read on (${w.widthRowRange}); at the closest-gap row ${w.contactRow}, span ${w.contactRowPx} px; ` +
        `contact points ${w.contactPointPx} px apart, the figure earlier commits called the width\n`
    );
  } else {
    console.log(
      `${pad("", 3)}  -> REFUSED, sides ${w.failedSides.join(" and ")}: ${w.reason}\n`
    );
  }
}

console.log("THE WIDEST SPAN, and the bound that says where the renderer's numbers must come from");
const EXPECT_WIDEST: Record<string, number> = { "11": 214, "12": 128, "13": 129 };
const RENDERER: Record<string, number> = { "11": 233, "12": 133, "13": 134 };
for (const fdi of EXPECT_OK) {
  const w = widths[fdi];
  const box = bboxWidth(fdi);
  if (w.widthPx !== EXPECT_WIDEST[fdi])
    fail(`${fdi}: widest span ${w.widthPx}, expected ${EXPECT_WIDEST[fdi]}`);
  if (w.widthPx != null && w.widthPx > box)
    fail(`${fdi}: widest span ${w.widthPx} exceeds the outline's own bounding box ${box}, which no maximum over rows can do`);
  if (w.widthPx != null && w.contactRowPx != null && w.contactRowPx > w.widthPx)
    fail(`${fdi}: the span at the closest-gap row ${w.contactRowPx} exceeds the widest span ${w.widthPx}, which is impossible on one instrument`);
  console.log(
    `  ${pad(fdi, 3)} widest ${pad(w.widthPx ?? "-", 4)} over ${pad(w.widthRows, 3)} rows  at closest-gap row ${pad(w.contactRow ?? "-", 4)}: ${pad(w.contactRowPx ?? "-", 4)}  contact points ${pad(w.contactPointPx ?? "-", 4)}  ` +
      `outline bounding box ${pad(box, 4)}  the renderer's ${pad(RENDERER[fdi], 4)}` +
      (RENDERER[fdi] > box ? `  <- ${RENDERER[fdi] - box} px wider than the outline itself` : "")
  );
}
console.log(
  "\n  A maximum over rows cannot exceed the outline's bounding box, so the renderer's three widths are not a\n" +
    "  maximum over these outlines at any row set. They are measured on a different boundary: the renderer's own\n" +
    "  mask edges, which run wider than the traced outline. That is the remaining disagreement, and the row set\n" +
    "  is not it."
);

console.log(
  "\n  Both bounds are printed because on this frame the widest row is not always a contact row: the widest\n" +
    "  span is an upper bound on the crown width and the span at the closest-gap row is a lower bound.\n" +
    "  Narrowing to rows both sides type a contact gives an empty row set on 11, whose typed ranges 306-341 and\n" +
    "  375-476 do not overlap, so the inventory's row numbers still need checking against the outline's extent."
);

console.log("\nINJECTION: the maximum has to do work, so one row must give that row's span and not the answer");
for (const fdi of EXPECT_OK) {
  const one = widestSpan(profileFor(fdi, "mesial").slice(0, 1), profileFor(fdi, "distal").slice(0, 1));
  if (one == null) fail(`${fdi}: a single shared row should still give a span`);
  else if (one.widthPx === EXPECT_WIDEST[fdi] && one.rows === 1)
    console.log(`  note ${fdi}: one row happens to equal the widest span (${one.widthPx} px)`);
}
const trunc11 = widestSpan(profileFor("11", "mesial").slice(0, 1), profileFor("11", "distal").slice(0, 1));
console.log(
  `  11 over its first row only: ${trunc11?.widthPx} px over ${trunc11?.rows} row, against ${EXPECT_WIDEST["11"]} over ` +
    `${widths["11"].widthRows} rows. The count is reported with the number because they are different claims.`
);

console.log("\nWHAT THE GATE EXPECTS, and why each refusal is the point of the module");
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
  "\n  A ratio of two widths cannot validate the widths it is built from: a systematic error in the widths\n" +
    "  cancels in the ratio. 12/11 agreed to 0.001 between two implementations that were measuring different\n" +
    "  spans, so that agreement was never evidence and every ratio in this product inherits the limit.\n"
);
console.log(
  "\n  The published lateral-over-central reference is 0.76 and neither surviving ratio reaches it. Both are now\n" +
    "  measured against a definition, the widest span between the contact areas, rather than against each\n" +
    "  other, and the remaining disagreement with the renderer is its mask edges running 5 to 17 px wider\n" +
    "  than the traced outline. A 2D width ratio from one close-up frame is also not comparable to a ratio\n" +
    "  taken from casts. The frame cannot settle the proportion and the gate does not pretend it does."
);
console.log(failures ? `\n${failures} FAILURE(S)` : "\nwidth gate passes");
process.exit(failures ? 1 : 0);
