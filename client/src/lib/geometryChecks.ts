/**
 * Geometry checks over the outlines the finder already produced. Our own code: no model, no weights, no licence.
 *
 * The point is to catch the failures we keep seeing instead of letting them pass as a clean result: an outline that
 * runs into its neighbour, one mask that swallowed two teeth, a gap that could be a missing tooth or a boundary we
 * could not locate, and a width order that contradicts the outward taper every upper front row has.
 *
 * Every check is a statement about the outlines, not about the mouth: a gap is reported as "missing tooth or a
 * boundary we could not locate", never as a diagnosis. The thresholds are engineering choices, stated here so a
 * reviewer can change them, and none of them ever adds a tooth or moves an outline.
 */

export interface GeoTooth {
  id: number;
  /** centre x, in frame pixels */
  cx: number;
  /** outline width in px */
  bw: number;
  /** outline height in px */
  bh: number;
}

export type GeoCode = "sliver" | "merged" | "overlap" | "gap" | "order";

export interface GeoIssue {
  code: GeoCode;
  /** one short sentence, safe to show on the report */
  label: string;
  /** the ids of the outlines the issue is about */
  teeth: number[];
}

/** An outline narrower than this share of the row's median width is a sliver, not a tooth. */
export const GEO_SLIVER_FACTOR = 0.35;
/** An outline wider than this share of the median is treated as two teeth in one mask. */
export const GEO_MERGED_FACTOR = 1.6;
/** Neighbours whose boxes overlap by more than this share of the narrower one are running into each other. */
export const GEO_OVERLAP_SHARE = 0.15;
/** A space between neighbours wider than this share of the median width is a gap worth naming. */
export const GEO_GAP_FACTOR = 0.55;
/** A tooth further from the midline may be this much wider than an inner one before the order is questioned. */
export const GEO_ORDER_TOLERANCE = 1.2;

const median = (v: number[]): number => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const r1 = (x: number) => Math.round(x * 10) / 10;

/** All geometry issues in one row of outlines, left to right. Empty means nothing contradicted itself. */
export function geometryChecks(teeth: GeoTooth[]): GeoIssue[] {
  const row = teeth.filter((t) => t.bw > 0).sort((a, b) => a.cx - b.cx);
  if (row.length < 3) return [];
  // Reference width: the median of the middle outlines only (up to 4 around the row's centre). Teeth at the ends are
  // the narrowest and the least reliable (shadowed corners give small spurious outlines), and they used to drag the
  // median down so two correct central outlines read as "spanning two teeth" (seen on a live capture, 45 px against 28).
  const k = Math.min(row.length, 4);
  const lo = Math.floor((row.length - k) / 2);
  const med = median(row.slice(lo, lo + k).map((t) => t.bw));
  if (!(med > 0)) return [];
  const out: GeoIssue[] = [];

  for (const t of row) {
    if (t.bw < GEO_SLIVER_FACTOR * med) {
      out.push({ code: "sliver", label: `Outline ${t.id} is ${r1(t.bw)} px wide against a median of the middle outlines of ${r1(med)} px: too narrow to be a whole tooth, so it is a sliver of one or an edge`, teeth: [t.id] });
    } else if (t.bw > GEO_MERGED_FACTOR * med) {
      out.push({ code: "merged", label: `Outline ${t.id} is ${r1(t.bw)} px wide against a median of the middle outlines of ${r1(med)} px: it probably spans two teeth`, teeth: [t.id] });
    }
  }

  for (let i = 0; i + 1 < row.length; i += 1) {
    const a = row[i];
    const b = row[i + 1];
    const overlap = a.cx + a.bw / 2 - (b.cx - b.bw / 2);
    const gap = b.cx - b.bw / 2 - (a.cx + a.bw / 2);
    if (overlap > GEO_OVERLAP_SHARE * Math.min(a.bw, b.bw)) {
      out.push({ code: "overlap", label: `Outlines ${a.id} and ${b.id} overlap by ${r1(overlap)} px: one of the two has run into its neighbour`, teeth: [a.id, b.id] });
    } else if (gap > GEO_GAP_FACTOR * med) {
      out.push({ code: "gap", label: `A ${r1(gap)} px space between outlines ${a.id} and ${b.id}: either a tooth the finder did not find or a boundary it could not place`, teeth: [a.id, b.id] });
    }
  }

  // Width order: from the midline outward the row should get narrower. The midline is taken between the two middle
  // outlines, which needs no face and no assumption about how many teeth were found.
  const mid = row.length % 2 ? row[(row.length - 1) / 2].cx : (row[row.length / 2 - 1].cx + row[row.length / 2].cx) / 2;
  const sides = [row.filter((t) => t.cx < mid).sort((a, b) => b.cx - a.cx), row.filter((t) => t.cx >= mid).sort((a, b) => a.cx - b.cx)];
  for (const side of sides) {
    for (let i = 0; i + 1 < side.length; i += 1) {
      const inner = side[i];
      const outer = side[i + 1];
      if (outer.bw > GEO_ORDER_TOLERANCE * inner.bw) {
        out.push({ code: "order", label: `Outline ${outer.id} (${r1(outer.bw)} px) is wider than the outline inside it, ${inner.id} (${r1(inner.bw)} px): the row does not taper outward as an upper front row does, so one of the two widths is probably wrong`, teeth: [inner.id, outer.id] });
      }
    }
  }
  return out;
}

/** One line for the report. */
export function geometrySummary(issues: GeoIssue[]): string {
  if (!issues.length) return "No geometry contradiction was found between the outlines.";
  const by = (c: GeoCode) => issues.filter((i) => i.code === c).length;
  const parts = [by("overlap") ? `${by("overlap")} overlapping` : "", by("merged") ? `${by("merged")} spanning two teeth` : "", by("gap") ? `${by("gap")} gap` : "", by("sliver") ? `${by("sliver")} sliver` : "", by("order") ? `${by("order")} width-order` : ""].filter(Boolean);
  return `${issues.length} geometry ${issues.length === 1 ? "check" : "checks"} did not pass: ${parts.join(", ")}. Each is named in the list below; none of them changes a number.`;
}
