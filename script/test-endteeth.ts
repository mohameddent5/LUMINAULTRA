import { findEndCandidates, columnLuma, endCandidatesText, END_MIN_LUMA_SHARE, END_MAX_PER_SIDE } from "../client/src/lib/endTeeth";

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, e = "") => { if (c) { pass++; console.log("  ok   " + n); } else { fail++; console.log("  FAIL " + n + (e ? " :: " + e : "")); } };

function strip(vals: number[], h = 10): { gray: Uint8Array; w: number; h: number } {
  const w = vals.length;
  const gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gray[y * w + x] = vals[x];
  return { gray, w, h };
}

const base = { top: 0, bottom: 10, medWidth: 30, medLuma: 120, reach: 90 };

const vals = [
  ...Array(10).fill(60),
  ...Array(30).fill(130),
  ...Array(6).fill(70),
  ...Array(30).fill(125),
  ...Array(10).fill(55),
];
const s1 = strip(vals);
const right = findEndCandidates(s1.gray, s1.w, s1.h, { ...base, rowEnd: 0, side: 1 as const });
ok("two bumps beyond the row end are both found", right.length === 2, JSON.stringify(right));
ok("the nearest bump comes first", right.length === 2 && right[0].x0 < right[1].x0);
ok("a full-width bump is about one tooth wide", right.length > 0 && Math.abs(right[0].widthShare - 1) < 0.15);
ok("a bump at the row's brightness is reported as such", right.length > 0 && right[0].lumaShare > 0.9);

const dark = strip(Array(90).fill(50));
ok("a flat dark strip yields nothing", findEndCandidates(dark.gray, dark.w, dark.h, { ...base, rowEnd: 0, side: 1 as const }).length === 0);

const flat = strip(Array(90).fill(200));
ok("a flat bright strip yields nothing", findEndCandidates(flat.gray, flat.w, flat.h, { ...base, rowEnd: 0, side: 1 as const }).length === 0);

const dim = strip([...Array(10).fill(40), ...Array(30).fill(62), ...Array(20).fill(35)]);
ok("a dim bump below the luma floor is rejected", findEndCandidates(dim.gray, dim.w, dim.h, { ...base, rowEnd: 0, side: 1 as const }).length === 0);

const wide = strip([...Array(5).fill(60), ...Array(80).fill(130), ...Array(5).fill(60)]);
ok("an over-wide bump is rejected", findEndCandidates(wide.gray, wide.w, wide.h, { ...base, rowEnd: 0, side: 1 as const }).length === 0);

const leftVals = [...Array(10).fill(60), ...Array(28).fill(126), ...Array(8).fill(70), ...Array(28).fill(128), ...Array(10).fill(60)];
const sl = strip(leftVals);
const left = findEndCandidates(sl.gray, sl.w, sl.h, { ...base, rowEnd: sl.w - 1, side: -1 as const });
ok("the left end is searched too", left.length === 2, JSON.stringify(left));
ok("nearest first on the left as well", left.length === 2 && left[0].x1 > left[1].x1);

const many = strip([...Array(6).fill(60), ...Array(30).fill(130), ...Array(5).fill(65), ...Array(30).fill(130), ...Array(5).fill(65), ...Array(30).fill(130), ...Array(6).fill(60)]);
ok("no more than the per-side cap", findEndCandidates(many.gray, many.w, many.h, { ...base, rowEnd: 0, side: 1 as const }).length === END_MAX_PER_SIDE);

const band = new Uint8Array(10 * 10);
for (let x = 0; x < 10; x++) band[0 * 10 + x] = 255;
ok("columnLuma reads only the band", columnLuma(band, 10, 1, 10, 3) === 0 && columnLuma(band, 10, 0, 1, 3) === 255);

ok("the text says nothing was found when nothing was", /No tooth-like/.test(endCandidatesText(1, [])));
ok("the text reports the numbers it found", /of a tooth/.test(endCandidatesText(1, right)));
ok("the luma floor is the documented share", END_MIN_LUMA_SHARE === 0.55);

console.log(`endteeth: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
