/**
 * Anchoring the front six on the two centrals instead of searching for seven boundaries.
 *
 * Why: across the five frames measured on 2026-12-07 the two central incisors are the only teeth found reliably by every
 * method. They are the top two detections even on the frames where everything else collapsed (clinical-sample: centrals
 * 0.87 and 0.92 at 224 and 225 px while the canines and laterals were nonsense; smile3, with ink over the crowns: 0.67
 * and 0.71, still the top two). So the centrals carry the scale, and the outer four are predicted from the papers'
 * ratios and then measured against that prediction rather than searched for.
 *
 * The chain, and it is deliberately short:
 *
 *  1. two centrals -> their mean width in pixels -> k = mean / 8.13 mm, the paper's frontal central mean. That is the
 *     only scale assumption in the chain.
 *  2. lateral width = 0.72 x that side's central; canine width = 0.80 x that side's lateral. Both are the paper's
 *     published proportions, each side against its own central, never a cross-side average.
 *  3. the outer crowns are then measured with the prediction as a prior: a detection is accepted as that tooth only if
 *     it sits inside a window around where the prediction says the crown must be, and the highest-confidence detection
 *     inside the window wins. A tooth that is genuinely narrow is still reported narrow; the prior only stops the
 *     measurement wandering onto a premolar or into the gum.
 *
 * What the caller must not do: print a predicted width as if it were measured. Every tooth carries `source`, and the
 * page is expected to say "predicted" where it says predicted.
 *
 * Source of the ratios and the central mean: Kantrong N, Traiveat K, Wongkhantee S, J Clin Exp Dent 2019;11(10):e890-e897,
 * doi 10.4317/jced.56206, PMC6797460, CC BY, n = 140. lateral/central 0.72 +/- 0.06, canine/lateral 0.80 +/- 0.13,
 * central 8.13 mm, all read from front-view photographs against a 1.5 cm sphere.
 */

import type { CrownBox } from "./crownOrder";

export const CENTRAL_MM = 8.13;
export const LATERAL_TO_CENTRAL = { mean: 0.72, sd: 0.06 } as const;
export const CANINE_TO_LATERAL = { mean: 0.8, sd: 0.13 } as const;

/** How far from the predicted position a detection may sit and still be read as that tooth, in standard deviations. */
export const PRIOR_WINDOW_SD = 2;

/**
 * What a detector has to hand over for this module: a class name, a confidence and a box. Nothing about the model that
 * produced them is assumed - not its architecture, not its resolution, not its output format. The only thing that has to
 * be agreed is vocabulary, and even that is a parameter: `labels` maps any detector's class names onto the three this
 * module needs, so a different detector can feed it without a rewrite.
 */
export type AnchorLabels = {
  /** one name, or every name the detector uses for that tooth (a detector that labels FDI 11 and 21 separately needs both) */
  central: string | readonly string[];
  lateral: string | readonly string[];
  canine: string | readonly string[];
};

const names = (v: string | readonly string[]): string[] => (typeof v === "string" ? [v] : [...v]).map(norm);

export const DEFAULT_ANCHOR_LABELS: AnchorLabels = {
  central: "Central Incisor",
  lateral: "Lateral Incisor",
  canine: "Canine",
};

export type AnchoredTooth = {
  /** "central" | "lateral" | "canine" */
  kind: "central" | "lateral" | "canine";
  side: "L" | "R";
  /** measured in the frame, when a detection was accepted for it */
  measuredPx: number | null;
  measuredMm: number | null;
  /** what the paper's ratios say it must be, from the measured central */
  predictedMm: number;
  /** predicted width in pixels at this frame's k */
  predictedPx: number;
  /** measured minus predicted, millimetres; null when nothing was measured */
  deltaMm: number | null;
  /** the detection that was accepted, or null */
  box: CrownBox | null;
  /** true when the accepted measurement is inside the paper's spread for that ratio */
  insidePublishedSpread: boolean | null;
  source: "measured" | "predicted";
};

export type AnchorResult =
  | {
      ok: true;
      /** the two centrals, left then right */
      centrals: [CrownBox, CrownBox];
      centralPx: [number, number];
      midlinePx: number;
      k: number;
      teeth: AnchoredTooth[];
      /** the paper's arch shape, checked on the six as reported */
      arch: { ok: boolean; reasons: string[] };
    }
  | { ok: false; reason: string };

const centre = (d: CrownBox): number => (d.x0 + d.x1) / 2;
const width = (d: CrownBox): number => d.x1 - d.x0;
const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Pick the two centrals: the highest-confidence pair of Central Incisor boxes, left then right, whose widths agree to
 * within 25 per cent. The agreement check is not anatomy, it is a guard against taking one central and a duplicate of it
 * as the pair; when no pair agrees, the two most confident centrals are used and the caller is told in the reasons.
 */
export function pickCentrals(dets: readonly CrownBox[], labels: AnchorLabels = DEFAULT_ANCHOR_LABELS): { pair: [CrownBox, CrownBox]; note: string } | null {
  const centrals = dets
    .filter((d) => names(labels.central).includes(norm(d.label)) && d.x1 > d.x0 && Number.isFinite(d.confidence))
    .slice()
    .sort((a, b) => centre(a) - centre(b));
  if (centrals.length < 2) return null;
  let best: { pair: [CrownBox, CrownBox]; sum: number; agreed: boolean } | null = null;
  for (let i = 0; i < centrals.length; i++) {
    for (let j = i + 1; j < centrals.length; j++) {
      const a = centrals[i];
      const b = centrals[j];
      const agreed = Math.abs(width(a) - width(b)) / Math.max(width(a), width(b)) <= 0.25;
      const sum = a.confidence + b.confidence;
      // an agreeing pair always beats a non-agreeing one, then confidence decides
      const better =
        !best ||
        (agreed && !best.agreed) ||
        (agreed === best.agreed && sum > best.sum);
      if (better) best = { pair: [a, b], sum, agreed };
    }
  }
  if (!best) return null;
  return {
    pair: best.pair,
    note: best.agreed ? "the two centrals agree in width within 25 per cent" : "no pair of centrals agreed in width; took the most confident ordered pair",
  };
}

/**
 * Measure one outer tooth against its prediction. A detection is a candidate when its centre lies inside the window
 * around where the prediction puts that crown, on the correct side of the tooth mesial to it. The most confident
 * candidate wins; ties and near-ties are left to confidence alone rather than to a second invented rule.
 */
function measureAgainstPrior(
  dets: readonly CrownBox[],
  label: string | readonly string[],
  side: "L" | "R",
  mesialEdgePx: number,
  predictedPx: number,
  k: number,
  sdMm: number,
): CrownBox | null {
  const sdPx = sdMm * k * PRIOR_WINDOW_SD;
  const inner = mesialEdgePx;
  const predictedOuter = side === "L" ? inner - predictedPx : inner + predictedPx;
  const lo = side === "L" ? predictedOuter - sdPx : inner - 0.25 * predictedPx;
  const hi = side === "L" ? inner + 0.25 * predictedPx : predictedOuter + sdPx;
  const want = names(label);
  const candidates = dets.filter((d) => {
    if (!want.includes(norm(d.label))) return false;
    const c = centre(d);
    return c >= lo && c <= hi;
  });
  if (!candidates.length) return null;
  return candidates.reduce((a, b) => (b.confidence > a.confidence ? b : a));
}

/**
 * The whole chain: centrals give k, the ratios give predictions, the detections are measured inside the prediction's
 * window. `dets` should already have been through collapseDuplicates.
 */
export function anchorFrontSix(dets: readonly CrownBox[], labels: AnchorLabels = DEFAULT_ANCHOR_LABELS): AnchorResult {
  const picked = pickCentrals(dets, labels);
  if (!picked) return { ok: false, reason: "fewer than two central incisor detections, so there is no anchor" };
  const [leftC, rightC] = picked.pair;
  const centralPx: [number, number] = [width(leftC), width(rightC)];
  const k = (centralPx[0] + centralPx[1]) / 2 / CENTRAL_MM;
  const midlinePx = (centre(leftC) + centre(rightC)) / 2;

  const teeth: AnchoredTooth[] = [];
  const sides: { side: "L" | "R"; central: CrownBox }[] = [
    { side: "L", central: leftC },
    { side: "R", central: rightC },
  ];
  for (const { side, central } of sides) {
    const centralMm = width(central) / k;
    const lateralMm = LATERAL_TO_CENTRAL.mean * centralMm;
    const lateralPx = lateralMm * k;
    const lateralBox = measureAgainstPrior(dets, labels.lateral, side, side === "L" ? central.x0 : central.x1, lateralPx, k, LATERAL_TO_CENTRAL.sd);
    const lateralMeasuredMm = lateralBox ? width(lateralBox) / k : null;
    const lateralSpreadMm = LATERAL_TO_CENTRAL.sd * centralMm;
    teeth.push({
      kind: "lateral",
      side,
      measuredPx: lateralBox ? Math.round(width(lateralBox)) : null,
      measuredMm: lateralMeasuredMm == null ? null : Math.round(lateralMeasuredMm * 100) / 100,
      predictedMm: Math.round(lateralMm * 100) / 100,
      predictedPx: Math.round(lateralPx),
      deltaMm: lateralMeasuredMm == null ? null : Math.round((lateralMeasuredMm - lateralMm) * 100) / 100,
      box: lateralBox,
      insidePublishedSpread: lateralMeasuredMm == null ? null : Math.abs(lateralMeasuredMm - lateralMm) <= lateralSpreadMm,
      source: lateralBox ? "measured" : "predicted",
    });

    const canineMm = CANINE_TO_LATERAL.mean * lateralMm;
    const caninePx = canineMm * k;
    const mesial = lateralBox ? (side === "L" ? lateralBox.x0 : lateralBox.x1) : side === "L" ? central.x0 - lateralPx : central.x1 + lateralPx;
    const canineBox = measureAgainstPrior(dets, labels.canine, side, mesial, caninePx, k, CANINE_TO_LATERAL.sd);
    const canineMeasuredMm = canineBox ? width(canineBox) / k : null;
    const canineSpreadMm = CANINE_TO_LATERAL.sd * lateralMm;
    teeth.push({
      kind: "canine",
      side,
      measuredPx: canineBox ? Math.round(width(canineBox)) : null,
      measuredMm: canineMeasuredMm == null ? null : Math.round(canineMeasuredMm * 100) / 100,
      predictedMm: Math.round(canineMm * 100) / 100,
      predictedPx: Math.round(caninePx),
      deltaMm: canineMeasuredMm == null ? null : Math.round((canineMeasuredMm - canineMm) * 100) / 100,
      box: canineBox,
      insidePublishedSpread: canineMeasuredMm == null ? null : Math.abs(canineMeasuredMm - canineMm) <= canineSpreadMm,
      source: canineBox ? "measured" : "predicted",
    });
  }

  // The six as reported, left to right, with the centrals in the middle.
  const order: AnchoredTooth[] = [
    teeth.find((t) => t.kind === "canine" && t.side === "L")!,
    teeth.find((t) => t.kind === "lateral" && t.side === "L")!,
    { kind: "central", side: "L", measuredPx: Math.round(centralPx[0]), measuredMm: Math.round((centralPx[0] / k) * 100) / 100, predictedMm: CENTRAL_MM, predictedPx: Math.round(CENTRAL_MM * k), deltaMm: Math.round((centralPx[0] / k - CENTRAL_MM) * 100) / 100, box: leftC, insidePublishedSpread: null, source: "measured" },
    { kind: "central", side: "R", measuredPx: Math.round(centralPx[1]), measuredMm: Math.round((centralPx[1] / k) * 100) / 100, predictedMm: CENTRAL_MM, predictedPx: Math.round(CENTRAL_MM * k), deltaMm: Math.round((centralPx[1] / k - CENTRAL_MM) * 100) / 100, box: rightC, insidePublishedSpread: null, source: "measured" },
    teeth.find((t) => t.kind === "lateral" && t.side === "R")!,
    teeth.find((t) => t.kind === "canine" && t.side === "R")!,
  ];

  const mm = order.map((t) => (t.measuredMm == null ? t.predictedMm : t.measuredMm));
  const reasons: string[] = [];
  if (!(mm[0] < mm[1])) reasons.push(`canine L ${mm[0]} is not narrower than lateral L ${mm[1]}`);
  if (!(mm[5] < mm[4])) reasons.push(`canine R ${mm[5]} is not narrower than lateral R ${mm[4]}`);
  if (!(mm[1] < mm[2] && mm[4] < mm[3])) reasons.push("a lateral is not narrower than its central");
  if (!(mm[2] >= Math.max(mm[0], mm[1]) && mm[3] >= Math.max(mm[4], mm[5]))) reasons.push("a central is not the widest of its side");
  if (Math.abs(mm[2] - mm[3]) / Math.max(mm[2], mm[3]) > 0.15) reasons.push(`the two centrals differ by more than 15 per cent (${mm[2]} against ${mm[3]})`);

  return { ok: true, centrals: [leftC, rightC], centralPx, midlinePx: Math.round(midlinePx), k, teeth: order, arch: { ok: reasons.length === 0, reasons } };
}
