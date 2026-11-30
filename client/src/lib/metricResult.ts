/**
 * M13 / Part-III Supplement: the locked metric wrapper.
 * Every reported metric flows through MetricResult<T>. Nothing reaches the UI
 * or a composite score as a bare number.
 */

export type MetricStatus =
  | "OBSERVED"
  | "MEASURED"
  | "INFERRED"
  | "ASSUMED"
  | "UNKNOWN"
  | "INSUFFICIENT_VISUAL_EVIDENCE";

export type ConfidenceTier = "A" | "B" | "C" | "NONE";

export interface MetricUncertainty {
  margin: number;
  unit: string;
  method: string;
}

export interface MetricResult<T> {
  value: T | null;
  status: MetricStatus;
  confidenceTier: ConfidenceTier;
  uncertainty?: MetricUncertainty;
  /** M16: magnitude of constraint alteration applied to the underlying contour/geometry. */
  priorModificationDelta?: number;
  abstainReasons: string[];
  /** M13: upstream landmark/capture dependency trace (metric keys from confidenceTiers). */
  dependencies: string[];
}

export function abstain<T>(reasons: string[], dependencies: string[]): MetricResult<T> {
  return {
    value: null,
    status: "INSUFFICIENT_VISUAL_EVIDENCE",
    confidenceTier: "NONE",
    abstainReasons: reasons,
    dependencies,
  };
}

export function measured<T>(
  value: T,
  tier: ConfidenceTier,
  dependencies: string[],
  uncertainty?: MetricUncertainty,
): MetricResult<T> {
  return {
    value,
    status: "MEASURED",
    confidenceTier: tier,
    uncertainty,
    abstainReasons: [],
    dependencies,
  };
}

/** A metric that is reported but comes from a model assumption, not direct evidence. */
export function inferred<T>(value: T, dependencies: string[], note: string): MetricResult<T> {
  return {
    value,
    status: "INFERRED",
    confidenceTier: "C",
    abstainReasons: [note],
    dependencies,
  };
}

export function isAbstained<T>(m: MetricResult<T>): boolean {
  return m.status === "INSUFFICIENT_VISUAL_EVIDENCE" || m.status === "UNKNOWN";
}

/**
 * Supplement rule: never impute abstained metrics into the composite.
 * If abstained weight exceeds 25% of total weight, withhold the composite.
 * Otherwise renormalize active weights to 100% and report the observed share.
 */
export interface CompositeResult {
  score: number | null;
  withheld: boolean;
  observedWeightPct: number;
}

export function compositeScore(
  entries: { weight: number; result: MetricResult<number> }[],
): CompositeResult {
  const total = entries.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return { score: null, withheld: true, observedWeightPct: 0 };
  const active = entries.filter((e) => !isAbstained(e.result));
  const activeWeight = active.reduce((s, e) => s + e.weight, 0);
  const observedWeightPct = Math.round((100 * activeWeight) / total);
  if (activeWeight / total < 0.75) {
    return { score: null, withheld: true, observedWeightPct };
  }
  const score = active.reduce((s, e) => s + (e.result.value ?? 0) * (e.weight / activeWeight), 0);
  return { score, withheld: false, observedWeightPct };
}
