import { gumLineCheck, GUM_RESID_MAX_SHARE, GUM_MIN_TEETH } from "../client/src/lib/gumLine";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };

// a clean, level gum line
const level = [0, 1, 2, 3, 4, 5].map((i) => ({ cx: i * 100, yTop: 200 + i * 0, bh: 90 }));
const a = gumLineCheck(level)!;
ok("level row is ok", a.ok && a.maxResidPx === 0);
ok("level row reports every tooth", a.n === 6);

// a row that follows a sloped line is still one line
const sloped = [0, 1, 2, 3, 4, 5].map((i) => ({ cx: i * 100, yTop: 200 + i * 8, bh: 90 }));
ok("a sloped but straight gum line is ok", gumLineCheck(sloped)!.ok);

// one tooth whose top is far off the line
const broken = [0, 1, 2, 3, 4, 5].map((i) => ({ cx: i * 100, yTop: i === 3 ? 260 : 200, bh: 90 }));
const c = gumLineCheck(broken)!;
ok("one tooth far off the line is not ok", !c.ok, JSON.stringify(c));
ok("the deviation is reported in px", c.maxResidPx > 30);
ok("the label says crown height is not reliable", !c.ok && /not reliable/.test(c.label));

// small teeth: the same absolute deviation is a larger share of the crown
const smallTeeth = [0, 1, 2, 3].map((i) => ({ cx: i * 30, yTop: i === 2 ? 240 : 200, bh: 30 }));
const d = gumLineCheck(smallTeeth)!;
ok("the share grows on small teeth", d.residShare > GUM_RESID_MAX_SHARE && !d.ok);

// too few teeth to judge
ok("fewer than the minimum returns null", gumLineCheck(level.slice(0, GUM_MIN_TEETH - 1)) === null);

// the threshold is a working one, and it is the one the report quotes
ok("threshold is the documented share", GUM_RESID_MAX_SHARE === 0.35);

console.log(`gumline: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
