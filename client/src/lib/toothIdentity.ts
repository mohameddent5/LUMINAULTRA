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
 * How far apart the two centrals may measure, as |a - b| / max.
 *
 * The old rule was 5 %, on the theory that two central incisors are the same width. Measured, they are not:
 * across these seventeen photographs the foundation auto-labeller's central pairs span 0.0 to 15.9 % apart,
 * median 5.6, with eight of sixteen inside 5 % and eight outside - the same band the app's own detections
 * show. A box edge lands where the mask ended, not where the tooth ends, so a 5 % band was worth 2 to 5 px
 * on these rows and had no headroom: every genuine pair sat at or beyond it.
 *
 * 20 % admits every pair observed (worst 15.9) with headroom, and still refuses a pair that differs by a
 * third - which is what a central mixed with a lateral looks like. It is safe to widen this far only because
 * the structure below now has to hold as well; on the old single-pair test a wide band would have named the
 * wrong tooth.
 */
const CENTRAL_PAIR_BAND = 0.20;
/** A lateral is never wider than its central. 5 % of slack for where the mask edge landed. */
const LATERAL_MAX = 1.05;
/** A canine may be wider than its lateral - 7.6 mm against 6.5 mm is 1.17 - but not by more than this. */
const CANINE_MAX = 1.30;
/** The pair has to be the row's widest teeth: neither may be beaten by a tooth outside the pair by more than this. */
const PAIR_MUST_BE_WIDEST = 0.90;

/**
 * Identify exactly the six anterior detections from the STRUCTURE of the row, not from one pair's ratio.
 *
 * Why this shape
 * --------------
 * The previous rule asked for one adjacent pair within 5 % whose neighbours are narrower. That single ratio
 * carried the whole decision, and it measures a box edge rather than a tooth: on the app's own rows the
 * pair sits 0 to 15.9 % apart, so the rule refused rows a dentist would call correct and its threshold had
 * no headroom at all. Two independent checks - the code reading and a foundation model over the same photos
 * - produced the same scatter, so the fault is the quantity, not the detector.
 *
 * What replaces it, in order:
 *   1. the pair must be the row's two widest teeth (within PAIR_MUST_BE_WIDEST of the widest outside it);
 *   2. the widths must fall away on both sides: a lateral no wider than its central (LATERAL_MAX), and a
 *      canine wider than its lateral only within CANINE_MAX, which is the published 7.6 / 6.5 mm step plus
 *      room for the mask edge;
 *   3. a narrower tooth must exist outside each of the pair, so a pair at the end of a row is refused;
 *   4. the pair itself must be within CENTRAL_PAIR_BAND.
 * More than one pair satisfying all of that is ambiguous, and an ambiguous row refuses: naming the wrong
 * tooth as a central is worse than drawing nothing.
 */
export function identifyAnterior<T extends ToothCandidate>(
  candidates: T[], options: { canineTracesUsable?: boolean } = {},
): AnteriorIdentity<T> {
  const sorted = candidates.filter(t => Number.isFinite(t.cx) && Number.isFinite(t.bw) && t.bw > 0).sort((a, b) => a.cx - b.cx);
  const fail = (reason: string): AnteriorIdentity<T> => ({ status: "failed", reason, centralPair: null, selected: [], excluded: sorted });
  if (sorted.length < 6) return fail("fewer than six usable upper-tooth detections");

  const ok: { i: number; score: number }[] = [];
  const notes: string[] = [];
  for (let i = 2; i <= sorted.length - 4; i++) {
    const a = sorted[i], b = sorted[i + 1];
    const pairMean = (a.bw + b.bw) / 2;
    const outside = [...sorted.slice(0, i), ...sorted.slice(i + 2)];
    const widestOutside = Math.max(...outside.map((t) => t.bw));
    if (pairMean < PAIR_MUST_BE_WIDEST * widestOutside) { notes.push(`pair ${a.bw}/${b.bw} is not the row's widest`); continue; }
    if (ratio(a.bw, b.bw) < 1 - CENTRAL_PAIR_BAND) { notes.push(`pair ${a.bw}/${b.bw} differs by more than ${Math.round(CENTRAL_PAIR_BAND * 100)}%`); continue; }
    // structure: from the pair outward, lateral then canine, each side
    const side = (sgn: -1 | 1) => {
      const lat = sgn < 0 ? sorted[i - 1] : sorted[i + 2];
      const can = sgn < 0 ? sorted[i - 2] : sorted[i + 3];
      const cen = sgn < 0 ? a : b;
      return lat.bw <= LATERAL_MAX * cen.bw && can.bw <= CANINE_MAX * lat.bw;
    };
    if (!side(-1) || !side(1)) { notes.push(`widths do not fall away from pair ${a.bw}/${b.bw}`); continue; }
    // a narrower tooth outside each of the pair (already implied by the structure, kept explicit)
    if (!(sorted[i - 1].bw < a.bw && sorted[i + 2].bw < b.bw)) { notes.push(`no narrower tooth outside pair ${a.bw}/${b.bw}`); continue; }
    ok.push({ i, score: pairMean * ratio(a.bw, b.bw) });
  }

  if (ok.length > 1) return fail("more than one adjacent pair fits the row's width structure, so the central pair is ambiguous");
  if (!ok.length) {
    return fail(notes.length ? `no adjacent pair fits the row's width structure: ${notes[0]}` : "no adjacent pair fits the row's width structure");
  }

  const i = ok[0].i;
  const six = sorted.slice(i - 2, i + 4);
  const centralRatio = ratio(six[2].bw, six[3].bw);
  if (centralRatio < 1 - CENTRAL_PAIR_BAND) return fail("the central detections are not close enough in width");
  if (!(six[1].bw <= LATERAL_MAX * six[2].bw && six[4].bw <= LATERAL_MAX * six[3].bw)) {
    return fail("a lateral is wider than its central, so the selected pair is not the central pair");
  }
  const canineOkay = options.canineTracesUsable !== false;
  const status: IdentityStatus = canineOkay ? "established" : "unconfirmed";
  const reason = canineOkay
    ? `the two widest adjacent teeth (${six[2].bw} and ${six[3].bw} px) with the row's widths falling away on both sides`
    : "width structure found, but a canine trace is not usable, so the canine-to-canine span is not established";
  return {
    status, reason, centralPair: [six[2], six[3]],
    selected: six.map((tooth, j) => ({ tooth, position: POSITIONS[j], fdi: status === "established" ? FDIS[j] : null })),
    excluded: sorted.filter(t => !six.includes(t)),
  };
}
