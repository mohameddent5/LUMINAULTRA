import { resolutionLineText, type UiLang } from "./withholdText";

/**
 * Ruling 6: one analysis resolution per case.
 *
 * The whole-photo finder runs a ladder (1024, then 768, then 512) and every per-tooth fit and outline refinement runs at a
 * fixed side. Without a record, one case's numbers can come from two resolutions and nothing says so. So the case carries the
 * resolution the finder actually ran at, every stage's actual resolution beside it, and the reason for each step down.
 *
 * The rule is refuse, not force: a later stage that ran at a different resolution is a case-level refusal with a named cause,
 * because running a 1024 refinement on a 512 detection still carries the 512 placement error. A case with no resolution
 * recorded is pre-guard and refuses too, the same way saved data without the field is treated.
 */
export interface AnalysisResolution {
  /** the resolution the finder actually ran at, set once when the finder finishes */
  px: number;
  /** each stage's actual resolution, so a disagreement is data rather than an inference */
  stages: { finder: number | null; fit: number | null; refine: number | null };
  /** why the finder ladder stepped down, empty when it ran at the top */
  stepDown: string[];
}

export const EMPTY_RESOLUTION: AnalysisResolution = { px: 0, stages: { finder: null, fit: null, refine: null }, stepDown: [] };

export type ResolutionVerdict =
  | { ok: true }
  | { ok: false; cause: "no_resolution" | "mixed_resolution"; message: string };

export function resolutionVerdict(a: AnalysisResolution | null | undefined): ResolutionVerdict {
  if (!a || !a.px) {
    return {
      ok: false,
      cause: "no_resolution",
      message: "The analysis resolution was not recorded for this case, so no width, ratio or millimetre is printed.",
    };
  }
  const off = (Object.entries(a.stages) as [string, number | null][]).filter(([, v]) => v != null && v !== a.px);
  if (off.length) {
    return {
      ok: false,
      cause: "mixed_resolution",
      message: `This case was analysed at two resolutions: the finder at ${a.px} px, ${off.map(([k, v]) => `${k} at ${v} px`).join(", ")}. One resolution per case, so no width, ratio or millimetre is printed.`,
    };
  }
  return { ok: true };
}

/** The line the surfaces print beside the confidence grade. The wording lives in withholdText.ts so both locales come from one table. */
export function resolutionLine(a: AnalysisResolution | null | undefined, lang: UiLang = "en"): string {
  return resolutionLineText(a?.px, lang);
}

/** The case's resolution, built once when the finder finishes from the stages the reading client recorded. */
export function resolutionFrom(stages: { finder: number | null; fit: number | null; refine: number | null; stepDown: string[] }): AnalysisResolution {
  return { px: stages.finder ?? 0, stages: { finder: stages.finder, fit: stages.fit, refine: stages.refine }, stepDown: [...stages.stepDown] };
}

/**
 * Reading a saved case back. The field was added at record version 2, so a record written before it has no resolution at all and
 * is pre-guard: it refuses rather than inheriting a resolution from the device that opens it. The old `tier` field is the
 * confidence letter and is not read here; the letter comes from `confidence_grade` when the record carries it.
 */
export function resolutionFromRecord(audit: Record<string, unknown> | null | undefined): AnalysisResolution {
  if (!audit) return EMPTY_RESOLUTION;
  const px = typeof audit.analysis_resolution_px === "number" ? audit.analysis_resolution_px : 0;
  const st = audit.analysis_stages as { finder?: number | null; fit?: number | null; refine?: number | null } | null | undefined;
  const stepDown = Array.isArray(audit.resolution_step_down) ? (audit.resolution_step_down as string[]) : [];
  return {
    px,
    stages: { finder: st?.finder ?? null, fit: st?.fit ?? null, refine: st?.refine ?? null },
    stepDown: [...stepDown],
  };
}

/** The record version that first carried a resolution. A record below it is pre-guard. */
export const RESOLUTION_RECORD_VERSION = 2;
