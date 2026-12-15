/**
 * The case pair sidecar: every case he designs becomes a training pair, so the sidecar has to be readable years later without the
 * app. schema_version is written from the first version so a later change cannot orphan the cases he already saved.
 *
 * Run with `npm run test:case-pair`.
 */
import { buildCaseSidecar, caseId, CASE_PAIR_SCHEMA } from "../client/src/lib/casePair";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };

const at = new Date("2026-12-15T02:30:00.000Z");
const id = caseId(at, "ab12");
check("the id is filename-safe and stamped", /^case-\d{8}-\d{6}-ab12$/.test(id), id);

// a design with one traced tooth, one from proportions, one measured margin and one not measurable
const design = {
  teeth: [
    { fdi: 11, name: "Central", side: "R", draw: [{ x: 0, y: 0 }], marginFrom: "measured", marginShiftPx: 12.4, wMm: 100, hMm: 120 },
    { fdi: 21, name: "Central", side: "L", marginFrom: "unmeasured", marginShiftPx: 0, wMm: 99, hMm: 118 },
    { fdi: 13, name: "Canine", side: "R", extra: true, wMm: 60, hMm: 90 },
  ],
} as unknown as Parameters<typeof buildCaseSidecar>[4];

const s = buildCaseSidecar(id, at, { w: 1280, h: 960 }, "B", design);
check("schema version is written from the first version", s.schema_version === CASE_PAIR_SCHEMA && s.schema_version === 1);
check("the case id and time are in the file", s.case_id === id && s.at === at.toISOString());
check("the frame is the photo's own pixel size", s.frame.w === 1280 && s.frame.h === 960);
check("the two files are named after the case", s.files.photo === `${id}-photo.jpg` && s.files.design === `${id}-design.jpg`);
check("the grade is recorded", s.grade === "B");
check("extra teeth outside the front six are not in the pair", s.teeth.length === 2);
check("each tooth says traced or proportions", s.teeth[0].outline === "traced" && s.teeth[1].outline === "proportions");
check("each tooth says where its margin came from", s.teeth[0].margin === "measured" && s.teeth[1].margin === "unmeasured");
check("the margin shift is recorded in px", s.teeth[0].margin_shift_px === 12);
check("each tooth carries its sentence", /measured on the photo/.test(s.teeth[0].sentence) && /not measurable/.test(s.teeth[1].sentence));
check("the counts add up", s.design?.traced === 1 && s.design?.from_proportions === 1 && s.design?.margins_measured === 1 && s.design?.margins_unmeasured === 1);

// a case with no design still writes a valid sidecar rather than throwing
const empty = buildCaseSidecar(id, at, { w: 100, h: 100 }, null, null);
check("a case without a design still has a valid sidecar", empty.design === null && empty.teeth.length === 0 && empty.grade === null);

console.log(failed === 0 ? "\ncase pair: all checks passed" : `\ncase pair: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
