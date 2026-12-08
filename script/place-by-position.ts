/**
 * Position placement, printed rather than decided.
 *
 * Main's rule: the frame of reference is built from the teeth that PASSED the gates, and only those; then every
 * remaining detection is placed at its expected slot against that frame of reference, not by rank. A slot with nothing
 * in it stays empty.
 *
 * No threshold is shipped here. For each detection the print gives the expected centre of every slot, which slot is
 * nearest, and the margin between the nearest and the runner-up, because a placement that wins by 3 px is a coin toss
 * and should not be allowed to look like a decision.
 *
 * Run: npx tsx script/place-by-position.ts
 */
export type Det = { id: number; x0: number; x1: number; top: number; bottom: number };

const centre = (d: Det) => (d.x0 + d.x1) / 2;

/** Midline and scale from the qualifying teeth: the two widest are the centrals, the midline is the midpoint between
 *  their facing edges, and the scale is their mean width. */
export function frameOfReference(qualifying: Det[]) {
  const byWidth = [...qualifying].sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0));
  const [a, b] = byWidth;
  if (!b) return null;
  const [l, r] = a.x0 < b.x0 ? [a, b] : [b, a];
  return { midline: (l.x1 + r.x0) / 2, scale: ((a.x1 - a.x0) + (b.x1 - b.x0)) / 2, from: [l.id, r.id] as number[], gap: r.x0 - l.x1 };
}

/** Expected centre per slot walking outward from the midline. Ratios: central 1, lateral 0.6, canine 0.68, which are the
 *  proportions this frame's own lateral shows (108/182.5 = 0.59) and the canine prior we have used all day. They are a
 *  prior, not a measurement, and the print shows what a mis-stated prior costs. */
const RATIO = [1, 0.6, 0.68];

export function place(dets: Det[], side: "UR" | "UL", ref: { midline: number; scale: number }) {
  const expected: { fdi: number; centre: number }[] = [];
  let walked = 0;
  RATIO.forEach((rt, i) => {
    const w = ref.scale * rt;
    expected.push({ fdi: (side === "UR" ? 10 : 20) + i + 1, centre: side === "UR" ? ref.midline - walked - w / 2 : ref.midline + walked + w / 2 });
    walked += w;
  });
  return dets.map((d) => {
    const c = centre(d);
    const ranked = expected.map((e) => ({ ...e, dist: Math.abs(c - e.centre) })).sort((p, q) => p.dist - q.dist);
    return { det: d, nearest: ranked[0], runnerUp: ranked[1], margin: ranked[1].dist - ranked[0].dist, ranked };
  });
}

const dets: Det[] = [
  { id: 1, x0: 170, x1: 232, top: 190, bottom: 287 }, // 14
  { id: 2, x0: 225, x1: 335, top: 185, bottom: 289 }, // 13
  { id: 3, x0: 327, x1: 435, top: 188, bottom: 317 }, // 12
  { id: 4, x0: 432, x1: 612, top: 195, bottom: 342 }, // 11
  { id: 5, x0: 605, x1: 790, top: 185, bottom: 332 }, // 21
  { id: 6, x0: 825, x1: 912, top: 255, bottom: 332 }, // 22, fails the arch test
  { id: 7, x0: 852, x1: 977, top: 150, bottom: 254 }, // 23, canine, cut mask
  { id: 8, x0: 965, x1: 1025, top: 245, bottom: 317 }, // 24, fails the arch test
];

// the gates: 14, 12, 11, 21 pass the arch test on clinical-sample; 13 and 23 are cut canines (kept, unreadable arch);
// 22 and 24 fail the arch test and are dropped as detections.
const qualifying = [1, 3, 4, 5].map((id) => dets.find((d) => d.id === id)!);
const ref = frameOfReference(qualifying)!;
console.log(`frame of reference from detections ${ref.from.join(", ")}: midline ${ref.midline.toFixed(1)}, scale ${ref.scale.toFixed(1)}, central gap ${ref.gap.toFixed(0)} px`);

for (const side of ["UR", "UL"] as const) {
  const onSide = dets.filter((d) => (side === "UR" ? centre(d) < ref.midline : centre(d) > ref.midline));
  console.log(`\n${side}: ${onSide.length} detections`);
  for (const r of place(onSide, side, ref)) {
    console.log(
      `  det ${r.det.id} (x${r.det.x0}-${r.det.x1}, centre ${centre(r.det).toFixed(0)}) -> nearest ${r.nearest.fdi} at ${r.nearest.dist.toFixed(0)} px, ` +
      `runner-up ${r.runnerUp.fdi} at ${r.runnerUp.dist.toFixed(0)} px, margin ${r.margin.toFixed(0)} px ` +
      `(${(r.margin / ref.scale).toFixed(2)} of the central's width)`,
    );
  }
}
