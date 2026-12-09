/**
 * M13 wiring: derive per-registry-metric measured/abstained states from the
 * rows the screening path already produces, plus the design result, and
 * compute the weighted coverage. This is observability only: no attractiveness
 * number is shown, because the base spec names composite weights but defines
 * no per-metric scoring scale, and inventing one would be overclaiming.
 * The composite number stays withheld until per-metric scoring functions are
 * defined and reviewed. What this adds now: every metric is either MEASURED
 * (with the row/design value as evidence) or ABSTAINED with explicit reasons,
 * and the report shows the observed share of the weighted metric set.
 *
 * Capture type: suggested from the face mesh (captureType.ts: posed, relaxed, close-up); "retracted" is only
 * ever set by the user, since a retractor photo cannot be recognised automatically. The withholdInCaptureTypes
 * rules apply to whatever type the report passes in.
 */
import { METRIC_REGISTRY, TOTAL_WEIGHT } from "./confidenceTiers";
import type { FdiInventory } from "./fdiInventory";

export interface FindingLike {
  id: string;
  value: string;
  level?: string;
  unreliable?: string;
}

export interface MetricState {
  key: string;
  label: string;
  weight: number;
  state: "measured" | "abstained";
  /** the measured value text when measured (the existing report row's wording) */
  value?: string;
  reasons: string[];
  /**
   * Set when the metric WAS measured but its own registry spec says this capture type does not show it in its natural
   * state (a retracted view does not show the smile arc, the gingival display or the lower third). It stays measured: the
   * number exists on this photo. The caveat is printed beside it and the coverage counter ignores the capture type, because
   * a counter that abstains a metric the app can actually measure rises when a capture feature is lost.
   */
  caveatForType?: string;
}

export interface DesignLike {
  gumShown: boolean;
  traced: { wh: number | null }[];
}

export function metricStates(rows: FindingLike[], design: DesignLike | null, captureType = "posed", inventory?: FdiInventory | null): MetricState[] {
  // M7: a metric also abstains when the FDI slots it reads are not clearly occupied.
  const occupied = (fdi: number) => {
    const s = inventory?.slots.find((x) => x.fdi === fdi);
    return !!s && (s.state === "present" || s.state === "indistinct");
  };
  const anterior = [11, 12, 13, 21, 22, 23].filter(occupied).length;
  const row = (id: string) => rows.find((r) => r.id === id);
  const has = (id: string) => { const r = row(id); return !!r && !r.unreliable; };
  const out: MetricState[] = [];
  const push = (key: string, measuredOk: boolean, value: string | undefined, abstainReasons: string[]) => {
    const spec = METRIC_REGISTRY.find((m) => m.key === key)!;
    if (!measuredOk) {
      out.push({ key, label: spec.label, weight: spec.weight, state: "abstained", reasons: abstainReasons.length ? abstainReasons : ["evidence not available"] });
      return;
    }
    // The capture type does not decide whether a metric was measured. It decides only whether the number, once measured,
    // describes the natural smile: that is a caveat on a measured row, never an abstention. Abstaining here made the
    // coverage counter rise when the lower lip was lost, because losing the lip flipped the suggested type to posed and
    // released metrics the retracted type had withheld.
    const caveat = spec.withholdInCaptureTypes?.includes(captureType) ? `a ${captureType} capture does not show this in its natural state` : undefined;
    out.push({ key, label: spec.label, weight: spec.weight, state: "measured", value, reasons: [], ...(caveat ? { caveatForType: caveat } : {}) });
  };
  push("smileArc", has("smile-arc") && (!inventory || anterior >= 5), row("smile-arc")?.value, [inventory && anterior < 5 ? `only ${anterior} of the 6 anterior FDI slots are occupied (inventory row); the arc needs at least 5` : "lower lip curve or incisal edges not visible (no smile-arc row)"]);
  push("zenith", !!design?.gumShown, design?.gumShown ? "from the traced gum line" : undefined, ["cervical margin not visible: the lip covers it or no gum line was found on 4+ teeth"]);
  push("incisalDisplay", has("gum-show"), row("gum-show")?.value, ["lip-tooth relationship not visible (no gum-show row)"]);
  push("gingivalDisplay", has("gum-show"), row("gum-show")?.value, ["lip-tooth relationship not visible (no gum-show row)"]);
  const whs = (design?.traced || []).map((t) => t.wh).filter((v): v is number => v !== null);
  const poseOver = row("head-pose")?.level === "check";
  push("wlRatio", whs.length >= 4 && !poseOver, whs.length >= 4 && !poseOver ? `from ${whs.length} traced teeth` : undefined, [poseOver ? "head turned or tilted over 10° without correction (head-pose row): widths foreshorten on the turned side" : "fewer than 4 traced tooth proportions available"]);
  const mu = row("midline-unreliable") as (FindingLike & { note?: string }) | undefined;
  push("midline", has("midline") && (!inventory || (occupied(11) && occupied(21))), row("midline")?.value, [inventory && !(occupied(11) && occupied(21)) ? "one or both central slots (11/21) are not occupied in the inventory" : mu ? (mu.note || mu.value) : "no facial midline (no midline row)"]);
  push("cant", has("incisal-plane") && (!inventory || ((occupied(11) || occupied(12)) && (occupied(21) || occupied(22)))), row("incisal-plane")?.value, [inventory && !((occupied(11) || occupied(12)) && (occupied(21) || occupied(22))) ? "the incisal plane needs occupied slots on both sides of the midline (inventory row)" : "incisal plane not defined by enough teeth (no incisal-plane row)"]);
  push("lowerThird", has("lower-third"), row("lower-third")?.value, ["face not fully in frame (no lower-third row)"]);
  return out;
}

export interface Coverage {
  measuredCount: number;
  total: number;
  /** share of the total registry weight that is measured, 0-100 */
  observedWeightPct: number;
  /** M13: composite withheld when abstained weight exceeds 25% */
  compositeWithheld: boolean;
  withheld: { label: string; reasons: string[] }[];
  /** Measured, but this capture type does not show it in its natural state. Printed beside the count, never counted as absent. */
  typeCaveats: { label: string; caveat: string }[];
}

export function metricCoverage(states: MetricState[]): Coverage {
  const active = states.filter((s) => s.state === "measured");
  const activeWeight = active.reduce((s, m) => s + m.weight, 0);
  const observedWeightPct = Math.round((100 * activeWeight) / TOTAL_WEIGHT);
  return {
    measuredCount: active.length,
    total: states.length,
    observedWeightPct,
    compositeWithheld: activeWeight / TOTAL_WEIGHT < 0.75,
    withheld: states.filter((s) => s.state === "abstained").map((s) => ({ label: s.label, reasons: s.reasons })),
    typeCaveats: states.filter((s) => s.state === "measured" && s.caveatForType).map((s) => ({ label: s.label, caveat: s.caveatForType! })),
  };
}
