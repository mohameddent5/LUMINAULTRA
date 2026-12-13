/**
 * dsdProfiles.ts — where the targets come from, and how sure anyone is about them.
 *
 * The engine never invents a target. Every target arrives as a PROFILE that says
 *   - what number it is,
 *   - what population it claims to describe,
 *   - whether a human has verified the source,
 *   - and, for profiles built from data, how many cases stand behind it.
 *
 * Two kinds of profile:
 *   1. DECLARED   a number somebody chose. Honest label: a choice, not a finding.
 *   2. FROM_CASES a number DERIVED from the clinician's own verified measurements
 *                 (casts or calibrated frontal photos of real patients in the local population).
 *                 This is the route to an Egyptian / Arab target without waiting for a paper.
 *
 * Rule that keeps this clean: never derive a profile from the same photographs that are
 * then proposed against it. Nothing is fitted to the patient's own teeth.
 */
import type { Targets } from "./dsdRules";

export type Basis = "APPARENT_PHOTO" | "ANATOMICAL";
export type ProfileKind = "DECLARED" | "FROM_CASES";

export interface Band { lo: number; hi: number }

export interface Profile {
  id: string;
  label: string;
  kind: ProfileKind;
  population: string;
  basis: Basis;
  /** Central incisor width / length target. */
  centralWL: number;
  /** Range the clinician regards as acceptable around the target. */
  centralWLBand: Band;
  /** Width of each lateral / canine as a fraction of the mean central width. Absent = nobody declared one. */
  lateralToCentral?: Band;
  canineToCentral?: Band;
  sourceNote: string;
  sourceVerified: boolean;
  /** FROM_CASES only. */
  n?: number;
  status: "DECLARED" | "PROVISIONAL" | "ESTABLISHED";
  warnings: string[];
}

// ───────────── declared profiles ─────────────

export const PROFILES: Record<string, Profile> = {
  "declared-080": {
    id: "declared-080",
    label: "Declared 0.80 (default)",
    kind: "DECLARED",
    population: "unspecified",
    basis: "APPARENT_PHOTO",
    centralWL: 0.8,
    centralWLBand: { lo: 0.75, hi: 0.85 },
    sourceNote:
      "DECLARED choice, not taken from a source. Context: Wang et al 2021 (doi:10.1111/jerd.12606) reports that ethnicity and gender " +
      "influence central-incisor W/L, so no single universal target is supported. Pooled values not verified against the full text.",
    sourceVerified: false,
    status: "DECLARED",
    warnings: ["No population stated. Prefer a profile built from local cases."],
  },
  "illustrative-textbook-widths": {
    id: "illustrative-textbook-widths",
    label: "ILLUSTRATIVE textbook mean widths",
    kind: "DECLARED",
    population: "textbook means (population not stated)",
    basis: "ANATOMICAL",
    centralWL: 0.8,
    centralWLBand: { lo: 0.75, hi: 0.85 },
    // central ~8.5 mm, lateral ~6.5 mm, canine ~7.5 mm are commonly quoted means; bands are +/-0.06 around the implied ratios.
    lateralToCentral: { lo: 0.7, hi: 0.82 },
    canineToCentral: { lo: 0.82, hi: 0.94 },
    sourceNote:
      "ILLUSTRATIVE ONLY. Bands are drawn around commonly quoted mean tooth widths (about 8.5 / 6.5 / 7.5 mm) and are not from a verified study of your population.",
    sourceVerified: false,
    status: "DECLARED",
    warnings: ["Illustrative. Replace with a profile derived from your own cases before relying on width verdicts."],
  },
};

// ───────────── profiles derived from the clinician's own cases ─────────────

export interface CaseMeasurement {
  /** Anonymous id. Never a name. */
  caseId: string;
  /** Central width / length measured by the clinician on a cast or a calibrated frontal photo. */
  centralWL: number;
  lateralToCentral?: number;
  canineToCentral?: number;
  /** How the measurement was made. Used only for the record. */
  method: "CAST" | "CALIBRATED_PHOTO" | "CBCT" | "INTRAORAL_SCAN";
}

const q = (sorted: number[], p: number) => {
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};
const stats = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, s.length - 1));
  return { n: s.length, mean, sd, median: q(s, 0.5), p10: q(s, 0.1), p90: q(s, 0.9), sem: sd / Math.sqrt(s.length) };
};

export const MIN_ESTABLISHED = 30;
export const MIN_PROVISIONAL = 10;

/**
 * Build a profile from measured cases. The target is the MEDIAN, the band is the 10th-90th percentile.
 * Below 10 cases it refuses. Between 10 and 29 it is PROVISIONAL and says how wide the uncertainty on the median is.
 */
export function profileFromCases(
  id: string, label: string, population: string, basis: Basis, cases: CaseMeasurement[]
): Profile {
  if (cases.length < MIN_PROVISIONAL)
    throw new Error(`need at least ${MIN_PROVISIONAL} measured cases to derive a profile, got ${cases.length}`);
  const wl = stats(cases.map(c => c.centralWL));
  const lat = cases.filter(c => c.lateralToCentral !== undefined).map(c => c.lateralToCentral!);
  const can = cases.filter(c => c.canineToCentral !== undefined).map(c => c.canineToCentral!);
  const status = cases.length >= MIN_ESTABLISHED ? "ESTABLISHED" : "PROVISIONAL";
  const band = (v: number[]): Band | undefined => {
    if (v.length < MIN_PROVISIONAL) return undefined;
    const s = stats(v);
    return { lo: s.p10, hi: s.p90 };
  };
  const warnings: string[] = [];
  if (status === "PROVISIONAL")
    warnings.push(`only ${cases.length} cases; the median W/L is uncertain by about ±${(1.96 * wl.sem).toFixed(3)} (95%). Reach ${MIN_ESTABLISHED} before treating it as established.`);
  if (!lat.length || !can.length) warnings.push("lateral/canine ratios missing or too few; no width bands derived");
  const methods = [...new Set(cases.map(c => c.method))].join(", ");
  return {
    id, label, kind: "FROM_CASES", population, basis,
    centralWL: wl.median,
    centralWLBand: { lo: wl.p10, hi: wl.p90 },
    lateralToCentral: band(lat),
    canineToCentral: band(can),
    sourceNote: `Derived from ${cases.length} clinician-measured cases (${methods}); target = median, band = 10th-90th percentile. Population: ${population}.`,
    sourceVerified: true,           // verified in the sense that the data are the clinician's own; not a literature claim
    n: cases.length,
    status,
    warnings,
  };
}

// ───────────── use ─────────────

export function toTargets(p: Profile): Targets {
  return { centralWL: p.centralWL, profileId: p.id, sourceNote: `${p.sourceNote}${p.warnings.length ? " Caveat: " + p.warnings.join(" ") : ""}` };
}

/** Guard: a profile's target must sit inside its own band, and a band must be ordered. Catches typing mistakes. */
export function validateProfile(p: Profile): string[] {
  const e: string[] = [];
  if (p.centralWLBand.lo >= p.centralWLBand.hi) e.push("central W/L band is not ordered");
  if (p.centralWL < p.centralWLBand.lo || p.centralWL > p.centralWLBand.hi) e.push("central W/L target lies outside its own band");
  for (const [k, b] of [["lateralToCentral", p.lateralToCentral], ["canineToCentral", p.canineToCentral]] as const)
    if (b && (b.lo >= b.hi || b.lo <= 0 || b.hi > 1.5)) e.push(`${k} band is implausible`);
  return e;
}

export function selfTestProfiles(): void {
  let s = 5;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const mk = (n: number): CaseMeasurement[] => Array.from({ length: n }, (_, i) => ({
    caseId: `c${i}`, method: "CAST" as const,
    centralWL: 0.84 + gauss() * 0.04, lateralToCentral: 0.76 + gauss() * 0.04, canineToCentral: 0.88 + gauss() * 0.04,
  }));
  let refused = false;
  try { profileFromCases("x", "x", "x", "ANATOMICAL", mk(6)); } catch { refused = true; }
  console.log(`PROFILES: refuses to derive from 6 cases: ${refused}`);
  const prov = profileFromCases("eg-prov", "Egypt provisional", "Egyptian adults (clinic cohort)", "ANATOMICAL", mk(18));
  console.log(`  18 cases -> ${prov.status}, target ${prov.centralWL.toFixed(3)}, band ${prov.centralWLBand.lo.toFixed(2)}-${prov.centralWLBand.hi.toFixed(2)}; ${prov.warnings[0]}`);
  const est = profileFromCases("eg", "Egypt", "Egyptian adults (clinic cohort)", "ANATOMICAL", mk(60));
  console.log(`  60 cases -> ${est.status}, target ${est.centralWL.toFixed(3)}, lateral band ${est.lateralToCentral!.lo.toFixed(2)}-${est.lateralToCentral!.hi.toFixed(2)}, canine band ${est.canineToCentral!.lo.toFixed(2)}-${est.canineToCentral!.hi.toFixed(2)}`);
  console.log(`  validate: ${validateProfile(est).length === 0 && validateProfile(PROFILES["declared-080"]).length === 0 ? "all profiles consistent" : "PROBLEM"}`);
}
