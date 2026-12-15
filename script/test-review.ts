/**
 * The clinician review, schema 1.3.0. Controlled inputs only: the verdict is the dentist's, the app never derives one, and
 * an untouched tooth is never an approved one. Also proves the export carries no identity and refuses a scope it cannot trust.
 * Run with `npm run test:review`.
 */
import { makePatientKey, makeProfileId, readStoredReview, contourKeyPrefix, idealReason, isDataOrigin, newPatientRecord, patientById, readPatients, writePatients, proposalSignature, readCaseIdentity, nextSaveIdentity, isPatientKey, validReview, approveAllPlan, approveAll, markCannotJudge, legacyVerdict, confidenceOf, collectionOf, REVIEW_REGIONS, type ReviewMap } from "../client/src/lib/review";
import { buildCaseSidecar, CASE_PAIR_SCHEMA, type CasePairInput } from "../client/src/lib/casePair";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };
const at = "2026-12-15T09:40:00.000Z";

// 1. keys
{
  const zeros = makePatientKey((b) => b.fill(0));
  check("a patient key is 32 hex characters", isPatientKey(zeros) && zeros === "0".repeat(32), zeros);
  check("two keys differ", makePatientKey() !== makePatientKey());
  check("an account id or a name is not a key", !isPatientKey("mohamed") && !isPatientKey("user_123") && !isPatientKey(""));
  check("a profile id is opaque hex too", isPatientKey(makeProfileId()));
}

// 2. what one click may cover
{
  const plan = approveAllPlan([
    { fdi: 13, displayed: true },
    { fdi: 12, displayed: true },
    { fdi: 11, displayed: true },
    { fdi: 21, displayed: false, excludedReason: "the trace was refused and nothing was drawn" },
    { fdi: 22, displayed: true },
  ]);
  check("approve-all covers exactly the displayed teeth", plan.covered.join(",") === "13,12,11,22", plan.covered.join(","));
  check("and lists what it leaves alone, with the reason", plan.excluded.length === 1 && plan.excluded[0]!.fdi === 21 && /refused/.test(plan.excluded[0]!.reason));
}

// 2b. a tooth the app flagged low confidence is not something one click may accept
{
  const plan = approveAllPlan([
    { fdi: 13, displayed: true },
    { fdi: 11, displayed: true, lowConfidence: true },
    { fdi: 21, displayed: false },
  ]);
  check("bulk covers only the eligible teeth", plan.covered.join(",") === "13", plan.covered.join(","));
  check("a low-confidence tooth is left out by name", plan.excluded.some((x) => x.fdi === 11 && /low confidence/.test(x.reason)));
  const after = approveAll({}, plan, at);
  check("and it stays unreviewed after the bulk accept", after[11] === undefined && after[21] === undefined);
  check("only a verdict he chooses puts one on it", markCannotJudge(after, 11, at)[11]!.verdict === "cannot_judge");
}

// 3. one click never overwrites a careful verdict, and never reaches an excluded tooth
{
  const existing: ReviewMap = { 12: { verdict: "redraw", target: "rules", regions: ["biting_edge"], effort: { edit_actions: 3 }, at } };
  const plan = approveAllPlan([{ fdi: 12, displayed: true }, { fdi: 13, displayed: true }, { fdi: 21, displayed: false }]);
  const next = approveAll(existing, plan, at);
  check("an earlier redraw survives the bulk accept", next[12]!.verdict === "redraw" && next[12]!.regions.length === 1);
  check("an untouched displayed tooth becomes accept_unchanged", next[13]!.verdict === "accept_unchanged");
  check("an excluded tooth stays unreviewed", next[21] === undefined);
  const judged = markCannotJudge(next, 21, at);
  check("only an explicit cannot_judge puts anything on it", judged[21]!.verdict === "cannot_judge");
}

// 4. validity: a verdict that contradicts itself is refused
{
  const base = { target: "rules", regions: [] as string[], effort: { edit_actions: 0 }, at };
  check("a clean accept is valid", validReview({ ...base, verdict: "accept_unchanged" }));
  check("accept with a region is not", !validReview({ ...base, verdict: "accept_unchanged", regions: ["width"] }));
  check("accept with edits is not", !validReview({ ...base, verdict: "accept_unchanged", effort: { edit_actions: 2 } }));
  check("an unknown verdict is not", !validReview({ ...base, verdict: "approved" }));
  check("an unknown region is not", !validReview({ ...base, verdict: "minor_touchup", regions: ["colour"] }));
  check("a negative edit count is not", !validReview({ ...base, verdict: "minor_touchup", effort: { edit_actions: -1 } }));
  check("a touch-up with a real region is", validReview({ ...base, verdict: "minor_touchup", regions: [REVIEW_REGIONS[2]!], effort: { edit_actions: 2 } }));
  // the verdict and the completed edit are separate facts: a touch-up that really happened keeps both
  check("a touch-up with a completed edit keeps the count", validReview({ ...base, verdict: "minor_touchup", regions: [REVIEW_REGIONS[2]!], effort: { edit_actions: 3 } }));
}

// 5. legacy and confidence
{
  check("1.1 with accepted reads as touched, severity unknown", legacyVerdict({ width_px: 100 }) === "touched_unspecified");
  check("1.1 without accepted reads as not reviewed", legacyVerdict(null) === "not_reviewed");
  check("a low-confidence flag keeps its reasons", confidenceOf(true, ["clipped_mask", ""]).reasons.join(",") === "clipped_mask");
  check("no flag means no reasons", confidenceOf(false, ["clipped_mask"]).reasons.length === 0);
}

// 6. the collection scope a held-out metric may trust
{
  check("a profile plus an origin is a scope", !!collectionOf(makeProfileId(), "https://luminaultra-sandy.vercel.app"));
  check("a missing profile is not", collectionOf(null, "https://x") === null);
  check("a missing origin is not", collectionOf(makeProfileId(), "") === null);
}

// 7. the export: schema, key, scope, verdict, and no identity anywhere
{
  const pt = (x: number, y: number) => ({ x, y });
  const square = [pt(0, 0), pt(100, 0), pt(100, 120), pt(0, 120)];
  const key = makePatientKey();
  const inp: CasePairInput = {
    id: "case-20261215-094000-test", at: new Date(at), appVersion: "test-build",
    frame: { w: 1280, h: 1024 }, photoName: "photo.jpg", designName: "design.png",
    view: { value: "closeup", basis: "test" }, calibration: null, grade: "B", ageYears: 34,
    patientKey: key, collection: { profile: makeProfileId(), origin: "https://luminaultra-sandy.vercel.app" },
    proposalSource: { kind: "rules", id: "test-build" },
    teeth: [{
      fdi: 11, name: "Central R", side: "R", design: square, displaySource: "traced edge", parametric: square,
      cervical: pt(50, 0), outlineSource: "traced", marginSource: "measured", marginShiftPx: 0,
      heightSource: "visible tooth", sentence: "outline from this tooth in the photo",
      review: { verdict: "minor_touchup", target: "rules", regions: ["biting_edge"], effort: { edit_actions: 2 }, at },
      confidence: confidenceOf(true, ["no_calibration"]),
    }, {
      fdi: 12, name: "Lateral R", side: "R", design: square, displaySource: "proportions", parametric: square,
      cervical: pt(50, 0), outlineSource: "proportions", marginSource: "estimated", marginShiftPx: 2,
      heightSource: "standard proportion", sentence: "outline from the proportions",
    }],
  };
  const s = buildCaseSidecar(inp) as any;
  check("the export is schema 1.3.0", s.schema_version === CASE_PAIR_SCHEMA && s.schema_version === "1.3.0");
  check("the patient block carries the key and no name", s.patient.key === key && !("name" in s.patient) && !("patient_name" in s));
  check("the collection scope is written", s.collection.profile.length === 32 && s.collection.origin === "https://luminaultra-sandy.vercel.app");
  check("the reviewed tooth carries its verdict", s.teeth[0].review.verdict === "minor_touchup" && s.teeth[0].review.effort.edit_actions === 2);
  check("the unreviewed tooth says so explicitly, and is never an accept", s.teeth[1].review.verdict === "not_reviewed" && s.teeth[1].review.target === null && s.teeth[1].accepted === null && s.teeth[1].accepted_ref === null);
  check("low confidence rides beside the verdict, not inside it", s.teeth[0].confidence.low === true && s.teeth[0].review.verdict !== "cannot_judge");
  check("no identity field anywhere in the serialized export", !/"(name|full_name|phone|dob|date_of_birth|record_number|email)"\s*:/i.test(JSON.stringify(s)));
}

// 8. an invalid review is refused at the door rather than exported as a countable verdict
{
  const pt = (x: number, y: number) => ({ x, y });
  const square = [pt(0, 0), pt(100, 0), pt(100, 120), pt(0, 120)];
  const inp: CasePairInput = {
    id: "case-x", at: new Date(at), appVersion: "t", frame: { w: 10, h: 10 }, photoName: "p", designName: "d",
    view: { value: "closeup", basis: "t" }, calibration: null, grade: "B",
    teeth: [{ fdi: 11, name: "C", side: "R", design: square, displaySource: "traced edge", parametric: square, cervical: pt(50, 0), outlineSource: "traced", marginSource: "measured", marginShiftPx: 0, heightSource: "visible tooth", sentence: "s",
      review: { verdict: "accept_unchanged", target: "rules", regions: ["width"], effort: { edit_actions: 0 }, at } as any }],
  };
  let threw = false;
  try { buildCaseSidecar(inp); } catch { threw = true; }
  check("a self-contradicting review is refused", threw);
}

// 9. what comes back from the device: a corrupt entry is dropped, a good one returns, the key rides along only when valid
{
  const good = { verdict: "minor_touchup", target: "rules", regions: ["biting_edge"], effort: { edit_actions: 1 }, at };
  const back = readStoredReview({ reviews: { 11: good, 12: { verdict: "approved" }, 13: null }, patientKey: makePatientKey() }, "sig-current");
  // a review with no fingerprint is kept but never attached to a design: it cannot say what it judged
  check("a stored verdict with no fingerprint is not applied to a design", back.reviews[11] === undefined && back.unattached === 1);
  const keyed = readStoredReview({ reviews: { 11: good, 12: { verdict: "approved" }, 13: null }, patientKey: makePatientKey(), proposalSig: "sig-current" }, "sig-current");
  check("a valid stored verdict comes back under its own proposal", keyed.reviews[11]?.verdict === "minor_touchup");
  check("an unknown stored verdict is dropped, not restored", keyed.reviews[12] === undefined && keyed.reviews[13] === undefined);
  check("a valid stored key rides along", isPatientKey(keyed.patientKey));
  check("a corrupt store reads as empty, not as a crash", Object.keys(readStoredReview("nonsense").reviews).length === 0 && readStoredReview(null).patientKey === undefined);
  check("a junk key is not restored", readStoredReview({ reviews: {}, patientKey: "mohamed" }).patientKey === undefined);
}

// 10. evidence origin: unspecified unless a person says otherwise, and never inferred
{
  const pt = (x: number, y: number) => ({ x, y });
  const sq = [pt(0, 0), pt(100, 0), pt(100, 120), pt(0, 120)];
  const base = { id: "case-o", at: new Date(at), appVersion: "t", frame: { w: 10, h: 10 }, photoName: "p", designName: "d",
    view: { value: "closeup" as const, basis: "t" }, calibration: null, grade: "B" as const,
    teeth: [{ fdi: 11, name: "C", side: "R", design: sq, displaySource: "traced edge" as const, parametric: sq, cervical: pt(50, 0), outlineSource: "traced" as const, marginSource: "measured" as const, marginShiftPx: 0, heightSource: "visible tooth" as const, sentence: "s" }] };
  const d0 = buildCaseSidecar({ ...base } as CasePairInput) as any;
  check("a case with no selected record claims no patient", d0.provenance.patient_record === "none" && d0.patient.key === null);
  const rec = newPatientRecord("Fixture");
  const dsel = buildCaseSidecar({ ...base, patientKey: rec.key, patientRecordSelected: true } as CasePairInput) as any;
  check("a selected record is carried as a patient link", dsel.provenance.patient_record === "selected" && dsel.patient.key === rec.key);
  check("a case with no stated origin exports unspecified", d0.provenance.data_origin === "unspecified");
  const d1 = buildCaseSidecar({ ...base, dataOrigin: "clinical" } as CasePairInput) as any;
  check("an explicit clinical origin is carried", d1.provenance.data_origin === "clinical");
  const d2 = buildCaseSidecar({ ...base, dataOrigin: "looks_real" } as any) as any;
  check("a junk origin falls back to unspecified, never to clinical", d2.provenance.data_origin === "unspecified");
  check("the origin vocabulary is closed", isDataOrigin("fixture") && !isDataOrigin("patient"));
  check("a stored case with no origin restores as unspecified", readStoredReview({ reviews: {} }).dataOrigin === "unspecified");
}

// 11. a patient is a RECORD, not a name: two records may share a name and are still two patients
{
  const mem: Record<string, string> = {};
  const store = { getItem: (k: string) => (k in mem ? mem[k]! : null), setItem: (k: string, v: string) => { mem[k] = v; } };
  const a = newPatientRecord("Same Name"), b = newPatientRecord("Same Name");
  check("two records with the same display name are two patients", a.name === b.name && a.id !== b.id && a.key !== b.key);
  check("a record id and key are opaque, and not the name", isPatientKey(a.id) && isPatientKey(a.key) && !a.key.includes("same"));
  const list = [a, b];
  writePatients(store, list);
  const back = readPatients(store);
  check("records round-trip through the device store", back.length === 2 && back[0]!.id === a.id && back[1]!.id === b.id);
  check("a case is found only under the record it was saved with", patientById(back, a.id)!.key === a.key && patientById(back, b.id)!.key === b.key && patientById(back, b.id)!.key !== a.key);
  check("no selection means no patient, not a guess", patientById(back, "") === null && patientById(back, "not-an-id") === null);
  check("a malformed record is dropped, not repaired", readPatients({ getItem: () => JSON.stringify([{ id: "x", key: "y", name: "z" }]) }).length === 0);
}

// 12. a review cannot attach itself to a different proposal
{
  const sq = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 120 }, { x: 0, y: 120 }];
  const sig1 = proposalSignature([{ fdi: 11, outline: sq }]);
  const sig2 = proposalSignature([{ fdi: 11, outline: sq.map((p) => ({ x: p.x, y: p.y + 40 })) }]);
  check("the same proposal gives the same signature", sig1 === proposalSignature([{ fdi: 11, outline: sq.map((p) => ({ ...p })) }]));
  check("a moved proposal gives a different signature", sig1 !== sig2);
  const good = { verdict: "redraw", target: "rules", regions: [], effort: { edit_actions: 0 }, at };
  const same = readStoredReview({ reviews: { 11: good }, proposalSig: sig1 }, sig1);
  check("a review made against this proposal is restored", same.reviews[11]?.verdict === "redraw" && !same.proposalChanged);
  const other = readStoredReview({ reviews: { 11: good }, proposalSig: sig1 }, sig2);
  check("a review made against another proposal is dropped, and says so", other.reviews[11] === undefined && other.proposalChanged === true);
  // membership: a tooth the clinician can judge is part of the proposal, so adding or removing one changes the identity
  const beside = [{ x: 300, y: 40 }, { x: 340, y: 40 }, { x: 340, y: 80 }, { x: 300, y: 80 }];
  check("adding a judged tooth changes the proposal identity",
    proposalSignature([{ fdi: 11, outline: sq }]) !== proposalSignature([{ fdi: 11, outline: sq }, { fdi: 12, outline: beside }]));
  check("removing a judged tooth changes it too",
    proposalSignature([{ fdi: 11, outline: sq }, { fdi: 12, outline: beside }]) !== proposalSignature([{ fdi: 12, outline: beside }]));
  // the bounding box is not the shape: a point moved inside the same box and the same point count must still register
  const dented = sq.map((p, i) => (i === 1 ? { x: p.x - 10, y: p.y + 60 } : { ...p }));
  check("a shape change inside the same bounding box changes the signature",
    proposalSignature([{ fdi: 11, outline: sq }]) !== proposalSignature([{ fdi: 11, outline: dented }]));
  check("a sub-pixel redraw does not", proposalSignature([{ fdi: 11, outline: sq }]) === proposalSignature([{ fdi: 11, outline: sq.map((p) => ({ x: p.x + 0.2, y: p.y - 0.3 })) }]));
  // what the clear control removes: every design and photo version of THIS case for THIS record, and nothing else
  const prefix = contourKeyPrefix("rec-a", "case-1");
  check("the clear prefix covers every design and photo version of the case",
    ["luminaContour:rec-a-case-1-1-tagA", "luminaContour:rec-a-case-1-2-tagB"].every((k) => k.startsWith(prefix)));
  check("it never reaches another patient's case on the same photo", !"luminaContour:rec-b-case-1-1-tagA".startsWith(prefix));
  check("and not another case of the same patient", !"luminaContour:rec-a-case-10-1-tagA".startsWith(prefix));
  check("a case with no patient record still has one prefix", contourKeyPrefix("", "case-1") === "luminaContour:none-case-1-");
  // a tooth with no drawn ideal says which rule removed it: the three states must never read alike
  const withheld = idealReason("withheld", "needs restorative or ortho planning: closing the gap to the ideal width takes about 1.1 mm a side, more than a composite or a veneer can credibly cover");
  const tol = idealReason("within_tolerance");
  const drawn = idealReason("drawn");
  check("withheld for planning says so, in the engine's own words", /planning/.test(withheld) && /1\.1 mm a side/.test(withheld), withheld.slice(0, 40));
  check("within tolerance says tolerance, not planning", /tolerance/.test(tol) && !/planning/.test(tol), tol.slice(0, 40));
  check("and the three states are three different sentences", withheld !== tol && tol !== drawn && withheld !== drawn);
  check("a tooth the design never described says nothing", idealReason(undefined) === "");
}

// 13. observation identity: one case keeps one local id, and every save takes the next sequence number
{
  const mem: Record<string, string> = {};
  const store = { getItem: (k: string) => (k in mem ? mem[k]! : null), setItem: (k: string, v: string) => { mem[k] = v; } };
  const k = "luminaCaseId:recordA:caseX";
  const first = readCaseIdentity(store, k);
  check("a case starts with a random local id and sequence 0", isPatientKey(first.local_id) && first.save_seq === 0);
  const s1 = nextSaveIdentity(store, k), s2 = nextSaveIdentity(store, k);
  check("two saves of one case share the local id", s1.local_id === s2.local_id && s1.local_id === first.local_id);
  check("and take sequence 1 then 2", s1.save_seq === 1 && s2.save_seq === 2);
  check("the sequence survives a fresh read", readCaseIdentity(store, k).save_seq === 2);
  const other = nextSaveIdentity(store, "luminaCaseId:recordB:caseX");
  check("a different patient record gets a different local id", other.local_id !== s1.local_id);
  const otherCase = nextSaveIdentity(store, "luminaCaseId:recordA:caseY");
  check("a different case gets a different local id", otherCase.local_id !== s1.local_id);
}

// 14. the export carries the identity, and the salted case_id stays as the receipt
{
  const pt = (x: number, y: number) => ({ x, y });
  const sq = [pt(0, 0), pt(100, 0), pt(100, 120), pt(0, 120)];
  const base = { at: new Date(at), appVersion: "t", frame: { w: 10, h: 10 }, photoName: "p", designName: "d",
    view: { value: "closeup" as const, basis: "t" }, calibration: null, grade: "B" as const,
    teeth: [{ fdi: 11, name: "C", side: "R", design: sq, displaySource: "traced edge" as const, parametric: sq, cervical: pt(50, 0), outlineSource: "traced" as const, marginSource: "measured" as const, marginShiftPx: 0, heightSource: "visible tooth" as const, sentence: "s" }] };
  const lid = makeProfileId();
  const a = buildCaseSidecar({ ...base, id: "case-a", localId: lid, saveSeq: 1 } as CasePairInput) as any;
  const b = buildCaseSidecar({ ...base, id: "case-b", localId: lid, saveSeq: 2 } as CasePairInput) as any;
  check("two saves carry one local_id", a.local_id === b.local_id && a.local_id === lid);
  check("with the sequence going up", a.save_seq === 1 && b.save_seq === 2);
  check("and different salted receipts", a.case_id !== b.case_id);
  const none = buildCaseSidecar({ ...base, id: "case-c" } as CasePairInput) as any;
  check("a case with no identity exports nulls, not a fake id", none.local_id === null && none.save_seq === null);
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall review checks passed");
process.exit(failed ? 1 : 0);
