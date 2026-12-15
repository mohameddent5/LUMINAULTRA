/**
 * A changed proposal, end to end, for the same patient and the same case.
 *
 * The rule this pins: a review and a retrace belong to the design they were made on. When the design changes, that work
 * is neither applied to the new outline nor destroyed: it stays on this device under its original identity, inactive,
 * and comes back only when that design is on screen again, or when the dentist clears it. Nothing made against another
 * design may reach the panel or the export.
 *
 * The change is real and parametric: the two central crowns are made 10 px longer through autoDesign, exactly as the app
 * builds a design, with the patient key and the case key held constant. There is no hook in the shipped app for any of
 * this; the fixture drives the same store and export functions the app calls.
 *
 * Run with `npm run test:proposal-change`.
 */
import { autoDesign } from "../client/src/lib/autoDesign";
import { proposalSignature, proposalTag, readStoredReview, writeStoredReview, makePatientKey, type ReviewMap } from "../client/src/lib/review";
import { buildCaseSidecar, teethFromDesign } from "../client/src/lib/casePair";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` - ${extra}` : ""}`); if (!ok) failed++; };

/* ---- a browser store, the same calls the app makes ---- */
const store = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
};

/* ---- the same patient, the same photo, one parametric change to the crown geometry ---- */
let id = 0;
const tooth = (cx: number, bw: number, bottom: number) => ({ id: id++, cx, cy: bottom - 25, bx: cx - bw / 2, by: bottom - 50, bw, bh: 50, incisalDown: true, solidity: 0.95 });
const row = (lengthen: number) => [tooth(60, 26, 138), tooth(105, 28, 130), tooth(160, 40, 128 + lengthen), tooth(215, 40, 129 + lengthen), tooth(268, 28, 131), tooth(312, 26, 136)];
const face = () => ({
  ipl: [{ x: 100, y: 10 }, { x: 280, y: 10 }],
  mid: [{ x: 186, y: 0 }, { x: 186, y: 200 }],
  com: [{ x: 90, y: 120 }, { x: 285, y: 120 }],
  lowerLip: [60, 105, 160, 215, 268, 312].map((x) => ({ x, y: 170 })),
  mouthInner: [{ x: 90, y: 110 }, { x: 285, y: 110 }],
  irisPx: 40,
  marks: { glabella: { x: 186, y: -40 }, subnasale: { x: 186, y: 60 }, stomion: { x: 186, y: 100 }, menton: { x: 186, y: 200 }, upperLip: { x: 186, y: 90 } },
});
const design = (lengthen: number) => autoDesign({ face: face() as never, teeth: row(lengthen), region: { x0: 0, y0: 0 } } as never, null);
const judged = (d: NonNullable<ReturnType<typeof design>>) => d.teeth.filter((t) => !t.extra).map((t) => ({ fdi: t.fdi, outline: t.poly }));

const d1 = design(0);
const d2 = design(10);
check("both proposals are produced for the same patient and case", !!d1 && !!d2);
if (!d1 || !d2) { console.log(`\n${failed} FAILED`); process.exit(1); }
const sig1 = proposalSignature(judged(d1));
const sig2 = proposalSignature(judged(d2));
check("the rendered crown geometry actually changed", JSON.stringify(judged(d1)) !== JSON.stringify(judged(d2)));
check("so the proposal identity changed with it", sig1 !== sig2, `${sig1.slice(0, 18)}... vs ${sig2.slice(0, 18)}...`);
check("and the retrace is stored apart for each proposal", proposalTag(sig1) !== proposalTag(sig2));

/* ---- the app's own keys for one patient record and one case ---- */
const patientKey = makePatientKey();
const reviewKey = "luminaReview:rec-a:case-1";
const contourKey = (sig: string) => `luminaContour:rec-a-case-1-1-${proposalTag(sig)}`;
const at = "2026-12-15T10:00:00.000Z";
const review: ReviewMap = {
  11: { verdict: "minor_touchup", target: "rules", regions: ["biting_edge"], effort: { edit_actions: 1 }, at },
  21: { verdict: "redraw", target: "rules", regions: [], effort: { edit_actions: 0 }, at },
} as ReviewMap;

/* ---- 1. unchanged: the review and the retrace come back ---- */
{
  const s = store();
  writeStoredReview(s, reviewKey, { reviews: review, patientKey, dataOrigin: "photo", sig: sig1 });
  s.setItem(contourKey(sig1), JSON.stringify({ v: 1, log: [{ t: "move", i: 0 }], edited: [{ i: 0, poly: judged(d1)[0].outline.map((p) => ({ x: p.x, y: p.y - 2 })), cps: [] }] }));
  const back = readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig1);
  check("the same proposal restores its verdicts", back.reviews[11]?.verdict === "minor_touchup" && !back.proposalChanged);
  check("and its retrace is still under its own key", s.getItem(contourKey(sig1)) !== null);
}

/* ---- 2. changed: nothing is applied, nothing is destroyed ---- */
{
  const s = store();
  writeStoredReview(s, reviewKey, { reviews: review, patientKey, dataOrigin: "photo", sig: sig1 });
  const retrace = JSON.stringify({ v: 1, log: [], edited: [{ i: 0, poly: judged(d1)[0].outline, cps: [] }] });
  s.setItem(contourKey(sig1), retrace);

  const changed = readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig2);
  check("a changed proposal applies no verdicts", Object.keys(changed.reviews).length === 0);
  check("and says so, with the count of what is kept", changed.proposalChanged === true && changed.keptElsewhere === 2);
  check("the earlier verdicts are still stored", readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig1).reviews[11]?.verdict === "minor_touchup");
  check("the earlier retrace is still stored", s.getItem(contourKey(sig1)) === retrace);
  check("the new proposal has no retrace of its own", s.getItem(contourKey(sig2)) === null);

  // the panel saving against the new design must not overwrite the old one
  writeStoredReview(s, reviewKey, { reviews: { 12: { verdict: "redraw", target: "rules", regions: [], effort: { edit_actions: 0 }, at } } as ReviewMap, patientKey, dataOrigin: "photo", sig: sig2 });
  check("saving against the new design leaves the old design's verdicts intact",
    readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig1).reviews[11]?.verdict === "minor_touchup");
  check("and the new design's own verdict is the one that comes back",
    readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig2).reviews[12]?.verdict === "redraw");

  // the current design has its own review, and the other design's is still reported as held back, not hidden
  {
    const withBoth = readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig1);
    check("the design on screen shows its own verdicts and reports the other design's as kept", withBoth.reviews[11]?.verdict === "minor_touchup" && withBoth.keptElsewhere === 1 && !withBoth.proposalChanged);
  }
  // reopening the original design restores its own work, not the other design's
  const reopened = readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig1);
  check("reopening the original design restores its verdicts", reopened.reviews[11]?.verdict === "minor_touchup" && !reopened.reviews[12]);
  check("and its retrace", s.getItem(contourKey(sig1)) !== null && s.getItem(contourKey(sig2)) === null);
}

/* ---- 3. what the export carries, per proposal ---- */
const sidecarFor = (d: NonNullable<ReturnType<typeof design>>, reviews: ReviewMap, retrace: boolean) => {
  const polys = judged(d1).map((t) => t.outline);
  const centroid = (o: { x: number; y: number }[]) => o.reduce((a, p) => ({ x: a.x + p.x / o.length, y: a.y + p.y / o.length }), { x: 0, y: 0 });
  const nearest = (c: { x: number; y: number }) => {
    let best = polys[0], bestD = Infinity;
    for (const o of polys) { const d0 = Math.hypot(centroid(o).x - c.x, centroid(o).y - c.y); if (d0 < bestD) { best = o; bestD = d0; } }
    return best.map((p) => ({ x: p.x, y: p.y - 2 }));
  };
  const teeth = teethFromDesign(d, retrace ? nearest : () => null).map((t) => ({ ...t, review: reviews[t.fdi] ?? null }));
  return buildCaseSidecar({
    id: "case-20261215-120000-aaaa", at: new Date("2026-12-15T10:00:00.000Z"), appVersion: "fixture",
    frame: { w: 380, h: 220 }, photoName: "p.jpg", designName: "d.jpg",
    view: { value: "retracted", basis: "fixture" }, calibration: null, grade: "B", patientKey, teeth,
    proposalSource: { kind: "rules", id: "fixture" }, dataOrigin: "photo", patientRecordSelected: true,
    localId: patientKey, saveSeq: 1,
  } as never);
};
const before = sidecarFor(d1, review, true);
const beforeTeeth = (before.teeth as { review: unknown; edited?: unknown }[]) || [];
check("on its own design the export carries the verdict", beforeTeeth.some((t) => !!t.review));
check("and the retrace", beforeTeeth.some((t) => !!t.edited));
// the changed design's export is built from what the panel shows there: no verdicts, and no retrace under its key
const changedState = readStoredReview(JSON.parse(JSON.stringify({ patientKey, dataOrigin: "photo", activeSig: sig2, proposals: { [sig1]: { reviews: review } } })), sig2);
const after = sidecarFor(d2, changedState.reviews, false);
const afterTeeth = (after.teeth as { review: unknown; edited?: unknown }[]) || [];
check("on the changed design no tooth carries the earlier design's verdict", afterTeeth.every((t: any) => t.review && t.review.verdict === "not_reviewed" && t.review.target === null), `${afterTeeth.length} teeth`);
check("and no retrace", afterTeeth.every((t) => !t.edited));

/* ---- 4. a review saved before fingerprints existed: kept, never attached, never destroyed ---- */
{
  const s = store();
  const legacy = JSON.stringify({ reviews: review, patientKey, dataOrigin: "photo" });
  s.setItem(reviewKey, legacy);
  const back = readStoredReview(JSON.parse(s.getItem(reviewKey)!), sig2);
  check("an unfingerprinted review is not applied to a design", Object.keys(back.reviews).length === 0 && back.unattached === 2);
  writeStoredReview(s, reviewKey, { reviews: {}, patientKey, dataOrigin: "photo", sig: sig2 });
  const kept = JSON.parse(s.getItem(reviewKey)!) as { unattached?: unknown };
  check("and a save does not destroy it", !!kept.unattached && Object.keys(kept.unattached as object).length === 2);
}

console.log(failed ? `\n${failed} FAILED` : "\nall checks passed");
process.exit(failed ? 1 : 0);
