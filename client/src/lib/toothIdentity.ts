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
 * than the pair. The canines are not compared with the laterals: the canine is the wider
 * of the two (DSD_Dental_Domain_Guide: canine 7.0-8.0 mm, lateral 6.0-7.0 mm), so requiring
 * the canine to be the narrowest refused rows a dentist would call correct. Extra detections
 * beyond either canine are excluded.
 */
// TEMP DIAGNOSTIC (branch diag/canine-order-log): logs the row the gate is handed and the
// verdict it returns. Instrumentation only - no rule, sort or input change. Not for merge.
export function identifyAnterior<T extends ToothCandidate>(
  candidates: T[], options: { canineTracesUsable?: boolean } = {},
): AnteriorIdentity<T> {
  try {
    const w = candidates.filter(t => Number.isFinite(t.cx) && Number.isFinite(t.bw) && t.bw > 0).sort((a, b) => a.cx - b.cx).map(t => t.bw);
    const mx = w.length ? Math.max(...w) : 1;
    console.log(`[gate-row] in=${candidates.length} n=${w.length} widths=[${w.map(x => x.toFixed(1)).join(",")}] norm=[${w.map(x => (x / mx).toFixed(3)).join(",")}]`);
  } catch (e) { console.log("[gate-row] log failed", e); }
  const out = identifyAnteriorCore(candidates, options);
  try {
    console.log(`[gate-verdict] status=${out.status} reason="${out.reason}" selected=${out.selected.length} selectedWidths=[${out.selected.map(q => q.tooth.bw.toFixed(1)).join(",")}] excluded=${out.excluded.length}`);
  } catch (e) { console.log("[gate-verdict] log failed", e); }
  return out;
}

function identifyAnteriorCore<T extends ToothCandidate>(
  candidates: T[], options: { canineTracesUsable?: boolean } = {},
): AnteriorIdentity<T> {
  const sorted = candidates.filter(t => Number.isFinite(t.cx) && Number.isFinite(t.bw) && t.bw > 0).sort((a, b) => a.cx - b.cx);
  const fail = (reason: string): AnteriorIdentity<T> => ({ status: "failed", reason, centralPair: null, selected: [], excluded: sorted });
  if (sorted.length < 6) return fail("fewer than six usable upper-tooth detections");

  const candidatesForCentral: { i: number; score: number }[] = [];
  for (let i = 2; i <= sorted.length - 4; i++) {
    const a = sorted[i], b = sorted[i + 1];
    const close = ratio(a.bw, b.bw);
    if (close < 0.95) continue;
    const mean = (a.bw + b.bw) / 2;
    const left1 = sorted[i - 1].bw, right1 = sorted[i + 2].bw;
    // One tooth deep on each side. The tooth two out is the canine, and the canine is normally
    // wider than its lateral, so ordering the two of them rejects correct rows.
    const monotone = left1 < mean && right1 < mean;
    if (!monotone) continue;
    candidatesForCentral.push({ i, score: mean * close });
  }
  if (candidatesForCentral.length !== 1) return fail(candidatesForCentral.length ? "central-pair width signature is ambiguous" : "no unique adjacent widest central pair with a narrower neighbour on each side");


  const i = candidatesForCentral[0].i;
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
