import { chooseCalibration, calibrationNote, ASSUMED_CENTRAL_MM } from "../client/src/lib/calibrationLadder";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

// 1. a ruler wins over everything else
const ruler = chooseCalibration({ rulerMmPerPx: 0.05, rulerNote: "10 mm block", suppliedToothWidthMm: 8.6, suppliedToothWidthPx: 172, centralWidthPx: 170 });
ok("a ruler in the frame is used first", ruler?.kind === "ruler", String(ruler?.kind));
ok("the ruler scale is carried through", ruler?.mmPerPx === 0.05);
ok("the ruler is not an assumption", ruler?.assumed === false);
ok("the ruler note reaches the label", /10 mm block/.test(ruler?.label ?? ""), ruler?.label);

// 2. one measured tooth beats the assumption
const tooth = chooseCalibration({ suppliedToothWidthMm: 8.6, suppliedToothWidthPx: 172, suppliedToothLabel: "11", centralWidthPx: 170 });
ok("a supplied tooth width is used when there is no ruler", tooth?.kind === "measured-tooth", String(tooth?.kind));
ok("the scale is the supplied width over its pixels", Math.abs((tooth?.mmPerPx ?? 0) - 8.6 / 172) < 1e-12, String(tooth?.mmPerPx));
ok("the measured tooth is not an assumption", tooth?.assumed === false);
ok("the label names the tooth and its width", /11 at 8.6 mm/.test(tooth?.label ?? ""), tooth?.label);

// 3. the assumption is the fallback and it says so
const assumed = chooseCalibration({ centralWidthPx: 170 });
ok("the assumed central width is the last resort", assumed?.kind === "assumed-central", String(assumed?.kind));
ok("the assumed scale is 8.5 mm over the central", Math.abs((assumed?.mmPerPx ?? 0) - ASSUMED_CENTRAL_MM / 170) < 1e-12);
ok("the assumption is flagged as an assumption", assumed?.assumed === true);
ok("the label says it is not measured", /not measured/.test(assumed?.label ?? ""), assumed?.label);
ok("the label repeats the commercial tools' own advice", /calibrate to a measured tooth/.test(assumed?.label ?? ""));
ok("the assumption is the least trusted source", (assumed?.confidence ?? 1) < (tooth?.confidence ?? 0) && (tooth?.confidence ?? 1) < (ruler?.confidence ?? 0));

// 4. nothing to anchor to
ok("no anchor means no scale", chooseCalibration({}) === null);
ok("a zero central width is not an anchor", chooseCalibration({ centralWidthPx: 0 }) === null);
ok("a supplied width without pixels is not an anchor", chooseCalibration({ suppliedToothWidthMm: 8.6, centralWidthPx: null }) === null);

// 5. the panel note
const note = calibrationNote(assumed);
ok("the note carries the source", /8.5 mm/.test(note), note);
ok("the note says the widths are estimates and the heights are not", /Widths inherit that assumption/.test(note) && /Heights are measured/.test(note), note);
const rulerNote = calibrationNote(ruler);
ok("a measured source is not called an estimate", !/estimate/.test(rulerNote), rulerNote);
ok("no scale is stated plainly", /withheld/.test(calibrationNote(null)));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
