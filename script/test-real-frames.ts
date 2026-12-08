/**
 * The passing path on real photographs, pinned.
 *
 * These are published clinical photographs, not ours, so they are not in the repo. Point LUMINA_REAL_FRAMES at a
 * directory of raw dumps and this test runs; with no directory it skips and says so. A frame is a pair:
 *   <name>.rgba   raw RGBA bytes, width * height * 4
 *   <name>.json   {"w": width, "h": height}
 * which is what this dumps from a PNG or JPEG:
 *
 *   python3 -c "from PIL import Image; import json,sys; im=Image.open(sys.argv[1]).convert('RGBA'); \
 *     open(sys.argv[2]+'.rgba','wb').write(im.tobytes()); \
 *     json.dump({'w':im.size[0],'h':im.size[1]},open(sys.argv[2]+'.json','w'))" in.jpg out/name
 *
 * Sources and licences of the frames these expectations were written on:
 *   Jg004_full  J Clin Med (MDPI) PMC6518017 figure g004, CC BY. Retracted intraoral frontal, 721x490.
 *   Jg005_full  J Clin Med (MDPI) PMC6518017 figure g005, CC BY. Intraoral close-up of the upper anteriors, 721x492.
 *
 * The expectation is a snapshot of what the page prints, so a change in the detector that moves a boundary shows up
 * here as a number that moved, which is the point. A frame that stops producing a full six-tooth answer fails.
 *
 * Two kinds of pin, and the difference is deliberate. Jg004 is pinned to the hundredth of a millimetre: its reading has
 * not moved under anything tried so far. Jg005 is pinned loosely, and not to make a change pass: the page itself tells
 * the reader that a width on this frame carries +/- 2 grid steps at the frame's own scale (+/- 0.56 mm here), so
 * pinning 8.72 mm exactly would pin a coincidence finer than the product's own claim, and would forbid any change to
 * the colour gate for reasons that are not clinical. The loose pin still fails on either of the two things the product
 * actually promises: the frame has to answer six teeth, and every width has to stay inside the uncertainty the page
 * prints for it. A reading that refuses, or that moves a width further than the frame can resolve, fails.
 */
import { readFileSync, existsSync } from "node:fs";
import { detectBoundaries, DETECT_STEP_PX } from "../client/src/lib/detectEdges";
import { enumerateSubsets, bestSubset, RANGES } from "../client/src/lib/shapeSelect";

const SIX = ["canine", "lateral", "central", "central", "lateral", "canine"] as const;
const LABEL = ["canine L", "lateral L", "central L", "central R", "lateral R", "canine R"];

type Expect = { contacts: number; arrangements: number; rms: number; mm: number[]; loose?: boolean };

// what the page prints on each frame, to the hundredth of a millimetre
const KNOWN: Record<string, Expect> = {
  Jg004_full: { contacts: 7, arrangements: 1, rms: 0.55, mm: [8.44, 7.54, 7.9, 9.34, 6.83, 8.08] },
  Jg005_full: { contacts: 7, arrangements: 1, rms: 1.62, mm: [7.74, 6.75, 8.72, 7.03, 10.41, 8.02], loose: true },
};

const dir = process.env.LUMINA_REAL_FRAMES ?? "/tmp/frames2";
const fail: string[] = [];
let ran = 0;
let skipped = 0;
for (const [name, want] of Object.entries(KNOWN)) {
  const j = `${dir}/${name}.json`;
  const r = `${dir}/${name}.rgba`;
  if (!existsSync(j) || !existsSync(r)) {
    skipped++;
    continue;
  }
  ran++;
  const meta = JSON.parse(readFileSync(j, "utf8")) as { w: number; h: number };
  const data = new Uint8ClampedArray(readFileSync(r));
  const det = detectBoundaries(data, meta.w, meta.h);
  if (want.loose) {
    // six teeth need seven boundaries; anything less is a refusal and it fails here
    if (det.boundaries.length < 7) {
      fail.push(`${name}: ${det.boundaries.length} candidate contacts, a six-tooth answer needs at least 7`);
      continue;
    }
  } else if (det.boundaries.length !== want.contacts) {
    fail.push(`${name}: ${det.boundaries.length} candidate contacts, expected ${want.contacts}`);
    continue;
  }
  const subs = enumerateSubsets(det.boundaries, meta.w);
  if (want.loose ? subs.length < 1 : subs.length !== want.arrangements) {
    fail.push(`${name}: ${subs.length} arrangement(s), expected ${want.loose ? "at least 1" : want.arrangements}`);
    continue;
  }
  const best = bestSubset(subs, "plain");
  if (!best) {
    fail.push(`${name}: no arrangement to read`);
    continue;
  }
  if (want.loose) {
    // the tolerance is the number the page prints beside the widths on this frame: 2 grid steps at the frame's own k
    const tol = (2 * DETECT_STEP_PX) / best.k;
    for (let i = 0; i < 6; i++) {
      const moved = Math.abs(best.mm[i] - want.mm[i]);
      if (moved > tol) {
        fail.push(
          `${name}: ${LABEL[i]} came out ${best.mm[i].toFixed(2)} mm, ${moved.toFixed(2)} mm from the pinned ` +
            `${want.mm[i]}, which is further than this frame resolves (+/- ${tol.toFixed(2)} mm)`,
        );
      }
    }
  } else {
    if (Math.abs(best.rms - want.rms) > 0.02) fail.push(`${name}: residual ${best.rms.toFixed(2)} mm, expected ${want.rms}`);
    for (let i = 0; i < 6; i++) {
      if (Math.abs(best.mm[i] - want.mm[i]) > 0.02) {
        fail.push(`${name}: ${LABEL[i]} came out ${best.mm[i].toFixed(2)} mm, expected ${want.mm[i]}`);
      }
    }
  }
  // a full answer means every width is inside its own published band, or it is named here
  const out = best.mm
    .map((mm, i) => (mm >= RANGES[SIX[i]][0] && mm <= RANGES[SIX[i]][1] ? null : `${LABEL[i]} ${mm.toFixed(2)}`))
    .filter(Boolean);
  const pin = want.loose ? `, loose pin within +/- ${((2 * DETECT_STEP_PX) / best.k).toFixed(2)} mm` : "";
  console.log(
    `real frames: ${name} ok - ${det.boundaries.length} contacts, ${subs.length} arrangement, residual ${best.rms.toFixed(2)} mm${pin}, ` +
      `${6 - out.length} of 6 inside the published bands${out.length ? ` (outside: ${out.join(", ")})` : ""}`,
  );
}
if (fail.length) {
  console.error("test-real-frames: FAIL");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
if (!ran) {
  console.log(`test-real-frames: 0 assertions - SKIPPED, no real frames in ${dir} (set LUMINA_REAL_FRAMES to a directory of dumps)`);
  // A skip is not a pass. With no frames this suite asserts nothing, so it must not look green to a chain: it says
  // "0 assertions" and exits non-zero. It is left out of the gate list until a frame directory exists, and the reason
  // is written in docs/gates.md rather than left to whoever reads the exit code.
  process.exit(1);
} else {
  console.log(`test-real-frames: ${ran} real frame(s) checked, ${skipped} not present`);
}
