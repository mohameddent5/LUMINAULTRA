import { measuredCrownHeight, measuredRow, paperBandFor, flagWindow } from "../client/src/lib/crownHeight";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

// a central measured at 8.5 mm wide and 9.6 mm tall is 0.885 width/height, inside the natural band
const good = measuredCrownHeight({ cervicalY: 100, incisalY: 292, widthPx: 170, toothClass: "central", mmPerPx: 0.05 });
ok("height is the cervical-to-incisal distance", good.heightPx === 192, String(good.heightPx));
ok("height converts with the scale", Math.abs((good.heightMm ?? 0) - 9.6) < 1e-9, String(good.heightMm));
ok("width converts with the scale", Math.abs((good.widthMm ?? 0) - 8.5) < 1e-9, String(good.widthMm));
ok("the ratio is width over measured height", Math.abs((good.ratio ?? 0) - 170 / 192) < 1e-9, String(good.ratio));
ok("a natural central is not flagged", good.state === "ok", good.state);
ok("the millimetre values name their scale", /mm\/px/.test(good.calibrationSource ?? ""), String(good.calibrationSource));
ok("the paper band is the natural central band", good.band?.kind === "natural" && good.band?.low === 0.86, JSON.stringify(good.band));

// the ratio is scale-free: the same tooth without a scale gives the same ratio and no millimetres
const unscaled = measuredCrownHeight({ cervicalY: 100, incisalY: 292, widthPx: 170, toothClass: "central" });
ok("the ratio needs no scale", Math.abs((unscaled.ratio ?? 0) - (good.ratio ?? 0)) < 1e-9, String(unscaled.ratio));
ok("without a scale there are no millimetres", unscaled.heightMm === null && unscaled.widthMm === null);
ok("without a scale no calibration source is claimed", unscaled.calibrationSource === null, String(unscaled.calibrationSource));

// a worn tooth: short crown, wide ratio, flagged, and no ratio printed
const worn = measuredCrownHeight({ cervicalY: 100, incisalY: 275, widthPx: 170, toothClass: "central", mmPerPx: 0.05 });
ok("a crown far from the paper expectation is flagged", worn.state === "flag", worn.state);
ok("a flagged tooth still prints its measured ratio", worn.ratio !== null, String(worn.ratio));
ok("the flagged ratio is the measured one, not the paper one", Math.abs((worn.ratio as number) - 170 / 175) < 1e-9, String(worn.ratio));
ok("a flagged tooth keeps its measured height for the reader", worn.heightPx === 175);
ok("the flag explains the window it failed", /outside/.test(worn.reason ?? ""), String(worn.reason));

// a missing edge never falls back to the paper ratio
const noCervical = measuredCrownHeight({ cervicalY: null, incisalY: 292, widthPx: 170, toothClass: "central", mmPerPx: 0.05 });
ok("a missing cervical line is unavailable", noCervical.state === "unavailable" && noCervical.ratio === null);
ok("the missing edge is named", /cervical/.test(noCervical.reason ?? ""), String(noCervical.reason));
ok("an unavailable tooth still reports the band it would have used", noCervical.band != null);

const inverted = measuredCrownHeight({ cervicalY: 300, incisalY: 292, widthPx: 170, toothClass: "central" });
ok("an inverted pair is unavailable, not negative", inverted.state === "unavailable" && inverted.heightPx === null);
ok("the inverted pair is explained", /below the incisal edge/.test(inverted.reason ?? ""), String(inverted.reason));

const noWidth = measuredCrownHeight({ cervicalY: 100, incisalY: 292, widthPx: null, toothClass: "central" });
ok("a missing width is unavailable", noWidth.state === "unavailable");

// classes without a natural paper band are clamped by the possible range and say so
const lateral = paperBandFor("lateral");
ok("a lateral is clamped by the possible range", lateral.kind === "sanity", lateral.kind);
ok("the lateral basis admits there is no natural band", /no natural band/.test(lateral.basis), lateral.basis);
const canine = paperBandFor("canine");
ok("a canine is clamped by the possible range", canine.kind === "sanity");
const unknownClass = paperBandFor("unknown");
ok("an unknown class is clamped by the possible central range", unknownClass.kind === "sanity" && unknownClass.low === 0.65);

// the window is twice the deviation of the printed band
const w = flagWindow(paperBandFor("central"));
ok("the flag window is mean plus or minus two deviations", Math.abs(w[0] - 0.83) < 1e-9 && Math.abs(w[1] - 0.95) < 1e-9, w.join(","));

// a whole row keeps every tooth, including the ones it could not measure
const rowOut = measuredRow([
  { fdi: 11, cervicalY: 100, incisalY: 292, widthPx: 170, toothClass: "central", mmPerPx: 0.05 },
  { fdi: 21, cervicalY: 100, incisalY: 292, widthPx: 168, toothClass: "central", mmPerPx: 0.05 },
  { fdi: 12, cervicalY: null, incisalY: 288, widthPx: 128, toothClass: "lateral", mmPerPx: 0.05 },
]);
ok("every tooth comes back from a row", rowOut.length === 3);
ok("an unmeasurable tooth stays in the row as unavailable", rowOut[2].state === "unavailable" && rowOut[2].fdi === 12);
ok("the measurable teeth carry their ratio", rowOut[0].ratio != null && rowOut[1].ratio != null);


// a row that mixes both arches must be caught before anything is measured on it
import { archCheck, ARCH_SPLIT_SHARE } from "../client/src/lib/crownHeight";
const oneArch = archCheck([{ topY: 167, bottomY: 442 }, { topY: 85, bottomY: 488 }, { topY: 111, bottomY: 475 }, { topY: 57, bottomY: 418 }]);
ok("a curved single arch passes the arch check", oneArch.singleArch === true, JSON.stringify(oneArch));
const twoArches = archCheck([{ topY: 73, bottomY: 124 }, { topY: 180, bottomY: 235 }, { topY: 176, bottomY: 247 }, { topY: 181, bottomY: 249 }]);
ok("a row mixing both arches is rejected", twoArches.singleArch === false, JSON.stringify(twoArches));
ok("the rejection names the clusters", /more than one arch/.test(twoArches.reason ?? ""), String(twoArches.reason));
ok("the split is a share of the crown height", ARCH_SPLIT_SHARE === 0.45);
ok("one tooth cannot be checked", archCheck([{ topY: 100, bottomY: 200 }]).singleArch === false);
ok("a row with no positive height is rejected", archCheck([{ topY: 200, bottomY: 100 }, { topY: 200, bottomY: 100 }]).singleArch === false);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
