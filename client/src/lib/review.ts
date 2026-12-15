/**
 * The clinician's review of a proposal, schema 1.2.0. Pure functions only: the dentist's verdict is the measurement, the
 * app never derives one, and an untouched tooth is never an approved one.
 *
 * Two limits are written into the data rather than left to whoever reads it later:
 *  - the patient key is stable inside ONE browser profile on ONE origin. Another device, another browser, or the preview
 *    origin is a different key for the same person, and nothing here can tell. Cases from mixed or unknown provenance are
 *    never pooled and never reported as a verified patient-disjoint score.
 *  - effort is counted in meaningful edit actions the app performed. Wall-clock time is not hands-on effort and is not recorded.
 */

export const REVIEW_SCHEMA = "1.2.0";

export const REVIEW_VERDICTS = ["accept_unchanged", "minor_touchup", "redraw", "cannot_judge"] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];

export const REVIEW_REGIONS = ["width", "gum_margin", "biting_edge", "contour"] as const;
export type ReviewRegion = (typeof REVIEW_REGIONS)[number];

/** What kind of evidence this case is. The app never infers it from how real a photo looks: it starts UNSPECIFIED and
 *  only a person can say "clinical" or "fixture". A report may call a case clinical evidence only when this says clinical. */
export const DATA_ORIGINS = ["unspecified", "clinical", "fixture"] as const;
export type DataOrigin = (typeof DATA_ORIGINS)[number];
export function isDataOrigin(v: unknown): v is DataOrigin {
  return typeof v === "string" && (DATA_ORIGINS as readonly string[]).includes(v);
}

/** The scope of the patient key, in the words the export and the report carry. */
export const KEY_SCOPE_NOTE =
  "the patient key is stable within one browser profile on one origin only; a case from another device, another browser profile or the preview origin carries a different key for the same person, so cases of mixed or unknown provenance are not pooled and no patient-disjoint score is claimed";

export interface ToothReview {
  verdict: ReviewVerdict;
  /** what the dentist was looking at: the rules proposal as it stands, or a named model's output */
  target: string;
  /** which parts the dentist says needed correcting. Empty is allowed: a touch-up can be shape without a named region. */
  regions: ReviewRegion[];
  /** meaningful edit actions the app performed on this tooth. Not elapsed time. */
  effort: { edit_actions: number };
  at: string;
}

export type ReviewMap = Record<number, ToothReview>;

/** 32 hex characters, 128 random bits, made on the device. Never derived from anything about the person. */
export function makePatientKey(fill: (b: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b)): string {
  const b = fill(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * The collection scope a case was made in: an opaque profile id made once in this browser profile, and the origin the app
 * ran on. It is not an account id and not a fingerprint - it says only "this browser profile, this origin", which is the
 * widest scope inside which patient keys can be trusted to be the same person.
 */
export interface CollectionScope { profile: string; origin: string }

export function makeProfileId(fill: (b: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b)): string {
  const b = fill(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** The profile id for this browser profile: made once, kept in local storage, opaque. Never an account id or a fingerprint. */
export function profileId(
  store: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage === "undefined" ? null : localStorage,
): string {
  if (!store) return makeProfileId();
  const cur = store.getItem("luProfileId");
  if (isPatientKey(cur)) return cur;
  const k = makeProfileId();
  store.setItem("luProfileId", k);
  return k;
}

/** A collection is usable for held-out grouping only when both parts are present. Unknown is never treated as a match. */
export function collectionOf(profile: unknown, origin: unknown): CollectionScope | null {
  return isPatientKey(profile) && typeof origin === "string" && !!origin ? { profile, origin } : null;
}

export function isPatientKey(k: unknown): k is string {
  return typeof k === "string" && /^[0-9a-f]{32}$/.test(k);
}

/** A review is valid when the verdict is one the schema knows, the target is stated, and effort is a whole count. */
export function validReview(r: unknown): r is ToothReview {
  if (!r || typeof r !== "object") return false;
  const v = r as Partial<ToothReview>;
  if (!REVIEW_VERDICTS.includes(v.verdict as ReviewVerdict)) return false;
  if (typeof v.target !== "string" || !v.target) return false;
  if (!Array.isArray(v.regions) || v.regions.some((g) => !REVIEW_REGIONS.includes(g as ReviewRegion))) return false;
  const n = v.effort?.edit_actions;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return false;
  if (typeof v.at !== "string" || !v.at) return false;
  // accept_unchanged with regions or with edits contradicts itself: something was changed, so it was not unchanged
  if (v.verdict === "accept_unchanged" && (v.regions.length > 0 || n > 0)) return false;
  return true;
}

/** A tooth the dentist could see a proposal for, and which may therefore be covered by one click. */
export interface ReviewableTooth {
  fdi: number;
  /** the design drew this tooth, so a verdict on it is a verdict on something he actually saw */
  displayed: boolean;
  /** the app flagged this tooth as low confidence: a clipped or refused mask. It needs the dentist's own verdict. */
  lowConfidence?: boolean;
  /** why this tooth cannot be covered by a single click, when it cannot */
  excludedReason?: string;
}

export interface ApproveAllPlan {
  /** the teeth the one click covers, listed so the count is never implicit */
  covered: number[];
  /** the teeth it leaves alone, with the reason, so an excluded tooth cannot be quietly accepted */
  excluded: { fdi: number; reason: string }[];
}

/** What one "accept all displayed teeth" click would cover. It never reaches a tooth that was not displayed. */
export function approveAllPlan(teeth: ReviewableTooth[]): ApproveAllPlan {
  const covered: number[] = [], excluded: { fdi: number; reason: string }[] = [];
  for (const t of teeth) {
    if (!t.displayed) { excluded.push({ fdi: t.fdi, reason: t.excludedReason || "this tooth was not displayed, so there is nothing to accept" }); continue; }
    // a tooth the app itself flagged is not something one click may accept: it needs the dentist to look at it
    if (t.lowConfidence) { excluded.push({ fdi: t.fdi, reason: "the app flagged this tooth low confidence, so it needs your own verdict" }); continue; }
    covered.push(t.fdi);
  }
  return { covered, excluded };
}

/**
 * Apply one click. Teeth already reviewed keep the dentist's earlier verdict: a second click must not overwrite a careful
 * "redraw" with a bulk "accept". Excluded teeth stay unreviewed - they are never marked accept_unchanged, and only an
 * explicit cannot_judge from the dentist puts anything on them.
 */
export function approveAll(existing: ReviewMap, plan: ApproveAllPlan, at: string, target = "rules"): ReviewMap {
  const next: ReviewMap = { ...existing };
  for (const fdi of plan.covered) {
    if (next[fdi]) continue;
    next[fdi] = { verdict: "accept_unchanged", target, regions: [], effort: { edit_actions: 0 }, at };
  }
  return next;
}

/** Mark a tooth the dentist says cannot be judged from this photo. The only way an excluded tooth gets a verdict. */
export function markCannotJudge(existing: ReviewMap, fdi: number, at: string, target = "rules"): ReviewMap {
  return { ...existing, [fdi]: { verdict: "cannot_judge", target, regions: [], effort: { edit_actions: 0 }, at } };
}

/** A local patient record: an opaque id, the dentist's own display name for it, and the opaque patient key. Two records
 *  can carry the SAME display name and are still two different patients, and renaming one does not change its id or its key.
 *  A case is tied to a record the dentist explicitly selected; free text on its own is not a patient. */
export interface PatientRecord {
  id: string;
  name: string;
  key: string;
  at: string;
}

const PATIENTS_STORE = "luminaPatients";

/** The local patient records, newest first. Anything malformed is dropped rather than repaired into a patient. */
export function readPatients(store: Pick<Storage, "getItem"> | null): PatientRecord[] {
  if (!store) return [];
  let raw: unknown = null;
  try { raw = JSON.parse(store.getItem(PATIENTS_STORE) || "[]"); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is PatientRecord =>
    !!r && typeof r === "object"
    && isPatientKey((r as PatientRecord).id)
    && isPatientKey((r as PatientRecord).key)
    && typeof (r as PatientRecord).name === "string");
}

export function writePatients(store: Pick<Storage, "setItem"> | null, list: PatientRecord[]): void {
  if (!store) return;
  try { store.setItem(PATIENTS_STORE, JSON.stringify(list)); } catch { /* storage full: the record lives for this case only */ }
}

/** A new record. The id and the key are both random and independent of the name: the name is a label, not an identity. */
export function newPatientRecord(name: string, at = new Date().toISOString()): PatientRecord {
  return { id: makeProfileId(), name: name.trim(), key: makePatientKey(), at };
}

/** The record a case belongs to, by the id the dentist selected. No selection means no patient, not a guess. */
export function patientById(list: PatientRecord[], id: string | null | undefined): PatientRecord | null {
  if (!id) return null;
  return list.find((r) => r.id === id) ?? null;
}

/** One case's observation identity: a random local id made when the case is first opened, and a save counter that goes up
 *  by one on every save of that same observation. Neither is derived from the photo or the person. Two saves of one case
 *  therefore share a local_id and differ only in save_seq, which is what lets a reader collapse them into one row. */
export interface CaseIdentity { local_id: string; save_seq: number }

export function readCaseIdentity(store: Pick<Storage, "getItem" | "setItem"> | null, key: string): CaseIdentity {
  if (!store || !key) return { local_id: makeProfileId(), save_seq: 0 };
  let saved: unknown = null;
  try { saved = JSON.parse(store.getItem(key) || "null"); } catch { saved = null; }
  const o = saved as Partial<CaseIdentity> | null;
  if (o && isPatientKey(o.local_id) && typeof o.save_seq === "number" && o.save_seq >= 0) return { local_id: o.local_id, save_seq: Math.floor(o.save_seq) };
  // the id is made when the case is first opened and written straight away, so the first read and every later save agree
  const fresh: CaseIdentity = { local_id: makeProfileId(), save_seq: 0 };
  try { store.setItem(key, JSON.stringify(fresh)); } catch { /* storage full: this case still exports one id for this session */ }
  return fresh;
}

/** The identity for the NEXT save: the same local id, the sequence one higher. Written before the save returns, so a save
 *  that is repeated never reuses a sequence number. */
export function nextSaveIdentity(store: Pick<Storage, "getItem" | "setItem"> | null, key: string): CaseIdentity {
  const cur = readCaseIdentity(store, key);
  const next = { local_id: cur.local_id, save_seq: cur.save_seq + 1 };
  if (store && key) { try { store.setItem(key, JSON.stringify(next)); } catch { /* storage full: the export still carries the number */ } }
  return next;
}

/** A fingerprint of the proposal the dentist actually looked at. A stored review is only restored when this still matches,
 *  so a review can never attach itself to a different or re-versioned proposal without anyone noticing. */
export function proposalSignature(teeth: { fdi: number; outline: { x: number; y: number }[] }[]): string {
  return teeth
    .slice()
    .sort((a, b) => a.fdi - b.fdi)
    .map((t) => {
      const o = t.outline || [];
      if (o.length < 3) return `${t.fdi}:none`;
      const xs = o.map((p) => p.x), ys = o.map((p) => p.y);
      const x0 = Math.round(Math.min(...xs)), x1 = Math.round(Math.max(...xs));
      const y0 = Math.round(Math.min(...ys)), y1 = Math.round(Math.max(...ys));
      return `${t.fdi}:${o.length}:${x0},${y0},${x1},${y1}`;
    })
    .join("|");
}

/** Read a stored review blob back. Anything malformed, or a verdict the schema does not know, is dropped rather than
 *  restored: a corrupt entry must not become a countable verdict, and it must not throw on the way in either. */
export function readStoredReview(raw: unknown, currentSignature?: string): { reviews: ReviewMap; patientKey?: string; dataOrigin: DataOrigin; proposalChanged?: boolean } {
  if (!raw || typeof raw !== "object") return { reviews: {}, dataOrigin: "unspecified" };
  const o = raw as { reviews?: unknown; patientKey?: unknown; dataOrigin?: unknown };
  const reviews: ReviewMap = {};
  if (o.reviews && typeof o.reviews === "object") {
    for (const [k, v] of Object.entries(o.reviews as Record<string, unknown>)) {
      const fdi = Number(k);
      if (!Number.isFinite(fdi) || !validReview(v)) continue;
      reviews[fdi] = v as ToothReview;
    }
  }
  const patientKey = isPatientKey(o.patientKey) ? o.patientKey : undefined;
  // an unknown or missing origin is UNSPECIFIED, never upgraded by guessing
  const dataOrigin: DataOrigin = isDataOrigin(o.dataOrigin) ? o.dataOrigin : "unspecified";
  // a review made against a different proposal is NOT restored: it would be a verdict on something the dentist never saw
  const sig = (o as { proposalSig?: unknown }).proposalSig;
  if (currentSignature && typeof sig === "string" && sig !== currentSignature) {
    return { reviews: {}, dataOrigin, proposalChanged: true };
  }
  return patientKey ? { reviews, patientKey, dataOrigin } : { reviews, dataOrigin };
}

/** Verdicts a 1.1.0 file can be read back as. Severity was never recorded there, so it is never invented. */
export function legacyVerdict(accepted: unknown): "touched_unspecified" | "not_reviewed" {
  return accepted ? "touched_unspecified" : "not_reviewed";
}

/** Low confidence is the app's own flag, kept apart from the dentist's verdict. It never becomes a verdict. */
export function confidenceOf(low: boolean, reasons: string[]): { low: boolean; reasons: string[] } {
  return { low: !!low, reasons: low ? reasons.filter(Boolean) : [] };
}
