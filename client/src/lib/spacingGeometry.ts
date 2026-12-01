import type { TeethEngine } from "./smileEngine";

/**
 * Gaps between neighbouring upper teeth, as a share of the median tooth width. Geometry only, measured on his photos,
 * NOT validated and NOT from a paper (NEITHER-sourced thresholds): never a diagnosis.
 */
export type GapReading = { between: [number, number]; gap: number };

export function upperGaps(e: TeethEngine | null): GapReading[] {
  if (!e || e.teeth.length < 4) return [];
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const mh = med(e.teeth.map((t) => t.bh));
  const mc = med(e.teeth.map((t) => t.by + t.bh / 2));
  const row = e.teeth.filter((t) => Math.abs(t.by + t.bh / 2 - mc) < 0.6 * mh).sort((a, b) => a.bx - b.bx);
  if (row.length < 4) return [];
  const mw = med(row.map((t) => t.bw));
  const out: GapReading[] = [];
  for (let i = 0; i + 1 < row.length; i++) out.push({ between: [row[i].id, row[i + 1].id], gap: (row[i + 1].bx - (row[i].bx + row[i].bw)) / mw });
  return out;
}

export const LOW_SIDE_TEXT = "not enough visible detail at this side";

/**
 * Low-visibility ends of the upper row. The outermost tooth on a side is a thin sliver beside dark buccal shadow
 * on some photos (or the reading could not find it), so a gap measured against it is an artefact of the missing
 * detail, not a finding. An end tooth counts as low-visibility when it is clearly narrower or shorter than the
 * row's median tooth (under 70%), or when `weak` lists it (the per-tooth confidence rating, M10.3). Geometry only,
 * thresholds are our own choice, tested on his 3 raw photos and the dev set (docs/eval-log.md). Left/right are
 * left and right in the photo.
 */
export function lowVisibilitySides(teeth: { id?: number; bx: number; by: number; bw: number; bh: number }[], weak: number[] = []): { left: boolean; right: boolean } {
  const none = { left: false, right: false };
  if (teeth.length < 4) return none;
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const mh = med(teeth.map((t) => t.bh));
  const mc = med(teeth.map((t) => t.by + t.bh / 2));
  const row = teeth.filter((t) => Math.abs(t.by + t.bh / 2 - mc) < 0.6 * mh).sort((a, b) => a.bx - b.bx);
  if (row.length < 4) return none;
  const mw = med(row.map((t) => t.bw)), rh = med(row.map((t) => t.bh));
  const low = (t: (typeof row)[number]) => t.bw < 0.7 * mw || t.bh < 0.7 * rh || (t.id !== undefined && weak.includes(t.id));
  return { left: low(row[0]), right: low(row[row.length - 1]) };
}

export type SpacingNote = { kind: "space" | "missing"; between: [number, number]; extra: number; /** the pair touches an end tooth that is low-visibility: shown as unclear, never as a gap */ lowSide?: "left" | "right" };

export type CrowdingNote = { kind: "crowding"; between: [number, number]; extra: number };

/**
 * M2 crowding proxy: a pair whose boxes overlap the row's own median gap by more than 30% of a tooth
 * width (mirror of the spacing rule). Boxes of a curved arch already overlap, so this only fires when
 * one pair overlaps much more than its neighbours - rotation or crowding makes boxes overlap extra.
 * Own threshold, untested (no labeled crowding photo in the set), never a diagnosis.
 */
export function crowdingNotes(e: TeethEngine | null): CrowdingNote[] {
  const g = upperGaps(e);
  if (g.length < 3) return [];
  const m = [...g.map((x) => x.gap)].sort((a, b) => a - b)[Math.floor(g.length / 2)];
  return g
    .map((x) => ({ between: x.between, extra: x.gap - m }))
    .filter((x) => x.extra < -0.3)
    .map((x) => ({ kind: "crowding" as const, between: x.between, extra: x.extra }));
}

/**
 * Spacing is read against the row's own median gap (boxes of a curved arch overlap, so absolute gaps are negative:
 * -6 to -29% of tooth width on his 5 plain photos ex2, ex26, ex27, be3c1457 and the median offset stayed within 12%).
 * A pair more than 30% of a tooth width wider than the median gap is "possible spacing"; more than 70% is "possible
 * missing tooth". No photo of his has either yet, so the thresholds are untested NEITHER-sourced guesses.
 */
export function spacingNotes(e: TeethEngine | null, weak: number[] = []): SpacingNote[] {
  const g = upperGaps(e);
  if (g.length < 3) return [];
  const sides = lowVisibilitySides(e!.teeth, weak);
  const m = [...g.map((x) => x.gap)].sort((a, b) => a - b)[Math.floor(g.length / 2)];
  return g
    .map((x) => ({ between: x.between, extra: x.gap - m }))
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.extra > 0.3)
    .map(({ x, i }) => ({
      kind: x.extra > 0.7 ? ("missing" as const) : ("space" as const), between: x.between, extra: x.extra,
      lowSide: i === 0 && sides.left ? ("left" as const) : i === g.length - 1 && sides.right ? ("right" as const) : undefined,
    }));
}

/**
 * Which ends of the upper row lack visible detail. A side is "low" when its end tooth is a sliver (lowVisibilitySides)
 * or when the row stops well short of the mouth corner: the gap between the last detected tooth edge and the corner
 * of the mouth opening is more than END_REACH tooth widths, which means teeth that should be there were not seen
 * (or sit in dark buccal shadow). Nothing is invented: no tooth is added and the geometry is untouched. Without a
 * mouth opening (face not found) only the sliver test can fire. END_REACH was set on his 3 raw photos (corridors of
 * 1.1 to 2.3 tooth widths per side); no other photo with a mouth opening exists in the dev set, so it is untested
 * elsewhere. Left/right are left and right in the photo.
 */
export const END_REACH = 0.8;
export type EndSide = { low: boolean; reachTeeth: number | null };
export type EndSides = { left: EndSide; right: EndSide };
export function endSides(
  teeth: { id?: number; bx: number; by: number; bw: number; bh: number }[],
  region: { x0: number },
  mouth?: [{ x: number }, { x: number }] | null,
  weak: number[] = [],
): EndSides {
  const out: EndSides = { left: { low: false, reachTeeth: null }, right: { low: false, reachTeeth: null } };
  if (teeth.length < 4) return out;
  const sl = lowVisibilitySides(teeth, weak);
  out.left.low = sl.left; out.right.low = sl.right;
  if (mouth) {
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const mw = med(teeth.map((t) => t.bw));
    const first = Math.min(...teeth.map((t) => t.bx)), last = Math.max(...teeth.map((t) => t.bx + t.bw));
    const L = Math.min(mouth[0].x, mouth[1].x), R = Math.max(mouth[0].x, mouth[1].x);
    out.left.reachTeeth = Math.max(0, (region.x0 + first - L) / mw);
    out.right.reachTeeth = Math.max(0, (R - (region.x0 + last)) / mw);
    if (out.left.reachTeeth > END_REACH) out.left.low = true;
    if (out.right.reachTeeth > END_REACH) out.right.low = true;
  }
  return out;
}

export function endSideText(s: EndSides): string | null {
  const parts = [s.left.low ? "left" : "", s.right.low ? "right" : ""].filter(Boolean);
  if (!parts.length) return null;
  return `${LOW_SIDE_TEXT} (${parts.join(" and ")} side of the photo)`;
}
