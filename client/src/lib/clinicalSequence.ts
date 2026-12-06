/**
 * The clinical order of a smile-design case.
 *
 * The order is not ours. It is the nine-step clinical workflow in the DSD Domain
 * Guide for Developers (section 1, "The end-to-end clinical workflow"), and the
 * guide marks which steps an app covers. Analysis inside step 3 follows the guide's
 * own section order: facial reference lines (3.1), lip and smile (3.2), the photo
 * set (4.1), calibration (4.2), phonetics (4.3).
 *
 * The app's four screens (Patient, Photo, Design, Share) are a capture order, not a
 * clinical one. Anything the app reports must be emitted in the order below, so a
 * clinician reads facial frame first, then dentition, then phonetics, then design.
 */

export type StageId =
  | "consultation"
  | "capture"
  | "analysis"
  | "design"
  | "preview"
  | "scan"
  | "waxup"
  | "mockup"
  | "final";

export interface ClinicalStage {
  /** 1-based, exactly as the guide numbers them. */
  order: number;
  id: StageId;
  label: string;
  /** True for the steps the guide marks as covered by an app. */
  inApp: boolean;
  happens: string;
  data: string[];
}

export const GUIDE_SOURCE = "DSD Domain Guide for Developers, section 1 (clinical workflow)";

export const CLINICAL_SEQUENCE: readonly ClinicalStage[] = [
  { order: 1, id: "consultation", label: "Consultation", inApp: true, happens: "Patient says what they dislike: colour, shape, gaps, gums, crooked teeth", data: ["free text", "goals"] },
  { order: 2, id: "capture", label: "Photo and video capture", inApp: true, happens: "Standard photo set under a strict protocol", data: ["JPG/PNG", "short video"] },
  { order: 3, id: "analysis", label: "2D analysis", inApp: true, happens: "Draw reference lines, calibrate scale, evaluate proportions", data: ["landmarks", "lines", "ratios"] },
  { order: 4, id: "design", label: "Digital design", inApp: true, happens: "Propose new tooth shapes over the photo", data: ["tooth outlines", "templates"] },
  { order: 5, id: "preview", label: "Patient preview", inApp: true, happens: "Show before and after to the patient", data: ["overlay image"] },
  { order: 6, id: "scan", label: "3D scan", inApp: false, happens: "Intraoral scanner or impression gives 3D teeth", data: ["STL/PLY/OBJ"] },
  { order: 7, id: "waxup", label: "3D digital wax-up", inApp: false, happens: "Lab or software converts the 2D design to 3D", data: ["STL", "2D-to-3D match"] },
  { order: 8, id: "mockup", label: "Mock-up / trial smile", inApp: false, happens: "Printed or moulded preview tried in the mouth", data: ["physical"] },
  { order: 9, id: "final", label: "Preparation and final", inApp: false, happens: "Minimal reduction, then veneers or crowns bonded", data: ["prep guides", "CAD/CAM files"] },
];

/** Order inside stage 3, from the guide's own section numbers. */
export const ANALYSIS_ORDER = [
  { key: "facial_reference_lines", label: "Facial reference lines", guideSection: "3.1" },
  { key: "lip_and_smile", label: "Lip and smile terminology", guideSection: "3.2" },
  { key: "photo_set", label: "Standard photo set", guideSection: "4.1" },
  { key: "calibration", label: "Calibration: pixels to millimetres", guideSection: "4.2" },
  { key: "phonetics", label: "Phonetics (speech-based checks)", guideSection: "4.3" },
  { key: "proportions", label: "Proportions and measurements", guideSection: "7.2" },
] as const;

/** The app's four screens mapped onto clinical stages. A capture order, not a clinical one. */
export const APP_STEP_TO_STAGE: Record<number, StageId> = {
  0: "consultation",
  1: "capture",
  2: "analysis",
  3: "preview",
};

export function stageById(id: StageId): ClinicalStage | null {
  return CLINICAL_SEQUENCE.find((s) => s.id === id) ?? null;
}

/** Stages in clinical order, optionally only the ones an app covers. */
export function orderedStages(onlyInApp = false): ClinicalStage[] {
  return CLINICAL_SEQUENCE.filter((s) => !onlyInApp || s.inApp).slice().sort((a, b) => a.order - b.order);
}
