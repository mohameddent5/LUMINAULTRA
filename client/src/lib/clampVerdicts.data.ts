/**
 * Clamp verdicts from the literature review of 6 Dec 2026 (`clamp_verdicts.csv`,
 * 40 rows). One row per landmark: how tightly it may be bounded and what the
 * bound depends on.
 *
 * The point of this file is what it forbids. Only one true anatomical hard clamp
 * exists (crown height / anatomical crown height, 0.70-0.99, because a healthy
 * free gingival margin cannot sit apical to the CEJ). Everything else is wide,
 * soft, report-only or not evaluable from a frontal photograph.
 *
 * Data only; the rules live in `detectionPriors.ts`.
 */

export type ClampType =
  | "hard"
  | "hard_directional"
  | "consistency"
  | "soft"
  | "score_band"
  | "no_clamp"
  | "not_evaluable"
  | "not_applicable"
  | "do_not_use";

export interface ClampVerdictRow {
  landmark: string;
  tooth: string;
  /** Verbatim verdict wording from the CSV, mapped to ClampType by clampTypeOf(). */
  verdict: string;
  clampType: ClampType;
  low: number | null;
  high: number | null;
  unit: string;
  /** Which landmark the bound is about: the free gingival margin, the CEJ, or neither. */
  dependsOn: "FGM" | "CEJ" | "none" | "FGM vs CEJ" | "FGM (clinical) / CEJ (anatomic)" | "FGM / CEJ";
  rationale: string;
}

export const CLAMP_VERDICTS: readonly ClampVerdictRow[] = [
  { landmark: "gingival_zenith_position", tooth: "maxillary_central", verdict: "hard (directional) + wide numeric", clampType: "hard_directional", low: -0.3, high: 2.5, unit: "mm from VBM", dependsOn: "FGM", rationale: "96% distal / 3% coincident / 1% mesial pooled; study means 0.41-1.10, single-tooth max 2.50. A tight 0.6-1.7 clamp would reject the Pankhem population (mean 0.41)" },
  { landmark: "gingival_zenith_position", tooth: "maxillary_lateral", verdict: "wide hard", clampType: "hard", low: -0.3, high: 1.8, unit: "mm from VBM", dependsOn: "FGM", rationale: "84/14/1 pooled; means 0.22-0.61, SD up to 0.43" },
  { landmark: "gingival_zenith_position", tooth: "maxillary_canine", verdict: "wide hard only", clampType: "hard", low: -0.6, high: 1.2, unit: "mm from VBM", dependsOn: "FGM", rationale: "43/44/5 pooled; Chu 97.5% coincident vs Zagar 60% distal. Requiring a distal zenith here would reject correct anatomy" },
  { landmark: "gingival_zenith_position", tooth: "maxillary_first_premolar", verdict: "soft prior", clampType: "soft", low: -0.2, high: 0.6, unit: "mm from VBM", dependsOn: "FGM", rationale: "single study (Pankhem 2020), 0.18 +/- 0.17" },
  { landmark: "gingival_zenith_position", tooth: "maxillary_second_premolar", verdict: "soft prior", clampType: "soft", low: -0.2, high: 0.6, unit: "mm from VBM", dependsOn: "FGM", rationale: "single study (Pankhem 2020), 0.17 +/- 0.16" },
  { landmark: "gingival_zenith_level", tooth: "maxillary_lateral", verdict: "hard (directional)", clampType: "hard_directional", low: 0, high: 2.0, unit: "mm coronal to central-canine line", dependsOn: "FGM", rationale: "82% coronal pooled; 0.60-0.94 across studies, max 1.8-2.0. Coronal only; the 18% apical cases must not be rejected" },
  { landmark: "gingival_zenith_level", tooth: "maxillary_canine", verdict: "no clamp", clampType: "no_clamp", low: -1.5, high: 1.5, unit: "mm vs central zenith", dependsOn: "FGM", rationale: "textbook 'level or slightly apical' vs Ke 2018 +0.68 coronal (SD 0.91). Sign flips between sources" },
  { landmark: "gingival_zenith_level", tooth: "maxillary_first_premolar", verdict: "soft prior", clampType: "soft", low: 0.3, high: 2.0, unit: "mm coronal to canine-based line", dependsOn: "FGM", rationale: "two cast studies agree (1.04, 1.20) but both single-region samples" },
  { landmark: "gingival_zenith_level", tooth: "maxillary_second_premolar", verdict: "soft prior", clampType: "soft", low: 0.7, high: 2.5, unit: "mm coronal to canine-based line", dependsOn: "FGM", rationale: "two cast studies (1.56, 1.80/1.90)" },
  { landmark: "clinical_crown_height", tooth: "maxillary_central", verdict: "wide hard", clampType: "hard", low: 7.4, high: 11.9, unit: "mm zenith to incisal edge", dependsOn: "FGM", rationale: "single study, 252 teeth, mean 9.67 SD 1.09; consistent with Perez 9.35 and Korean 9.89" },
  { landmark: "clinical_crown_height", tooth: "maxillary_lateral", verdict: "wide hard", clampType: "hard", low: 5.7, high: 10.6, unit: "mm", dependsOn: "FGM", rationale: "8.12 SD 1.22" },
  { landmark: "clinical_crown_height", tooth: "maxillary_canine", verdict: "wide hard", clampType: "hard", low: 6.8, high: 11.5, unit: "mm", dependsOn: "FGM", rationale: "9.13 SD 1.19" },
  { landmark: "clinical_crown_height", tooth: "maxillary_first_premolar", verdict: "soft prior", clampType: "soft", low: 5.9, high: 8.9, unit: "mm", dependsOn: "FGM", rationale: "7.37 SD 0.74, single study" },
  { landmark: "clinical_crown_height", tooth: "maxillary_second_premolar", verdict: "soft prior", clampType: "soft", low: 4.9, high: 8.8, unit: "mm", dependsOn: "FGM", rationale: "6.81 SD 0.98, single study" },
  { landmark: "anatomical_crown_height", tooth: "maxillary_central", verdict: "hard", clampType: "hard", low: 9.6, high: 13.1, unit: "mm CEJ to incisal edge", dependsOn: "CEJ", rationale: "11.43 SD 0.90; anatomical, not view dependent" },
  { landmark: "anatomical_crown_height", tooth: "maxillary_lateral", verdict: "hard", clampType: "hard", low: 8.3, high: 11.7, unit: "mm", dependsOn: "CEJ", rationale: "10.03 SD 0.85" },
  { landmark: "anatomical_crown_height", tooth: "maxillary_canine", verdict: "hard", clampType: "hard", low: 8.8, high: 12.6, unit: "mm", dependsOn: "CEJ", rationale: "10.69 SD 0.97" },
  { landmark: "cch_ach_ratio", tooth: "maxillary_anterior", verdict: "hard consistency check", clampType: "consistency", low: 0.70, high: 0.99, unit: "clinical/anatomical crown height", dependsOn: "FGM vs CEJ", rationale: "a free gingival margin cannot sit apical to the CEJ without recession; ratio >1 is anatomically impossible on a healthy tooth. Use as a cross-landmark check, not a target" },
  { landmark: "width_height_ratio", tooth: "maxillary_central", verdict: "very wide hard only", clampType: "hard", low: 0.65, high: 1.05, unit: "width/height", dependsOn: "FGM (clinical) / CEJ (anatomic)", rationale: "natural 0.86-0.92, anatomic unworn 0.78, worn 0.87, ideal 0.78-0.82. Anything tighter rejects normal or worn teeth" },
  { landmark: "width_height_ratio", tooth: "maxillary_lateral", verdict: "very wide hard only", clampType: "hard", low: 0.60, high: 1.00, unit: "width/height", dependsOn: "FGM / CEJ", rationale: "natural 0.86, anatomic unworn 0.73, worn 0.79" },
  { landmark: "width_height_ratio", tooth: "maxillary_canine", verdict: "very wide hard only", clampType: "hard", low: 0.60, high: 1.00, unit: "width/height", dependsOn: "FGM / CEJ", rationale: "natural 0.89, anatomic unworn 0.73, worn 0.81" },
  { landmark: "width_height_ratio_ideal", tooth: "maxillary_central", verdict: "score band only", clampType: "score_band", low: 0.78, high: 0.82, unit: "width/height", dependsOn: "none", rationale: "pleasing-smile norm, not anatomy. Never a clamp" },
  { landmark: "incisal_edge_display_at_rest", tooth: "maxillary_central", verdict: "no clamp", clampType: "no_clamp", low: 3, high: 4, unit: "mm (women)", dependsOn: "none", rationale: "depends on lip length, age, sex; needs a lip landmark we may not have" },
  { landmark: "incisal_edge_display_at_rest", tooth: "maxillary_central", verdict: "no clamp", clampType: "no_clamp", low: 1, high: 2, unit: "mm (men)", dependsOn: "none", rationale: "same" },
  { landmark: "incisal_edge_position", tooth: "maxillary_central", verdict: "no clamp", clampType: "no_clamp", low: null, high: null, unit: "E-sound midpoint", dependsOn: "none", rationale: "dynamic, video-based clinical norm" },
  { landmark: "incisal_edge_labial_tangent", tooth: "maxillary_central", verdict: "not applicable", clampType: "not_applicable", low: null, high: null, unit: "85 deg in profile", dependsOn: "none", rationale: "single study, profile view; we work frontal" },
  { landmark: "crown_angulation_tip", tooth: "maxillary_central", verdict: "soft prior", clampType: "soft", low: -3, high: 13, unit: "degrees mesial tip", dependsOn: "none", rationale: "Andrews 5 deg; individual variation is several degrees and perspective shifts the edge slope in a photo" },
  { landmark: "crown_angulation_tip", tooth: "maxillary_lateral", verdict: "soft prior", clampType: "soft", low: 1, high: 17, unit: "degrees", dependsOn: "none", rationale: "Andrews 9 deg" },
  { landmark: "crown_angulation_tip", tooth: "maxillary_canine", verdict: "soft prior", clampType: "soft", low: 3, high: 19, unit: "degrees", dependsOn: "none", rationale: "Andrews 11 deg" },
  { landmark: "biologic_width", tooth: "all", verdict: "anatomical constant, not a photo clamp", clampType: "not_evaluable", low: 2.0, high: 2.0, unit: "mm supracrestal attachment", dependsOn: "CEJ", rationale: "Gargiulo 0.69/0.97/1.07. Real, but bone is not visible in a photo so it cannot be evaluated" },
  { landmark: "contact_point_to_bone", tooth: "all anterior", verdict: "not evaluable from a photo", clampType: "not_evaluable", low: 5, high: 5, unit: "mm for 98% papilla fill", dependsOn: "CEJ", rationale: "needs alveolar bone level" },
  { landmark: "papilla_height", tooth: "maxillary_anterior", verdict: "soft prior", clampType: "soft", low: 30, high: 55, unit: "% of crown height", dependsOn: "FGM", rationale: "43-51% means with wide spread; single study" },
  { landmark: "interdental_contact_area", tooth: "maxillary_anterior", verdict: "no clamp", clampType: "no_clamp", low: null, high: null, unit: "50:40:30 rule", dependsOn: "FGM", rationale: "design heuristic, large natural variation" },
  { landmark: "red_proportion", tooth: "maxillary_anterior", verdict: "score band only", clampType: "score_band", low: 62, high: 80, unit: "% successive width ratio", dependsOn: "none", rationale: "preference norm (70 typical), not anatomy" },
  { landmark: "golden_percentage", tooth: "maxillary_anterior", verdict: "do not use", clampType: "do_not_use", low: null, high: null, unit: "25/15/10", dependsOn: "none", rationale: "not supported by natural teeth" },
  { landmark: "golden_proportion", tooth: "maxillary_anterior", verdict: "do not use", clampType: "do_not_use", low: null, high: null, unit: "0.618", dependsOn: "none", rationale: "no evidence in natural smiles" },
  { landmark: "tolerance_zenith_asymmetry", tooth: "all", verdict: "scoring band", clampType: "score_band", low: 0.5, high: 1.0, unit: "mm", dependsOn: "FGM", rationale: "perceptual: under 0.5 undetectable, over 1.0 rated less attractive" },
  { landmark: "tolerance_incisal_plane_cant", tooth: "maxillary_anterior", verdict: "scoring band", clampType: "score_band", low: 1, high: 3, unit: "mm", dependsOn: "none", rationale: "Kokich 1999: 1 mm for orthodontists and dentists, 3 mm for laypeople" },
  { landmark: "tolerance_open_embrasure", tooth: "maxillary_anterior", verdict: "scoring band", clampType: "score_band", low: 2, high: 3, unit: "mm", dependsOn: "FGM", rationale: "Kokich 1999: 2 mm orthodontists, 3 mm dentists and laypeople" },
  { landmark: "landmark_error_benchmark", tooth: "all", verdict: "metric definition", clampType: "score_band", low: 2, high: 2, unit: "mm mean landmark error", dependsOn: "none", rationale: "dental AI convention; 65% of landmarks within 1 mm, 81% within 2 mm is state of the art. Requires a px-to-mm scale" },
];
