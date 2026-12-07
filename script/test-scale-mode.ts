/**
 * Tests for what the page may print about scale.
 *
 * What this proves: with no caliper there is no millimetre anywhere in the outcome; with a caliper the millimetres come
 * from that measurement and nothing else; and a frame whose laterals disagree beyond the pose limit, or whose weakest
 * crown is under the ordering floor, is refused with a reason.
 * What it does not prove: that the pose limit is calibrated. It is not - it is a floor for "clearly turned" with the
 * papers' anatomical bound quoted beside it, and it must be reported as provisional wherever it fires.
 */
import { scaleOutcome, POSE_LATERAL_LIMIT } from "../client/src/lib/scaleMode";

let failures = 0;
const check = (name: string, cond: boolean, detail = ""): void => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
};

// The phone frame's six crown widths as the segmentation model measured them.
const NEW1 = [179, 240, 298, 306, 204, 159];
// A frame whose two sides agree, for the branch that has to print something.
const EVEN = [179, 240, 298, 298, 240, 179];

// The phone frame is refused: each lateral against its own central is 0.81 against 0.67, 21 per cent apart.
const phone = scaleOutcome({ widthsPx: NEW1 });
const phoneSpread = Math.abs(NEW1[1] / NEW1[2] - NEW1[4] / NEW1[3]) / Math.min(NEW1[1] / NEW1[2], NEW1[4] / NEW1[3]);
check(
  `the phone frame is refused: its laterals are ${(phoneSpread * 100).toFixed(0)} per cent apart against their centrals`,
  phone.mode === "refused",
  phone.mode,
);
check(
  "the refusal names the ratio form and the two ratios",
  phone.mode === "refused" && /against their own centrals/.test(phone.reason),
  phone.mode === "refused" ? phone.reason : "",
);
check("the pose limit is documented as provisional", /provisional/.test(phone.mode === "refused" ? phone.reason : ""));

const noCal = scaleOutcome({ widthsPx: EVEN });
check("no caliper gives proportions", noCal.mode === "proportions", noCal.mode);
check("no caliper prints no millimetres at all", noCal.mode === "proportions" && !("mm" in noCal));
check(
  "the proportions note has no millimetre in it",
  noCal.mode === "proportions" && !/\bmm\b|millimetre/i.test(noCal.note),
  noCal.mode === "proportions" ? noCal.note : "",
);
if (noCal.mode === "proportions") {
  const lc = EVEN[2];
  check("left side is against the left central", Math.abs(noCal.perSide.left[0] - EVEN[0] / lc) < 1e-9);
  check("right side is against the right central", Math.abs(noCal.perSide.right[2] - EVEN[5] / EVEN[3]) < 1e-9);
  const asym = Math.abs(EVEN[1] - EVEN[4]) / Math.max(EVEN[1], EVEN[4]);
  check("lateral asymmetry is reported", Math.abs(noCal.lateralAsymmetry - asym) < 1e-9, String(noCal.lateralAsymmetry));
  const spread = Math.abs(EVEN[1] / EVEN[2] - EVEN[4] / EVEN[3]) / Math.min(EVEN[1] / EVEN[2], EVEN[4] / EVEN[3]);
  check("the ratio-form spread is reported too", Math.abs(noCal.lateralRatioSpread - spread) < 1e-9, String(noCal.lateralRatioSpread));
  check("a symmetric frame passes both readings", asym < POSE_LATERAL_LIMIT && spread < POSE_LATERAL_LIMIT);
}

const cal = scaleOutcome({ widthsPx: EVEN, caliperMm: 8.5, caliperIndex: 2 });
check("a caliper gives millimetres", cal.mode === "caliper", cal.mode);
if (cal.mode === "caliper") {
  check("k comes from the caliper alone", Math.abs(cal.k - EVEN[2] / 8.5) < 1e-9, String(cal.k));
  check("the calipered tooth reads its caliper value", Math.abs(cal.mm[2] - 8.5) < 1e-9, String(cal.mm[2]));
}

const turned = scaleOutcome({ widthsPx: NEW1, pose: { leftLateralPx: 240, rightLateralPx: 150 } });
check("a turned frame is refused", turned.mode === "refused", turned.mode);
check(
  "the refusal says why",
  turned.mode === "refused" && /laterals differ/i.test(turned.reason),
  turned.mode === "refused" ? turned.reason : "",
);

const weak = scaleOutcome({ widthsPx: NEW1, pose: { leftLateralPx: 240, rightLateralPx: 230, weakestConfidence: 0.16 } });
check("a weakly ordered frame is refused", weak.mode === "refused", weak.mode);

const short = scaleOutcome({ widthsPx: [179, 240, 298] });
check("three widths are refused", short.mode === "refused", short.mode);

console.log(failures ? `\n${failures} failure(s)` : "\nall scale-mode tests pass");
process.exit(failures ? 1 : 0);
