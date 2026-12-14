/**
 * The face gate on an imported photo. Run with `npm run test:uploadface`.
 * Behaviour pins only, and the detector is stubbed throughout: nothing here is an
 * accuracy claim about the real landmarker.
 */
import { readFileSync } from "node:fs";
import { judgeUploadedFace, checkUploadedPhoto, MIN_FACE_POINTS } from "../client/src/lib/uploadFaceGate";
import type { UploadFaceVerdict } from "../client/src/lib/uploadFaceGate";

let bad = 0;
const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log("FAIL", m); } else console.log("ok  ", m); };
const says = (v: UploadFaceVerdict, s: string) => [...v.reasons, v.retakeCue].join(" ").toLowerCase().includes(s.toLowerCase());

/* 1. a whole face passes, and a pass prints no refusal sentence */
const face = judgeUploadedFace({ facePoints: 478 });
ok(face.accepted, "a whole face is accepted");
ok(face.grade === null && face.reasons.length === 0 && face.retakeCue === "", "an accepted photo carries no refusal sentence");

/* 2. no face is refused, with a reason and a cue a dentist can act on */
const none = judgeUploadedFace({ facePoints: null });
ok(!none.accepted && none.grade === "refused", "no face is refused, not graded");
ok(says(none, "no face was found"), "the refusal says no face was found");
ok(says(none, "not read") && says(none, "no design is drawn"), "the refusal says the photo was not read");
ok(says(none, "whole face in the picture"), "the cue asks for the whole face in the frame");
ok(says(none, "close-up"), "the cue names the case it cannot read");

/* 3. a partial detection is not the same sentence as no face */
const part = judgeUploadedFace({ facePoints: MIN_FACE_POINTS - 1 });
ok(!part.accepted, "a partial face is refused");
ok(!says(part, "no face was found"), "a partial face is not reported as no face");
ok(says(part, "only part of a face"), "a partial face says only part of a face is in the photo");

/* 4. the cut is the one findSmile uses, at the exact point */
ok(judgeUploadedFace({ facePoints: MIN_FACE_POINTS }).accepted === false, `exactly ${MIN_FACE_POINTS} points is not a face`);
ok(judgeUploadedFace({ facePoints: MIN_FACE_POINTS + 1 }).accepted === true, `one point over ${MIN_FACE_POINTS} is a face`);

/* 5. a check that could not run is cannot-run, never "no face" */
const broke = judgeUploadedFace({ facePoints: null, engineError: "engine did not load" });
ok(!broke.accepted, "a detector that did not run refuses the photo");
ok(!says(broke, "no face was found"), "a check that did not run never says there is no face");
ok(says(broke, "could not run"), "a check that did not run says so");
ok(says(broke, "not read"), "and says the photo was not read");
ok(says(broke, "engine did not load"), "the sentence carries why it could not run");

/* 6. the wrapper drives the same verdicts from a detector that answers, finds nothing, or throws */
(async () => {
  const withFace = await checkUploadedPhoto(() => ({ facePoints: 478 }));
  ok(withFace.accepted, "detector answers with a face: accepted");

  const without = await checkUploadedPhoto(() => ({ facePoints: null }));
  ok(!without.accepted && says(without, "no face was found"), "detector answers with nothing: refused for no face");

  const thrown = await checkUploadedPhoto(() => { throw new Error("landmarker failed to load"); });
  ok(!thrown.accepted && says(thrown, "could not run"), "detector throws: cannot-run, not no-face");
  ok(!says(thrown, "no face was found"), "detector throws: it does not claim there is no face");
  ok(says(thrown, "landmarker failed to load"), "detector throws: the reason it could not run is kept");

  const rejected = await checkUploadedPhoto(async () => { throw new Error("the face engine did not answer within 20 s"); });
  ok(!rejected.accepted && says(rejected, "did not answer"), "a detector that rejects asynchronously is caught too");

  /* 7. every verdict carries WHICH of the four things happened, so the screen can pick its own sentence */
  ok(face.state === "face", "an accepted photo reports state face");
  ok(none.state === "none", "no detection reports state none");
  ok(part.state === "partial", "a partial detection reports state partial");
  ok(broke.state === "engine", "a check that could not run reports state engine");
  ok(new Set([face.state, none.state, part.state, broke.state]).size === 4, "the four states are distinct");

  /* 8. the screen must have a different sentence for the could-not-run case, or the gate's distinction is lost */
  const studio = readFileSync(new URL("../client/src/pages/studio.tsx", import.meta.url), "utf8");
  const sentence = (key: string) => new RegExp(`${key}: "([^"]+)"`).exec(studio)?.[1] ?? "";
  const sNone = sentence("seedPrompt"), sPart = sentence("seedPromptPartial"), sEngine = sentence("seedPromptEngine");
  ok(!!sNone && !!sPart && !!sEngine, "the screen carries a sentence for none, partial and engine");
  ok(new Set([sNone, sPart, sEngine]).size === 3, "the three sentences are different");
  ok(/could not run/i.test(sEngine) && /reload/i.test(sEngine), "the could-not-run sentence says so and says to reload");
  ok(!/no face/i.test(sEngine), "the could-not-run sentence never claims there is no face");
  ok(/only part of a face/i.test(sPart), "the partial sentence says only part of a face is in the photo");
  ok(/no face in this photo/i.test(sNone), "the no-face sentence is kept for the case where the detector ran and found none");
  ok(/face\.state === "engine"/.test(studio) && /face\.state === "partial"/.test(studio), "the screen branches on the state the gate reports");

  console.log(bad ? `${bad} failed` : "upload face gate: all checks passed");
  process.exit(bad ? 1 : 0);
})();
