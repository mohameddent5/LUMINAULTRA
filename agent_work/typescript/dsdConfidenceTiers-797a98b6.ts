/**
 * dsdConfidenceTiers.ts — the metric registry for DSD.
 *
 * Every DSD metric is listed here with its tier, what it needs, whether a webcam/phone
 * photo can defend it, and the citation behind it. Tiers are not fixed: effectiveTier()
 * DOWNGRADES a metric when the conditions of the actual photo undercut it.
 *
 * Designed to sit beside your existing confidenceTiers.ts. If you want one registry,
 * spread DSD_METRICS into it; the shape is deliberately plain.
 */
import type { Provenance, Tier } from "./dsdRules";

export interface MetricSpec {
  id: string;
  label: string;
  tier: Tier;
  /** Lowest-quality scale provenance this metric tolerates before dropping to Tier C. */
  needsScale: boolean;
  webcamDefensible: boolean;
  patientFacing: boolean;
  citationKey: string;
  disclaimer: string;
}

export const DSD_METRICS: Record<string, MetricSpec> = {
  incisalPlane: {
    id: "incisalPlane", label: "Incisal plane vs eye line", tier: "A",
    needsScale: false, webcamDefensible: true, patientFacing: true,
    citationKey: "dsdReferenceLines",
    disclaimer: "Angle only. Unaffected by scale.",
  },
  centralsLevel: {
    id: "centralsLevel", label: "Central incisal edges level", tier: "A",
    needsScale: false, webcamDefensible: true, patientFacing: true,
    citationKey: "dsdReferenceLines",
    disclaimer: "Differences below landmark noise are reported as level.",
  },
  centralWL: {
    id: "centralWL", label: "Central width/length ratio", tier: "B",
    needsScale: false, webcamDefensible: true, patientFacing: true,
    citationKey: "wang2021",
    disclaimer: "Apparent ratio from a photograph, not an anatomical ratio.",
  },
  lateralEdgeOffset: {
    id: "lateralEdgeOffset", label: "Lateral edge relative to centrals", tier: "B",
    needsScale: true, webcamDefensible: true, patientFacing: true,
    citationKey: "lateralOffset",
    disclaimer: "Millimetres depend on the scale source shown on the drawing.",
  },
  gingivalZenith: {
    id: "gingivalZenith", label: "Gingival zenith pattern", tier: "B",
    needsScale: true, webcamDefensible: false, patientFacing: false,
    citationKey: "zenithPattern",
    disclaimer: "Observation only. Margin changes are surgical and never drawn.",
  },
  midlineDeviation: {
    id: "midlineDeviation", label: "Dental vs facial midline", tier: "B",
    needsScale: true, webcamDefensible: true, patientFacing: true,
    citationKey: "midlineTolerance",
    disclaimer: "Facial midline from landmarks; verify clinically.",
  },
  restIncisalDisplay: {
    id: "restIncisalDisplay", label: "Incisal display at rest", tier: "C",
    needsScale: true, webcamDefensible: false, patientFacing: false,
    citationKey: "restDisplay",
    disclaimer: "Valid only from a true rest photograph; age dependent.",
  },
  anyMmFromScale: {
    id: "anyMmFromScale", label: "Any millimetre value", tier: "C",
    needsScale: true, webcamDefensible: false, patientFacing: false,
    citationKey: "scaleSource",
    disclaimer: "Millimetres are only as good as the scale source.",
  },
};

export interface TierContext {
  scaleProvenance: Provenance;
  scaleRelSigma?: number;        // fractional 1-sigma of the scale, if known
  yawDeg: number;
  /** Monte Carlo 90% interval for this metric's change, if computed. */
  intervalSpansZero?: boolean;
}

const rank: Record<Tier, number> = { A: 0, B: 1, C: 2 };
const worse = (a: Tier, b: Tier): Tier => (rank[a] >= rank[b] ? a : b);

/** Tier after the actual photograph has had its say. Never upgrades past the spec tier. */
export function effectiveTier(spec: MetricSpec, ctx: TierContext): Tier {
  let t = spec.tier;
  if (spec.needsScale) {
    if (ctx.scaleProvenance === "ASSUMED" || ctx.scaleProvenance === "UNKNOWN") t = worse(t, "C");
    else if (ctx.scaleProvenance === "INFERRED" && (ctx.scaleRelSigma ?? 1) > 0.08) t = worse(t, "C");
  }
  if (Math.abs(ctx.yawDeg) > 10) t = worse(t, "B");
  if (Math.abs(ctx.yawDeg) > 20) t = worse(t, "C");
  if (ctx.intervalSpansZero) t = worse(t, "C");
  return t;
}

// ───────────── citations: a registry the build can refuse to ship ─────────────

export interface Citation { text: string; verified: boolean; verifiedOn?: string; note?: string }

/**
 * `verified` means a human opened the primary source and confirmed the value used.
 * Nothing here is marked verified, because nobody has done that yet. Flip each to true
 * (with a date) after you check it.
 */
export const CITATIONS: Record<string, Citation> = {
  wang2021: {
    text: "Wang et al 2021, J Esthet Restor Dent 33:351-363 (doi:10.1111/jerd.12606)",
    verified: false, note: "Supports only that ethnicity and gender affect W/L. It does not source 0.80; 0.80 is a declared choice. Check the full text and pick a population-appropriate range.",
  },
  dsdReferenceLines: { text: "Standard DSD reference-line protocol (Coachman)", verified: false },
  lateralOffset: { text: "Lateral incisal edge ~0.5-1 mm above central plane", verified: false },
  zenithPattern: { text: "High-low-high zenith pattern, lateral 0.5-1 mm more incisal", verified: false },
  midlineTolerance: { text: "Dental midline deviation up to ~2 mm commonly tolerated", verified: false },
  restDisplay: { text: "Maxillary central display at rest 1-3 mm, age dependent", verified: false },
  scaleSource: { text: "Scale anchored on assumed central width or population iris diameter", verified: false },
};

export function unverifiedCitationsForPatientFacing(): string[] {
  return Object.values(DSD_METRICS)
    .filter(m => m.patientFacing && !CITATIONS[m.citationKey]?.verified)
    .map(m => `${m.id} -> ${m.citationKey}`);
}

/** Call from a test or CI step. Throws if any patient-facing metric rests on an unchecked source. */
export function assertShippable(): void {
  const bad = unverifiedCitationsForPatientFacing();
  if (bad.length) throw new Error(`Unverified citations on patient-facing metrics:\n  ${bad.join("\n  ")}`);
}
