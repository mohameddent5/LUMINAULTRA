/**
 * Metric measurement core for smile design.
 *
 * This module replaces the previous engine, which reported tooth and gingival
 * values that were actually derived from lip landmarks, plus two hard-coded
 * ratios and a hard-coded confidence table. Every value here is computed from
 * one of three real sources, and anything that cannot be measured is reported as
 * unavailable with a reason instead of being filled with a plausible number.
 *
 *   facial frame  face-mesh landmarks (normalised image coordinates)
 *   dentition     the 40-keypoint dental network output (see dentalNet.ts)
 *   scale         millimetre calibration (see clinicalScale.ts)
 *
 * Keypoint contract (verified against model.py and groupOf() in dentalNet.ts):
 *   tooth index 0..7  -> FDI 14, 13, 12, 11, 21, 22, 23, 24
 *   channel base = tooth * 4
 *     base + 0  incisal_mid
 *     base + 1  zenith
 *     base + 2  corner
 *     base + 3  corner
 *   channels 32..38 papillae, channel 39 dental midline
 *
 * All geometry is performed in millimetre space, not normalised space. A
 * normalised x and y are scaled by different factors (image width vs height), so
 * mixing them would corrupt every angle and every width/length ratio.
 */
import { EVIDENCE_BY_ID, classify, resolveBand, weightedHarmony } from "./dsdEvidence";
import type { Band, MetricEvidence, ProfileId } from "./dsdEvidence";
import { plausibility } from "./physioBounds";
import type { Landmark } from "./dentalNet";
import { foreshorteningFactor, poseGate } from "./poseDepth";
import type { PoseEstimate } from "./poseDepth";

export interface CalibrationScale {
  /** Millimetres per image pixel, from the iris/known-distance calibration. */
  mmPerPx: number;
  /** Source image dimensions the calibration refers to. */
  imageWidth: number;
  imageHeight: number;
  /** Human-readable calibration source, e.g. "iris (HVID 11.7 mm)". */
  source: string;
  /** 0..1; propagated into every millimetre metric's uncertainty. */
  confidence: number;
}

export interface FacialPoint {
  x: number;
  y: number;
  z?: number;
}

export interface FacialFrame {
  /** Normalised 0..1 face-mesh landmarks. */
  points: readonly FacialPoint[];
}

/**
 * How a value was obtained. The UI must render this next to every number, so a
 * reader can never mistake a population-average estimate for a measurement.
 *
 *   observed  read directly off the image or the segmentation mask
 *   measured  computed against a *known* physical size (marker, manual entry)
 *   inferred  computed from landmark geometry that needs no physical scale
 *             (angles, ratios, percentages)
 *   assumed   depends on a population-average constant (iris 11.7 mm,
 *             interpupillary 63 mm, face width 140 mm)
 *   unknown   not available on this frame
 */
export type Provenance = "observed" | "measured" | "inferred" | "assumed" | "unknown";

/** Bumped whenever a metric definition or its arithmetic changes. */
export const ALGORITHM_VERSION = "dsd-core/2.0.0";

/** Reason sentinel: this frame cannot support this measurement. */
export const INSUFFICIENT_VISUAL_EVIDENCE = "INSUFFICIENT_VISUAL_EVIDENCE";

/** A calibration label that names a *known* size rather than a population mean. */
const KNOWN_SCALE = /marker|manual|known-size|caliper|ruler/i;

/**
 * What a metric row is for. The panel prints this beside every number so a
 * reader knows whether they are looking at something the design aims at, a
 * measurement with a limit, or a number shown for comparison only.
 *
 *   target      the design aims at this band; it carries an effect weight and
 *               contributes to the harmony score
 *   readout     measured against a published limit, but not a design target and
 *               not scored
 *   comparison  printed for comparison only, never pass or fail: the literature
 *               gives no band, or explicitly warns against scoring it (golden
 *               proportion)
 */
export type MetricRole = "target" | "readout" | "comparison";

export interface MetricResult {
  id: string;
  /** What this row is for; see MetricRole. */
  role: MetricRole;
  label: string;
  unit: MetricEvidence["unit"];
  /** null when the metric cannot be measured on this frame. */
  value: number | null;
  /** Display string; "n/a" when unavailable. */
  text: string;
  band: Band;
  /** 1-sigma uncertainty in the metric's unit. */
  sigma: number | null;
  available: boolean;
  reason?: string;
  /** How the value was obtained; never guessed by the renderer. */
  provenance: Provenance;
  /** Named scale source behind a millimetre value; null when none was used. */
  calibrationSource: string | null;
  /** True when the evidence band edge is the paper's extrapolation. */
  derivedBand: boolean;
  grade: MetricEvidence["grade"];
  refs: readonly number[];
  idealText: string;
  note: string;
  /** Version of the arithmetic that produced this value. */
  algorithmVersion: string;
}

export interface DsdReport {
  metrics: MetricResult[];
  score: number | null;
  scoreUsed: string[];
  scoreExcluded: string[];
  profile: ProfileId;
  measured: number;
  total: number;
  calibration: CalibrationScale | null;
  /** Frame-level conditions the UI must surface. */
  notes: string[];
  /**
   * Data-quality summary. Null on a single raw frame; filled by
   * stabilizeReport() in plausibility.ts once several frames have been seen.
   */
  quality: ReportQuality | null;
}

/** Per-metric evidence of how settled a value is. */
export interface MetricQuality {
  /** Frames that contributed a plausible value for this metric. */
  samples: number;
  /** Frames discarded as outliers by the median/MAD filter. */
  rejected: number;
  /** Robust spread of the accepted samples, in the metric's unit. */
  spread: number | null;
  /** True once enough frames agreed for the value to count as settled. */
  stable: boolean;
}

/** Whole-report quality, so the UI can state what the score is based on. */
export interface ReportQuality {
  /** Frames aggregated into this report. */
  frames: number;
  /** Metrics with a settled value. */
  stableMetrics: number;
  /** Metrics that carry a plausible value but are not yet settled. */
  provisionalMetrics: number;
  /** Metrics withheld because their inputs were missing or implausible. */
  withheldMetrics: number;
  /** Whether the composite score may be shown at all. */
  gate: "ok" | "limited" | "insufficient";
  /** One line per reason the gate is not "ok". */
  reasons: string[];
  perMetric: MetricQuality[];
}

/* ------------------------------------------------------------------ geometry */

interface Pt {
  x: number;
  y: number;
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

const angleDeg = (dx: number, dy: number): number => (Math.atan2(dy, dx) * 180) / Math.PI;

/** Normalise an angle difference into [-90, 90]. */
function foldAngle(deg: number): number {
  return (((deg + 90) % 180) + 180) % 180 - 90;
}

/** Perpendicular distance from p to the line through a and b. */
function distToLine(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return dist(p, a);
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
}

/** Least-squares y = a*x^2 + b*x + c. Returns null when degenerate. */
function fitQuadratic(points: readonly Pt[]): { a: number; b: number; c: number } | null {
  if (points.length < 3) return null;
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  let t0 = 0;
  let t1 = 0;
  let t2 = 0;
  for (const p of points) {
    const x = p.x;
    const y = p.y;
    s0 += 1;
    s1 += x;
    s2 += x * x;
    s3 += x * x * x;
    s4 += x * x * x * x;
    t0 += y;
    t1 += x * y;
    t2 += x * x * y;
  }
  const m: number[][] = [
    [s4, s3, s2, t2],
    [s3, s2, s1, t1],
    [s2, s1, s0, t0],
  ];
  for (let col = 0; col < 3; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 3; row += 1) {
      const candidate = m[row];
      const best = m[pivot];
      if (candidate && best && Math.abs(candidate[col] ?? 0) > Math.abs(best[col] ?? 0)) pivot = row;
    }
    if (pivot !== col) {
      const tmp = m[pivot];
      const cur = m[col];
      if (!tmp || !cur) return null;
      m[pivot] = cur;
      m[col] = tmp;
    }
    const pr = m[col];
    if (!pr) return null;
    const pivotValue = pr[col] ?? 0;
    if (Math.abs(pivotValue) < 1e-12) return null;
    for (let k = col; k < 4; k += 1) pr[k] = (pr[k] ?? 0) / pivotValue;
    for (let row = 0; row < 3; row += 1) {
      if (row === col) continue;
      const target = m[row];
      if (!target) continue;
      const factor = target[col] ?? 0;
      if (factor === 0) continue;
      for (let k = col; k < 4; k += 1) target[k] = (target[k] ?? 0) - factor * (pr[k] ?? 0);
    }
  }
  const r0 = m[0];
  const r1 = m[1];
  const r2 = m[2];
  if (!r0 || !r1 || !r2) return null;
  return { a: r0[3] ?? 0, b: r1[3] ?? 0, c: r2[3] ?? 0 };
}

/* ------------------------------------------------------------- tooth channels */

const CENTRAL_R = 3;
const CENTRAL_L = 4;
const LATERAL_R = 2;
const CANINE_R = 1;
const MIDLINE_CHANNEL = 39;

/**
 * Sag of the incisal arc that cannot be separated from zero, given roughly
 * 0.5 mm of keypoint noise. The evidence paper classifies the arc as a
 * three-way perception category and publishes no numeric cutoff, so this is a
 * measurement floor, not an aesthetic norm.
 */
const ARC_FLAT_MM = 0.5;

interface ToothChannels {
  incisalMid: number;
  zenith: number;
  cornerA: number;
  cornerB: number;
}

function channelsFor(tooth: number): ToothChannels {
  const base = tooth * 4;
  return { incisalMid: base, zenith: base + 1, cornerA: base + 2, cornerB: base + 3 };
}

/* -------------------------------------------------------------------- report */

export interface AnalyzeInput {
  face: FacialFrame;
  /** Accepted dental keypoints; null when the tooth model produced nothing. */
  teeth: readonly Landmark[] | null | undefined;
  calibration: CalibrationScale | null;
  profile: ProfileId;
  sex?: "male" | "female" | null;
  /**
   * Optional head pose. When supplied and beyond the measurement-grade limit,
   * millimetre metrics are withheld instead of reported with rotation error.
   */
  pose?: PoseEstimate | null;
}

const NA = "n/a";

function fmt(value: number, unit: MetricEvidence["unit"], digits: number): string {
  if (unit === "count") return String(Math.round(value));
  if (unit === "category") return NA;
  const suffix = unit === "deg" ? " °" : unit === "%" ? " %" : " mm";
  return `${value.toFixed(digits)}${suffix}`;
}

/**
 * The role of a metric row, derived from the evidence rather than from a hand
 * table: a metric the literature says to report without a band is comparison
 * only, a metric with an effect weight is a design target, and anything else is a
 * readout against its limit.
 */
export function metricRole(evidence: MetricEvidence): MetricRole {
  if (evidence.reportOnly) return "comparison";
  if (evidence.weight.lay !== 0 || evidence.weight.dental !== 0) return "target";
  return "readout";
}

export function analyze(input: AnalyzeInput): DsdReport {
  const { face, teeth, calibration, profile, sex } = input;
  const notes: string[] = [];
  const points = face.points;

  const scaleOk =
    calibration !== null &&
    Number.isFinite(calibration.mmPerPx) &&
    calibration.mmPerPx > 0 &&
    calibration.imageWidth > 0 &&
    calibration.imageHeight > 0;

  // A rotated head makes projected geometry non-affine, so the millimetre path is
  // gated on pose before any distance is reported.
  const poseReasons = input.pose ? poseGate(input.pose).reasons : [];
  const poseOk = poseReasons.length === 0;
  const calibrated = scaleOk && poseOk;

  // Millimetres per full normalised extent, per axis. These differ whenever the
  // image is not square, so they must never be interchanged. The vertical axis
  // additionally carries the foreshortening correction, because calibration is
  // horizontal and vertical distances do not shrink with yaw the way it does.
  const depthFactor = calibrated && input.pose ? foreshorteningFactor(input.pose) : 1;
  const scaleX = calibrated && calibration ? calibration.mmPerPx * calibration.imageWidth : 1;
  const scaleY =
    calibrated && calibration ? calibration.mmPerPx * calibration.imageHeight * depthFactor : 1;

  if (!scaleOk) {
    notes.push(
      "No millimetre calibration on this frame: distances, angles and the width/length ratio are withheld. Scale-free proportions are still reported.",
    );
  } else if (!poseOk) {
    notes.push(
      `Head rotation is too large for millimetre measurement (${poseReasons.join(
        "; ",
      )}): distances and the width/length ratio are withheld. Re-shoot facing the camera; scale-free proportions are still reported.`,
    );
  }

  const at = (index: number): Pt | null => {
    const p = points[index];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    return { x: p.x * scaleX, y: p.y * scaleY };
  };

  const byChannel = new Map<number, Landmark>();
  if (teeth) {
    for (const landmark of teeth) {
      if (landmark.accepted) byChannel.set(landmark.channel, landmark);
    }
  }

  const teethUsable = byChannel.size > 0;
  if (!teethUsable) {
    notes.push(
      "No accepted tooth keypoints on this frame: tooth-level metrics are withheld rather than estimated from the lips.",
    );
  }

  /**
   * Keypoint in metric space. The network frame (192x128) is a plain resize of
   * the image, so dividing by the network dimensions recovers normalised image
   * coordinates, which are then scaled per axis.
   */
  const kp = (channel: number): Pt | null => {
    const landmark = byChannel.get(channel);
    if (!landmark) return null;
    return { x: (landmark.x / 192) * scaleX, y: (landmark.y / 128) * scaleY };
  };

  const toothPoint = (tooth: number, part: keyof ToothChannels): Pt | null => kp(channelsFor(tooth)[part]);

  /**
   * The network emits the two corner channels without guaranteeing which is
   * mesial, so resolve it by proximity to a midline reference instead of
   * assuming an order.
   */
  const mesialCorner = (tooth: number, reference: Pt | null): Pt | null => {
    const a = toothPoint(tooth, "cornerA");
    const b = toothPoint(tooth, "cornerB");
    if (!a || !b) return null;
    if (!reference) return a;
    return dist(a, reference) <= dist(b, reference) ? a : b;
  };

  const NO_TEETH = "no accepted tooth keypoints on this frame";
  const NO_MM = "requires millimetre calibration";

  /* ------------------------------------------------------------- facial frame */

  const facialMidlinePoints = [at(10), at(168), at(1), at(152), at(2)].filter((p): p is Pt => p !== null);
  const facialMidX =
    facialMidlinePoints.length > 0
      ? facialMidlinePoints.reduce((sum, p) => sum + p.x, 0) / facialMidlinePoints.length
      : null;

  const centre = (pts: Pt[]): Pt | null =>
    pts.length === 0
      ? null
      : {
          x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
          y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
        };

  const irisR = [at(468), at(469), at(470), at(471), at(472)].filter((p): p is Pt => p !== null);
  const irisL = [at(473), at(474), at(475), at(476), at(477)].filter((p): p is Pt => p !== null);
  const pupilR = centre(irisR) ?? at(33);
  const pupilL = centre(irisL) ?? at(263);
  const interpupillaryAngle = pupilR && pupilL ? angleDeg(pupilL.x - pupilR.x, pupilL.y - pupilR.y) : null;
  if (!interpupillaryAngle) notes.push("Interpupillary line unavailable: cant metrics are withheld.");

  const upperLipInner = at(13);
  const mouthCornerR = at(61);
  const mouthCornerL = at(291);

  /* -------------------------------------------------------------- the metrics */

  const results: MetricResult[] = [];

  const push = (
    id: string,
    value: number | null,
    options: {
      reason?: string;
      digits?: number;
      text?: string;
      bandOverride?: Band;
      available?: boolean;
    } = {},
  ): void => {
    const evidence = EVIDENCE_BY_ID.get(id);
    if (!evidence) return;
    const bandRange = resolveBand(evidence, profile, sex);
    const numeric = value !== null && Number.isFinite(value);
    // A value outside its physiological bound is a tracking failure, not a
    // finding: withhold it with the reason instead of grading it. Only physical
    // units are gated -- category metrics carry an internal signed ratio whose
    // text (e.g. "Consonant") is a classification, not a measurable quantity.
    const physical = evidence.unit === "mm" || evidence.unit === "deg" || evidence.unit === "%";
    const check = numeric && physical ? plausibility(id, value as number) : null;
    const plausible = numeric && (check === null || check.ok);
    const available = (options.available ?? numeric) && plausible;
    const band: Band = options.bandOverride ?? (available ? classify(value, bandRange) : "unavailable");
    const relative = calibrated && calibration ? 0.043 / Math.max(0.4, Math.min(1, calibration.confidence)) : 0;
    // Provenance is derived from *how* the number was produced, never from how
    // good it looks. A millimetre value is only "measured" when the scale came
    // from a known physical size; every iris/IPD/face-width scale is a
    // population average, so it is labelled "assumed" even at high confidence.
    const provenance: Provenance = !available
      ? "unknown"
      : evidence.unit === "mm"
        ? calibration && KNOWN_SCALE.test(calibration.source)
          ? "measured"
          : "assumed"
        : "inferred";
    results.push({
      id,
      role: metricRole(evidence),
      label: evidence.label,
      unit: evidence.unit,
      value: plausible ? value : null,
      text: plausible ? (options.text ?? fmt(value as number, evidence.unit, options.digits ?? 1)) : NA,
      band,
      sigma: plausible && evidence.unit === "mm" && calibrated ? Math.abs(value as number) * relative + 0.4 : null,
      available,
      reason: available
        ? undefined
        : check && !check.ok
          ? check.reason
          : (options.reason ?? NO_TEETH),
      provenance,
      calibrationSource:
        available && evidence.unit === "mm" ? (calibration?.source ?? null) : null,
      derivedBand: bandRange?.derived === true,
      grade: evidence.grade,
      refs: evidence.refs,
      idealText: evidence.idealText,
      note: evidence.note,
      algorithmVersion: ALGORITHM_VERSION,
    });
  };

  const needsMm = (id: string): boolean => {
    push(id, null, { reason: NO_MM });
    return false;
  };

  /* 1. dental midline shift vs facial midline */
  {
    const midline = kp(MIDLINE_CHANNEL);
    if (!midline || facialMidX === null) push("dental_midline_shift", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("dental_midline_shift");
    else push("dental_midline_shift", Math.abs(midline.x - facialMidX), { digits: 1 });
  }

  /* 2. midline cant: dental midline to the inter-incisal midpoint, vs the facial axis */
  {
    const midline = kp(MIDLINE_CHANNEL);
    const reference = midline ?? (facialMidX !== null ? { x: facialMidX, y: 0 } : null);
    const mesialR = mesialCorner(CENTRAL_R, reference);
    const mesialL = mesialCorner(CENTRAL_L, reference);
    const interIncisal =
      mesialR && mesialL ? { x: (mesialR.x + mesialL.x) / 2, y: (mesialR.y + mesialL.y) / 2 } : null;
    const glabella = at(10);
    const chin = at(152);
    if (!midline || !interIncisal || !glabella || !chin) push("midline_cant", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("midline_cant");
    else {
      const dentalAxis = angleDeg(interIncisal.x - midline.x, interIncisal.y - midline.y);
      const facialAxis = angleDeg(chin.x - glabella.x, chin.y - glabella.y);
      const cant = Math.abs(foldAngle(dentalAxis - facialAxis));
      push("midline_cant", cant, { digits: 1 });
    }
  }

  /* 3. occlusal plane cant vs interpupillary line */
  {
    const incisal: Pt[] = [];
    for (let tooth = 0; tooth < 8; tooth += 1) {
      const p = toothPoint(tooth, "incisalMid");
      if (p) incisal.push(p);
    }
    const first = incisal[0];
    const last = incisal[incisal.length - 1];
    if (incisal.length < 2 || !first || !last || interpupillaryAngle === null) {
      push("occlusal_plane_cant", null, { reason: NO_TEETH });
    } else if (!calibrated) needsMm("occlusal_plane_cant");
    else if (dist(first, last) < 1e-6) push("occlusal_plane_cant", null, { reason: NO_TEETH });
    else {
      const occlusalAngle = angleDeg(last.x - first.x, last.y - first.y);
      push("occlusal_plane_cant", Math.abs(foldAngle(occlusalAngle - interpupillaryAngle)), { digits: 1 });
    }
  }

  /* 4. commissural line vs interpupillary line */
  {
    if (!mouthCornerR || !mouthCornerL || interpupillaryAngle === null) {
      push("commissural_cant", null, { reason: "mouth corners or interpupillary line unavailable" });
    } else if (!calibrated) needsMm("commissural_cant");
    else {
      const commissural = angleDeg(mouthCornerL.x - mouthCornerR.x, mouthCornerL.y - mouthCornerR.y);
      push("commissural_cant", Math.abs(foldAngle(commissural - interpupillaryAngle)), { digits: 1 });
    }
  }

  /* 5. gingival display: lip margin to the gingival zenith of the centrals */
  {
    const zenithR = toothPoint(CENTRAL_R, "zenith");
    const zenithL = toothPoint(CENTRAL_L, "zenith");
    if (!zenithR || !zenithL || !upperLipInner) push("gingival_display", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("gingival_display");
    else push("gingival_display", (zenithR.y + zenithL.y) / 2 - upperLipInner.y, { digits: 1 });
  }

  /* 6. incisor display: lip margin to the incisal edge */
  {
    const edgeR = toothPoint(CENTRAL_R, "incisalMid");
    const edgeL = toothPoint(CENTRAL_L, "incisalMid");
    if (!edgeR || !edgeL || !upperLipInner) push("incisor_display_rest", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("incisor_display_rest");
    else push("incisor_display_rest", (edgeR.y + edgeL.y) / 2 - upperLipInner.y, { digits: 1 });
  }

  /* 7. smile arc: curvature of the incisal edges relative to crown length */
  {
    const edges: Pt[] = [];
    for (let tooth = 0; tooth < 8; tooth += 1) {
      const p = toothPoint(tooth, "incisalMid");
      if (p) edges.push(p);
    }
    const fit = fitQuadratic(edges);
    const centralEdge = toothPoint(CENTRAL_R, "incisalMid");
    const centralZenith = toothPoint(CENTRAL_R, "zenith");
    if (!fit || !centralEdge || !centralZenith || edges.length < 3) {
      push("smile_arc", null, { reason: NO_TEETH });
    } else if (!calibrated) needsMm("smile_arc");
    else {
      const xs = edges.map((p) => p.x);
      const span = Math.max(...xs) - Math.min(...xs);
      const crownLength = Math.abs(centralEdge.y - centralZenith.y);
      // y grows downward, so a negative coefficient means the incisal edges rise
      // toward the canines: a consonant arc following the lower lip.
      const sag = fit.a * (span / 2) ** 2;
      const ratio = crownLength > 1e-6 ? sag / crownLength : 0;
      const category = Math.abs(sag) <= ARC_FLAT_MM ? "Flat" : sag < 0 ? "Consonant" : "Reverse";
      push("smile_arc", ratio, {
        text: category,
        available: true,
        bandOverride: category === "Reverse" ? "amber" : "green",
      });
    }
  }

  /* 8. buccal corridor: smile width not filled by teeth (scale-free) */
  {
    let minX = Infinity;
    let maxX = -Infinity;
    for (let tooth = 0; tooth < 8; tooth += 1) {
      for (const part of ["cornerA", "cornerB"] as const) {
        const p = toothPoint(tooth, part);
        if (!p) continue;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
      }
    }
    if (!mouthCornerR || !mouthCornerL || !Number.isFinite(minX) || !Number.isFinite(maxX)) {
      push("buccal_corridor", null, { reason: NO_TEETH });
    } else {
      const smile = Math.abs(mouthCornerL.x - mouthCornerR.x);
      if (smile < 1e-6) push("buccal_corridor", null, { reason: "mouth width is degenerate on this frame" });
      else {
        const corridor = Math.max(0, ((smile - (maxX - minX)) / smile) * 100);
        push("buccal_corridor", corridor, { digits: 1 });
      }
    }
  }

  /* 9. visible teeth: teeth with at least two accepted points */
  {
    let visible = 0;
    for (let tooth = 0; tooth < 8; tooth += 1) {
      const c = channelsFor(tooth);
      let count = 0;
      for (const ch of [c.incisalMid, c.zenith, c.cornerA, c.cornerB]) if (byChannel.has(ch)) count += 1;
      if (count >= 2) visible += 1;
    }
    push("visible_teeth", teethUsable ? visible : null, {
      reason: NO_TEETH,
      text: teethUsable ? String(visible) : NA,
    });
  }

  /* crown geometry from a single tooth's own keypoints */
  const crownGeometry = (tooth: number): { width: number; length: number } | null => {
    const zenith = toothPoint(tooth, "zenith");
    const a = toothPoint(tooth, "cornerA");
    const b = toothPoint(tooth, "cornerB");
    if (!zenith || !a || !b) return null;
    // Crown height is the perpendicular distance from the zenith to the incisal
    // edge line. The incisal_mid keypoint lies on that line, so it cannot be
    // averaged in: doing so would halve the measurement.
    return { width: dist(a, b), length: distToLine(zenith, a, b) };
  };

  /* 10. central incisor width/length ratio */
  {
    const right = crownGeometry(CENTRAL_R);
    const left = crownGeometry(CENTRAL_L);
    if (!right || !left) push("central_wl_ratio", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("central_wl_ratio");
    else if (right.length < 1e-9 || left.length < 1e-9) push("central_wl_ratio", null, { reason: NO_TEETH });
    else {
      const ratio = ((right.width / right.length + left.width / left.length) / 2) * 100;
      push("central_wl_ratio", ratio, { digits: 0 });
    }
  }

  /* 11. left-right central width difference */
  {
    const right = crownGeometry(CENTRAL_R);
    const left = crownGeometry(CENTRAL_L);
    if (!right || !left) push("central_width_diff", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("central_width_diff");
    else push("central_width_diff", Math.abs(right.width - left.width), { digits: 1 });
  }

  /* 12. left-right central incisal edge height difference */
  {
    const edgeR = toothPoint(CENTRAL_R, "incisalMid");
    const edgeL = toothPoint(CENTRAL_L, "incisalMid");
    if (!edgeR || !edgeL) push("central_edge_height_diff", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("central_edge_height_diff");
    else push("central_edge_height_diff", Math.abs(edgeL.y - edgeR.y), { digits: 2 });
  }

  /* 13. left-right gingival margin difference */
  {
    const zenithR = toothPoint(CENTRAL_R, "zenith");
    const zenithL = toothPoint(CENTRAL_L, "zenith");
    if (!zenithR || !zenithL) push("gingival_margin_diff", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("gingival_margin_diff");
    else push("gingival_margin_diff", Math.abs(zenithL.y - zenithR.y), { digits: 2 });
  }

  /* 14. lateral vs central position */
  {
    const lateralEdge = toothPoint(LATERAL_R, "incisalMid");
    const centralEdge = toothPoint(CENTRAL_R, "incisalMid");
    const lateralZenith = toothPoint(LATERAL_R, "zenith");
    const centralZenith = toothPoint(CENTRAL_R, "zenith");
    if (!lateralEdge || !centralEdge || !lateralZenith || !centralZenith) {
      push("lateral_vs_central", null, { reason: NO_TEETH });
    } else if (!calibrated) needsMm("lateral_vs_central");
    else {
      const worst = Math.max(Math.abs(lateralEdge.y - centralEdge.y), Math.abs(lateralZenith.y - centralZenith.y));
      push("lateral_vs_central", worst, { digits: 1 });
    }
  }

  /* 15. lateral incisor angulation */
  {
    const zenith = toothPoint(LATERAL_R, "zenith");
    const edge = toothPoint(LATERAL_R, "incisalMid");
    if (!zenith || !edge) push("lateral_angulation", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("lateral_angulation");
    else {
      const axis = angleDeg(edge.x - zenith.x, edge.y - zenith.y);
      push("lateral_angulation", Math.abs(foldAngle(axis - 90)), { digits: 1 });
    }
  }

  /* 16. midline diastema: mesial corners of the two centrals */
  {
    const midline = kp(MIDLINE_CHANNEL);
    const reference = midline ?? (facialMidX !== null ? { x: facialMidX, y: 0 } : null);
    const mesialR = mesialCorner(CENTRAL_R, reference);
    const mesialL = mesialCorner(CENTRAL_L, reference);
    if (!mesialR || !mesialL || !reference) push("diastema", null, { reason: NO_TEETH });
    else if (!calibrated) needsMm("diastema");
    else push("diastema", dist(mesialR, mesialL), { digits: 2 });
  }

  /* 17-19. width proportions: ratios of parallel x-extents, so scale cancels */
  const widthOf = (tooth: number): number | null => {
    const a = toothPoint(tooth, "cornerA");
    const b = toothPoint(tooth, "cornerB");
    if (!a || !b) return null;
    return dist(a, b);
  };

  {
    const lateral = widthOf(LATERAL_R) ?? widthOf(5);
    const central = widthOf(CENTRAL_R) ?? widthOf(CENTRAL_L);
    if (lateral === null || central === null || central < 1e-9) {
      push("lateral_central_width_ratio", null, { reason: NO_TEETH });
    } else {
      push("lateral_central_width_ratio", (lateral / central) * 100, { digits: 1 });
    }
  }

  {
    const canine = widthOf(CANINE_R) ?? widthOf(6);
    const lateral = widthOf(LATERAL_R) ?? widthOf(5);
    if (canine === null || lateral === null || lateral < 1e-9) {
      push("canine_lateral_width_ratio", null, { reason: NO_TEETH });
    } else {
      push("canine_lateral_width_ratio", (canine / lateral) * 100, { digits: 1 });
    }
  }

  {
    const wCentral = widthOf(CENTRAL_R);
    const wLateral = widthOf(LATERAL_R);
    const wCanine = widthOf(CANINE_R);
    const total = (wCentral ?? 0) + (wLateral ?? 0) + (wCanine ?? 0);
    if (wCentral === null || wLateral === null || wCanine === null || total < 1e-9) {
      push("golden_percentage", null, { reason: NO_TEETH });
    } else {
      const centralPct = (wCentral / total) * 100;
      push("golden_percentage", centralPct, {
        digits: 1,
        text: `${centralPct.toFixed(0)} / ${((wLateral / total) * 100).toFixed(0)} / ${((wCanine / total) * 100).toFixed(0)} %`,
      });
    }
  }

  /* 20. crown length error needs a per-patient reference */
  push("central_crown_length_error", null, {
    reason:
      "needs a patient reference (previous photograph or approved trial smile); absolute crown length is not a fixed norm",
  });

  /* ------------------------------------------------------------------- score */

  const harmony = weightedHarmony(
    results.map((r) => ({ id: r.id, band: r.band })),
    profile,
  );

  return {
    metrics: results,
    score: harmony.score,
    scoreUsed: harmony.used,
    scoreExcluded: harmony.excluded,
    profile,
    measured: results.filter((r) => r.available).length,
    total: results.length,
    calibration,
    notes,
    quality: null,
  };
}

/** Shown next to the composite score so its basis is never implied. */
export const SCORE_BASIS =
  "Weighted by the effect sizes measured in a 1,040-rater study. Metrics that study did not test are excluded, not averaged in.";

export const DSD_LIMITATIONS: readonly string[] = [
  "Distances are only as good as the calibration. A single uncalibrated photograph has no inherent scale, so every millimetre value inherits the error of the reference used.",
  "Tooth keypoints come from a network trained on synthetic renders. On real photographs the visibility gate may refuse keypoints, and the tool then reports the metric as unavailable rather than guessing.",
  "Nothing here measures shade, texture, translucency or gingival health, which carry the largest effect sizes in the perception literature.",
  "Photographic geometry (lens, distance, head rotation) biases any 2D metric. Frontal, level, eye-level capture reduces but does not remove the bias.",
  "Bands come from raters scoring altered photographs. They are perception defaults, not diagnoses, and they do not predict treatment outcome.",
];
