/**
 * The extent audit: where each measured crown actually is, and whether the row of its widest span is a
 * contact row.
 *
 * Three questions, all answered from the same two instruments the width gate uses, with nothing inferred:
 *   1  each outline's extent, as a row range and a column range, so the size of the thing being measured is
 *      on the page rather than implied
 *   2  the boundary inventory's typed row ranges for each side, beside the outline's own row extent, so a
 *      typed range that runs past the outline, or two typed ranges that do not overlap, is visible as a
 *      fact rather than discovered later
 *   3  the row of the widest span, and whether that row is a contact row, which decides whether a widest
 *      span is necessarily a span between contacts
 *
 * The inventory is parsed from /downloads/boundary-inventory-4a18982a.txt rather than transcribed, because a
 * transcription is a second chance to introduce an error into the thing being checked.
 */
import { readFileSync } from "node:fs";
import { rowContacts, type OutlineTooth, type Pt } from "../client/src/lib/contacts";

const TRACE = "/downloads/gum-margin-trace-9541337b.json";
const INVENTORY = "/downloads/boundary-inventory-4a18982a.txt";

const trace = JSON.parse(readFileSync(TRACE, "utf8")) as Record<string, { poly: [number, number][] }>;

interface RowSpan {
  lo: number;
  hi: number;
}
/** every row of an outline with its left and right crossing, so the row's span is the crown's width there */
const rowsOf = (poly: [number, number][]): Map<number, RowSpan> => {
  const ys = poly.map(([, y]) => y);
  const out = new Map<number, RowSpan>();
  for (let row = Math.floor(Math.min(...ys)); row <= Math.ceil(Math.max(...ys)); row++) {
    const xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      if ((y1 <= row && row < y2) || (y2 <= row && row < y1)) xs.push(x1 + ((row - y1) / (y2 - y1)) * (x2 - x1));
    }
    if (xs.length >= 2) out.set(row, { lo: Math.min(...xs), hi: Math.max(...xs) });
  }
  return out;
};

interface Typed {
  side: "left" | "right";
  from: number;
  to: number;
  kind: string;
  width: number;
}
/** the inventory's per-side segments, keyed by fdi, with the tooth's margin and outline bottom as it prints them */
const typed = new Map<string, { margin: number; bottom: number; segs: Typed[] }>();
{
  let cur: { margin: number; bottom: number; segs: Typed[] } | null = null;
  for (const line of readFileSync(INVENTORY, "utf8").split("\n")) {
    const head = line.match(/--- fdi (\d+)\s+margin (\d+)\s+outline bottom (\d+)/);
    if (head) {
      cur = { margin: Number(head[2]), bottom: Number(head[3]), segs: [] };
      typed.set(head[1], cur);
      continue;
    }
    const seg = line.match(/^\s+(left|right)\s+rows\s+(\d+)-(\d+)\s+([a-z ]+?)\s+contrast/);
    if (seg && cur) {
      const w = line.match(/width\s+(\d+)\s+cols/);
      cur.segs.push({ side: seg[1] as "left" | "right", from: Number(seg[2]), to: Number(seg[3]), kind: seg[4].trim(), width: Number(w?.[1] ?? 0) });
    }
  }
}

/** mesial is the image-right side on 11, 12, 13, 14 and the image-left side on 21, 22, 23 */
const MESIAL_IS_RIGHT: Record<string, boolean> = { "11": true, "12": true, "13": true, "14": true, "21": false, "22": false, "23": false };

const contacts = rowContacts(
  Object.keys(trace).map((fdi) => ({ fdi: Number(fdi), poly: trace[fdi].poly.map(([x, y]) => ({ x, y }) as Pt) })) as OutlineTooth[]
);
const contactRowsFor = (fdi: string) =>
  contacts
    .filter((c) => String(c.a) === fdi || String(c.b) === fdi)
    .map((c) => ({
      with: String(c.a) === fdi ? c.b : c.a,
      row: Math.round(c.contact.y),
      x: Math.round(c.contact.x * 10) / 10,
      gapPx: Math.round(c.contact.gapPx * 10) / 10,
      separated: c.contact.separated,
      band: c.contact.bandRows,
    }));

const pad = (v: string | number, n: number) => String(v).padStart(n);

console.log("EXTENT AUDIT  clinical-sample.png  outlines from gum-margin-trace-9541337b.json");
console.log("fdi  outline rows      outline cols      widest span   at row  span at that row");
for (const fdi of ["11", "12", "13", "14", "21", "22", "23"]) {
  const rows = rowsOf(trace[fdi].poly);
  const rowList = [...rows.keys()].sort((a, b) => a - b);
  const cols = [...rows.values()];
  const lo = Math.min(...cols.map((c) => c.lo));
  const hi = Math.max(...cols.map((c) => c.hi));
  let best = { row: 0, span: -1 };
  for (const [row, s] of rows) if (s.hi - s.lo > best.span) best = { row, span: s.hi - s.lo };
  console.log(
    `${pad(fdi, 3)}  ${pad(`${rowList[0]}-${rowList[rowList.length - 1]}`, 15)} ${pad(`${Math.round(lo)}-${Math.round(hi)}`, 16)} ${pad(Math.round(best.span), 8)}  ${pad(best.row, 7)}  ${pad(Math.round(rows.get(best.row)!.hi - rows.get(best.row)!.lo), 8)}`
  );
}

console.log("\nTHE WIDEST ROW AGAINST THE APP'S OWN CONTACT ROWS, and against the inventory's typed ranges");
for (const fdi of ["11", "12", "13", "14", "21"]) {
  const rows = rowsOf(trace[fdi].poly);
  let best = { row: 0, span: -1 };
  for (const [row, s] of rows) if (s.hi - s.lo > best.span) best = { row, span: s.hi - s.lo };
  const cs = contactRowsFor(fdi);
  const inv = typed.get(fdi);
  const mesialSide = MESIAL_IS_RIGHT[fdi] ? "right" : "left";
  const distalSide = MESIAL_IS_RIGHT[fdi] ? "left" : "right";
  const pick = (side: "left" | "right") => {
    const segs = (inv?.segs ?? []).filter((s) => s.side === side && s.kind === "contact minimum");
    if (!segs.length) return null;
    return segs.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
  };
  const mes = pick(mesialSide);
  const dis = pick(distalSide);
  const inside = (s: Typed | null) => (s ? best.row >= s.from && best.row <= s.to : false);
  const nearContact = cs.filter((c) => Math.abs(c.row - best.row) <= 2);
  console.log(
    `\n  ${fdi}  widest span ${Math.round(best.span)} px at row ${best.row} (cols ${Math.round(rows.get(best.row)!.lo)}-${Math.round(rows.get(best.row)!.hi)})`
  );
  console.log(
    `      outline rows ${Math.min(...rows.keys())}-${Math.max(...rows.keys())}, inventory says margin ${inv?.margin} outline bottom ${inv?.bottom}`
  );
  console.log(
    `      app contacts: ${cs.length ? cs.map((c) => `${c.with}@row ${c.row} gap ${c.gapPx}${c.separated ? " separated" : ""}`).join(", ") : "none"}`
  );
  console.log(
    `      inventory contact minima: mesial (image ${mesialSide}) ${mes ? `${mes.from}-${mes.to}` : "none"}, distal (image ${distalSide}) ${dis ? `${dis.from}-${dis.to}` : "none"}`
  );
  console.log(
    `      the widest row is ${inside(mes) ? "" : "NOT "}inside the mesial typed range, ${inside(dis) ? "" : "NOT "}inside the distal typed range, and ${nearContact.length ? `within 2 rows of the contact with ${nearContact.map((c) => c.with).join(", ")}` : "within 2 rows of no contact"}`
  );
  if (mes && dis) {
    const overlap = Math.max(0, Math.min(mes.to, dis.to) - Math.max(mes.from, dis.from) + 1);
    console.log(
      `      the two typed ranges overlap over ${overlap} rows${overlap ? "" : ` (${mes.from}-${mes.to} and ${dis.from}-${dis.to} are disjoint, so no row is typed a contact on both sides)`}`
    );
  }
}
