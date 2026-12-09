/**
 * Imported outlines as PROPOSALS: the app side of the seam.
 *
 * The finder puts an outline on 42 of 46 teeth from the photograph alone, and none of that is in the app. This module is the
 * app-side half: it reads a JSON of outlines (polygon points in photo pixels, plus each outline's box), refuses what it
 * cannot place, names a proposal from the app's OWN midline where the page has one, and reports overlaps between proposals.
 *
 * Three rules, and they are the point of the file:
 *
 *   1. A proposal is not a measurement. Nothing here returns a width, a ratio or a finding, and no caller may feed a
 *      proposal into the design, the resolved values or the report. A proposal is a shape the dentist looks at and, if he
 *      accepts it, edits himself.
 *   2. A name comes only from the midline the app already computes. With no midline the proposal stays unnamed, because a
 *      number invented from a guessed midline is a claim about which tooth it is, and that is exactly what this file must
 *      not make.
 *   3. What cannot be placed is named, not dropped: every refusal carries the index and the reason, so a caller can show
 *      "3 of 46 outlines were refused" with the reasons instead of quietly drawing 43.
 */
import { LIP_STEP } from "./autoDesign";
import { overlapFraction, type Pt } from "./contourEdit";
import { nameSlots, type Detection } from "./toothSlots";

export interface ProposalBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Proposal {
  /** the outline, in photo pixels */
  pts: Pt[];
  /** the outline's box; taken from the JSON when given, computed from the points otherwise */
  box: ProposalBox;
  /** the FDI slot the app's own midline gives it, or null when the page has no midline to name it from */
  name: number | null;
  /** where the outline came from, as the JSON said. Printed beside it so a reader never takes it for the app's own trace. */
  source: string;
}

export interface Rejection {
  /** index in the JSON's outlines array */
  index: number;
  reason: string;
}

export interface ParseResult {
  proposals: Proposal[];
  rejected: Rejection[];
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function pointsOf(raw: unknown): Pt[] | string {
  if (!Array.isArray(raw)) return "no points array";
  const out: Pt[] = [];
  for (const p of raw) {
    if (Array.isArray(p) && p.length >= 2 && isNum(p[0]) && isNum(p[1])) out.push({ x: p[0], y: p[1] });
    else if (p && typeof p === "object" && isNum((p as Pt).x) && isNum((p as Pt).y)) out.push({ x: (p as Pt).x, y: (p as Pt).y });
    else return "a point that is not a finite x/y pair";
  }
  return out;
}

function boxOf(raw: unknown, pts: Pt[]): ProposalBox {
  if (raw && typeof raw === "object") {
    const b = raw as Record<string, unknown>;
    if (isNum(b.x0) && isNum(b.y0) && isNum(b.x1) && isNum(b.y1)) return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
  }
  // No box in the file: the outline's own extent, so a caller always has one and never has to guess.
  return {
    x0: Math.min(...pts.map((p) => p.x)),
    y0: Math.min(...pts.map((p) => p.y)),
    x1: Math.max(...pts.map((p) => p.x)),
    y1: Math.max(...pts.map((p) => p.y)),
  };
}

/**
 * Read a proposals document. `frame` is the loaded photo's size in pixels: a point outside it cannot be drawn on this photo,
 * so that outline is refused rather than clipped, because a clipped outline is a shape the finder never produced.
 */
export function parseProposals(text: string, frame: { width: number; height: number }): ParseResult {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { proposals: [], rejected: [{ index: -1, reason: `the file is not JSON (${(e as Error).message})` }] };
  }
  const list = Array.isArray(doc) ? doc : (doc && typeof doc === "object" && Array.isArray((doc as { outlines?: unknown }).outlines) ? (doc as { outlines: unknown[] }).outlines : null);
  if (!list) return { proposals: [], rejected: [{ index: -1, reason: "the file has no outlines array" }] };

  const proposals: Proposal[] = [];
  const rejected: Rejection[] = [];
  list.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") {
      rejected.push({ index, reason: "not an object" });
      return;
    }
    const o = raw as Record<string, unknown>;
    const pts = pointsOf(o.points ?? o.pts);
    if (typeof pts === "string") {
      rejected.push({ index, reason: pts });
      return;
    }
    if (pts.length < 3) {
      rejected.push({ index, reason: `only ${pts.length} points, and an outline needs at least 3` });
      return;
    }
    const outside = pts.find((p) => p.x < 0 || p.y < 0 || p.x > frame.width || p.y > frame.height);
    if (outside) {
      rejected.push({ index, reason: `a point at (${Math.round(outside.x)}, ${Math.round(outside.y)}) is outside the ${frame.width} by ${frame.height} photo` });
      return;
    }
    const box = boxOf(o.box, pts);
    if (!(box.x1 > box.x0) || !(box.y1 > box.y0)) {
      rejected.push({ index, reason: "the outline has no area" });
      return;
    }
    proposals.push({ pts, box, name: null, source: typeof o.source === "string" && o.source.trim() ? o.source.trim() : "imported outlines" });
  });
  return { proposals, rejected };
}

/**
 * Name each proposal from the app's own midline, in the app's own slot vocabulary (`toothSlots.nameSlots`). With no midline
 * every proposal stays unnamed: a name is a claim about which tooth a shape is, and the app may only make it where it knows
 * where the middle of the row is.
 */
export function nameProposals(proposals: Proposal[], midlineX: number | null, slots = 3): Proposal[] {
  if (midlineX === null || !Number.isFinite(midlineX)) return proposals.map((p) => ({ ...p, name: null }));
  const right = proposals.filter((p) => (p.box.x0 + p.box.x1) / 2 < midlineX);
  const left = proposals.filter((p) => (p.box.x0 + p.box.x1) / 2 >= midlineX);
  const det = (p: Proposal, id: number): Detection => ({ id, x0: p.box.x0, x1: p.box.x1, top: p.box.y0, bottom: p.box.y1 });
  const named = new Map<Proposal, number | null>();
  for (const [side, group] of [["UR", right], ["UL", left]] as const) {
    const names = nameSlots(group.map((p, i) => det(p, i)), side, midlineX, slots);
    group.forEach((p, i) => named.set(p, names[i] ?? null));
  }
  return proposals.map((p) => ({ ...p, name: named.get(p) ?? null }));
}

/** Pairs whose outlines overlap, with the share of the smaller one covered. Reported, never removed: a proposal the dentist
 *  has not accepted is not corrected by the app. */
export function overlapPairs(proposals: Proposal[]): { a: number; b: number; share: number }[] {
  const out: { a: number; b: number; share: number }[] = [];
  for (let i = 0; i < proposals.length; i++) {
    for (let j = i + 1; j < proposals.length; j++) {
      const s = overlapFraction(proposals[i].pts, proposals[j].pts);
      if (s > 0) out.push({ a: i, b: j, share: s });
    }
  }
  return out;
}

/**
 * The enamel band, as a flag and never a gate.
 *
 * The test is autoDesign's own per-column enamel level (autoDesign.ts:118-140), not a fixed colour cut: for each column the
 * median redness of the shape's own pixels is that column's enamel level, and a pixel more than LIP_STEP redder than its
 * column's level reads lip. A fixed cut is what the first version of the clip got wrong: enamel scores about 90 on the warm
 * clinical sample and about 40 on the cool full-face capture, so one cut either misses the lip or eats the tooth.
 *
 * BAND_FLAG is 0.15, measured rather than liked. Across the finder's own 116 outlines on 11 frames the share runs
 * min 0, p25 0, median 0.1, p75 5.1, p90 17.4, max 28.4 percent; 67 sit at 1 percent or below, and 16 (14 percent) are above
 * 15. The shapes above it are the ones that climb onto gum. It flags a shape and never blocks a take: the app does not argue
 * with the dentist about what the tooth is.
 */
export const BAND_FLAG = 0.15;

export interface BandFrame {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const inside = (px: number, py: number, pts: Pt[]): boolean => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

/** The share of a shape's area whose pixels read lip, column by column, against each column's own enamel level. */
export function lipShare(pts: Pt[], src: BandFrame): { total: number; lip: number; share: number } {
  const cols = new Map<number, { score: number }[]>();
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(src.width - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(src.height - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!inside(x + 0.5, y + 0.5, pts)) continue;
      const k = (y * src.width + x) * 4;
      const score = src.data[k] - (src.data[k + 1] + src.data[k + 2]) / 2;
      const list = cols.get(x);
      if (list) list.push({ score });
      else cols.set(x, [{ score }]);
    }
  }
  let total = 0, lip = 0;
  for (const rows of cols.values()) {
    const sorted = rows.map((r) => r.score).sort((a, b) => a - b);
    const level = sorted[Math.floor(sorted.length / 2)];
    for (const r of rows) {
      total++;
      if (r.score > level + LIP_STEP) lip++;
    }
  }
  return { total, lip, share: total ? lip / total : 0 };
}

/** One short sentence for the page, or null when the shape sits inside the enamel band. */
export function bandNote(share: number): string | null {
  return share > BAND_FLAG ? `${Math.round(share * 100)}% of this shape reads lip` : null;
}
