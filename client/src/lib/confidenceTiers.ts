/**
 * M13: per-metric registry — the dependency graph, minimum evidence and
 * abstention rules for every scored output. Weights follow the existing
 * perceptual scoring engine (smile arc 30, zenith 18, incisal display 15,
 * gingival display 14, W/L ratio 10, midline 6, cant 5, lower third 2).
 *
 * Evidence keys: what upstream data a metric needs. A metric abstains when a
 * required evidence item is absent, occluded, or below its own gate.
 */

export type EvidenceKey =
  | "teeth.upperRow"       // detected upper tooth boxes/outlines
  | "teeth.lowerRow"
  | "teeth.count>=3"
  | "teeth.count>=6"
  | "teeth.fdiInventory"   // M7 per-slot inventory
  | "contour.incisalEdge"  // per-tooth incisal edge points
  | "contour.cervicalMargin"
  | "contour.zenith"
  | "face.landmarks"       // philtrum/nasion/eyes
  | "face.eyeLine"
  | "lip.lowerCurve"
  | "lip.upperCoversCervix" // posed smile hiding the cervical margin
  | "capture.frontalPose"  // yaw/pitch within gate
  | "capture.rollCorrected"
  | "capture.sharpness"
  | "capture.exposureOk"
  | "capture.type"         // posed / relaxed / retracted classification
  | "calibration.validated"; // physical calibration object; iris is NOT accepted

export interface MetricSpec {
  key: string;
  label: string;
  weight: number; // share of the composite perceptual score, sums to 100
  requires: EvidenceKey[];
  /** Capture types in which this metric is always withheld (Supplement capture-type gating). */
  withholdInCaptureTypes?: string[];
  abstainWhen: string[];
}

export const METRIC_REGISTRY: MetricSpec[] = [
  {
    key: "smileArc",
    label: "Smile arc",
    weight: 30,
    requires: ["teeth.count>=3", "contour.incisalEdge", "lip.lowerCurve", "capture.type"],
    withholdInCaptureTypes: ["retracted"],
    abstainWhen: ["incisal edge points missing on >1 central tooth", "lower lip curve not visible"],
  },
  {
    key: "zenith",
    label: "Gingival zenith",
    weight: 18,
    requires: ["teeth.count>=3", "contour.zenith", "contour.cervicalMargin"],
    abstainWhen: ["upper lip covers the cervical margin (posed smile)", "zenith point not visible per tooth"],
  },
  {
    key: "incisalDisplay",
    label: "Incisal display",
    weight: 15,
    requires: ["teeth.count>=3", "contour.incisalEdge", "lip.lowerCurve"],
    abstainWhen: ["lip-tooth relationship not visible"],
  },
  {
    key: "gingivalDisplay",
    label: "Gingival display",
    weight: 14,
    requires: ["contour.cervicalMargin", "capture.type"],
    withholdInCaptureTypes: ["retracted"],
    abstainWhen: ["cervical margin not visible"],
  },
  {
    key: "wlRatio",
    label: "Width/length ratio",
    weight: 10,
    requires: ["teeth.count>=3", "capture.frontalPose"],
    abstainWhen: ["yaw or pitch beyond +/-10 deg without correction", "tooth foreshortened by perspective"],
  },
  {
    key: "midline",
    label: "Midline",
    weight: 6,
    requires: ["teeth.count>=3", "face.landmarks"],
    abstainWhen: ["no facial landmarks and dental fallback used (labelled fallback, tier C)"],
  },
  {
    key: "cant",
    label: "Incisal plane cant",
    weight: 5,
    requires: ["teeth.count>=3", "contour.incisalEdge", "capture.rollCorrected"],
    abstainWhen: ["head roll not estimated", "incisal plane not defined by >=3 teeth"],
  },
  {
    key: "lowerThird",
    label: "Lower third proportion",
    weight: 2,
    requires: ["face.landmarks", "capture.type"],
    withholdInCaptureTypes: ["retracted"],
    abstainWhen: ["face not fully in frame"],
  },
];

export const TOTAL_WEIGHT = METRIC_REGISTRY.reduce((s, m) => s + m.weight, 0);

export function registryGet(key: string): MetricSpec | undefined {
  return METRIC_REGISTRY.find((m) => m.key === key);
}

/** Which metrics must abstain given the evidence currently available. */
export function missingEvidence(key: string, available: Set<EvidenceKey>, captureType?: string): string[] {
  const spec = registryGet(key);
  if (!spec) return ["unknown metric"];
  const missing = spec.requires.filter((r) => !available.has(r)).map((r) => `missing evidence: ${r}`);
  if (captureType && spec.withholdInCaptureTypes?.includes(captureType)) {
    missing.push(`withheld in capture type: ${captureType}`);
  }
  return missing;
}
