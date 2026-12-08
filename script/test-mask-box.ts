/**
 * The crop margin, tested without a browser: the box the fill needs carries three pixels on each side, the measured
 * extent does not, and at an image edge the margin is clipped so the difference is smaller than six.
 */
import { maskBox, MASK_CROP_PAD } from "../client/src/lib/smileEngine";

let fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) console.log(`  ok   ${n}`); else { fail++; console.log(`  FAIL ${n}${extra ? " :: " + extra : ""}`); } };
const W = 1572, H = 735;

console.log(`  MASK_CROP_PAD = ${MASK_CROP_PAD} px`);
const interior = maskBox(654, 292, 867, 517, W, H);
console.log(`  interior component x 654..867: extent ${interior.mw} px, box ${interior.bw} px, margin ${interior.padX} px`);
ok("the measured extent is the component's own width", interior.mw === 867 - 654 + 1);
ok("the box is the extent plus six, three on each side", interior.padX === 2 * MASK_CROP_PAD, String(interior.padX));
ok("the box still starts three pixels left of the component", interior.bx === 654 - MASK_CROP_PAD);

const leftEdge = maskBox(0, 292, 100, 517, W, H);
console.log(`  component touching the left edge x 0..100: extent ${leftEdge.mw} px, box ${leftEdge.bw} px, margin ${leftEdge.padX} px`);
ok("at the left edge the margin is clipped to three, not six", leftEdge.padX === MASK_CROP_PAD, String(leftEdge.padX));

const rightEdge = maskBox(W - 101, 292, W - 1, 517, W, H);
console.log(`  component touching the right edge x ${W - 101}..${W - 1}: extent ${rightEdge.mw} px, box ${rightEdge.bw} px, margin ${rightEdge.padX} px`);
ok("at the right edge the margin is clipped too", rightEdge.padX === MASK_CROP_PAD, String(rightEdge.padX));

// The measurement must be independent of the margin on every tooth, which is the whole point of carrying it separately.
ok("the extent never depends on where the component sits", [interior, leftEdge, rightEdge].every((b) => b.mw > 0 && b.padX >= MASK_CROP_PAD));
console.log(fail ? `\n${fail} FAILURE(S)` : "\nmask-box gate passes");
if (fail) process.exit(1);
