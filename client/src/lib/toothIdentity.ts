export type ToothCandidate = { cx: number; bx: number; bw: number };
export type IdentityStatus = "established" | "unconfirmed" | "failed";
export type ToothPosition = "UR canine" | "UR lateral" | "UR central" | "UL central" | "UL lateral" | "UL canine";
export type IdentityAssignment<T extends ToothCandidate> = { tooth: T; position: ToothPosition; fdi: number | null };
export type AnteriorIdentity<T extends ToothCandidate> = {
  status: IdentityStatus;
  reason: string;
  centralPair: [T, T] | null;
  selected: IdentityAssignment<T>[];
  excluded: T[];
};

const POSITIONS: ToothPosition[] = ["UR canine", "UR lateral", "UR central", "UL central", "UL lateral", "UL canine"];
const FDIS = [13, 12, 11, 21, 22, 23];
const ratio = (a: number, b: number) => Math.min(a, b) / Math.max(a, b);

/**
 * Identify exactly the six anterior detections from the adjacent width signature.
 * No reference-midline distance or brightness rank is used. The central pair must be
 * widest and close in width, and the immediate neighbour of each central must be narrower
 * than the pair. Every adjacent pair that has a detected tooth on each side is measured: the
 * loop used to start at index 2 and stop four from the end, so on a six-tooth row it measured
 * only the middle pair, and a row whose near-equal widest pair sat in slot 1 or slot 3 was
 * refused as "no unique adjacent widest central pair" without that pair ever being compared.
 * The end slots are measured now. They cannot be selected as the six anteriors, because there
 * is no room for two teeth beyond them on one side, so they refuse with a reason that says so.
 * The canines are not compared with the laterals: the canine is the wider of the two
 * (DSD_Dental_Domain_Guide: canine 7.0-8.0 mm, lateral 6.0-7.0 mm), so requiring the canine to
 * be the narrowest refused rows a dentist would call correct. Extra detections beyond either
 * canine are excluded.
 */
export function identifyAnterior<T extends ToothCandidate>(
  candidates: T[], options: { canineTracesUsable?: boolean } = {},
): AnteriorIdentity<T> {
  const sorted = candidates.filter(t => Number.isFinite(t.cx) && Number.isFinite(t.bw) && t.bw > 0).sort((a, b) => a.cx - b.cx);
  const fail = (reason: string): AnteriorIdentity<T> => ({ status: "failed", reason, centralPair: null, selected: [], excluded: sorted });
  if (sorted.length < 6) return fail("fewer than six usable upper-tooth detections");

  // i from 1 to length-3: every adjacent pair that has a detected tooth on each side. A pair at
  // i=1 or i=length-3 can be measured but cannot become the six anteriors (two teeth are needed
  // beyond the pair on each side), so it refuses below with a reason that says so.
  const pairs: { i: number; score: number; close: number; selectable: boolean }[] = [];
  for (let i = 1; i <= sorted.length - 3; i++) {
    const a = sorted[i], b = sorted[i + 1];
    const close = ratio(a.bw, b.bw);
    const mean = (a.bw + b.bw) / 2;
    const left1 = sorted[i - 1].bw, right1 = sorted[i + 2].bw;
    // One tooth deep on each side. The tooth two out is the canine, and the canine is normally
    // wider than its lateral, so ordering the two of them rejects correct rows.
    if (!(left1 < mean && right1 < mean)) continue;
    pairs.push({ i, score: mean * close, close, selectable: i >= 2 && i + 4 <= sorted.length });
  }
  const candidatesForCentral = pairs.filter((c) => c.close >= 0.95);
  const selectable = candidatesForCentral.filter((c) => c.selectable);
  if (selectable.length > 1) return fail("central-pair width signature is ambiguous");
  const describe = (c: { i: number }) => {
    const a = sorted[c.i], b = sorted[c.i + 1];
    return `${a.bw.toFixed(1)} and ${b.bw.toFixed(1)} px wide, ${((1 - ratio(a.bw, b.bw)) * 100).toFixed(1)}% apart`;
  };
  if (selectable.length === 0) {
    if (candidatesForCentral.length) {
      const best = candidatesForCentral.slice().sort((a, b) => b.score - a.score)[0];
      return fail(`the nearest pair close enough in width (${describe(best)}) sits at the end of the row, so there is no tooth beyond it on one side and the six anteriors are not in this row`);
    }
    if (pairs.length) {
      const closest = pairs.slice().sort((a, b) => b.close - a.close)[0];
      return fail(`the closest adjacent pair with a narrower tooth on each side is ${describe(closest)}, outside the 5% the central pair has to meet`);
    }
    return fail("no adjacent pair has a narrower tooth on both sides, so the central pair is not in this row");
  }

  const i = selectable[0].i;
  const six = sorted.slice(i - 2, i + 4);
  const centralRatio = ratio(six[2].bw, six[3].bw);
  if (centralRatio < 0.95) return fail("the central detections are not close enough in width");
  // Each lateral must be narrower than its central. The canines are deliberately not compared
  // with the laterals here either, for the reason given in the pair loop above.
  if (!(six[1].bw < six[2].bw && six[4].bw < six[3].bw)) {
    return fail("a lateral is not narrower than its central, so the selected pair is not the central pair");
  }
  const canineOkay = options.canineTracesUsable !== false;
  const status: IdentityStatus = canineOkay ? "established" : "unconfirmed";
  const reason = canineOkay
    ? "unique adjacent near-equal widest pair with a narrower neighbour on each side"
    : "width signature found, but a canine trace is not usable, so the canine-to-canine span is not established";
  return {
    status, reason, centralPair: [six[2], six[3]],
    selected: six.map((tooth, j) => ({ tooth, position: POSITIONS[j], fdi: status === "established" ? FDIS[j] : null })),
    excluded: sorted.filter(t => !six.includes(t)),
  };
}
