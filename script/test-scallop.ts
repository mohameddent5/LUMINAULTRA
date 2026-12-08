// Fixtures for the gum-line construction. NO SURFACE CALLS IT TODAY (see gumScallop.ts), so this runs on synthetic crowns.
// It encodes two real bugs and proves the extent check bites. It does not prove the arc case on a real frame.
import { scallopForDrawn, scallopThrough, scallopInsideDrawn } from "../client/src/lib/gumScallop";

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (extra ? " :: " + extra : "")); } };
const crown = (cx: number, gum: boolean) => ({ poly: [{ x: cx - 40, y: 100 }, { x: cx + 40, y: 100 }, { x: cx + 40, y: 300 }, { x: cx - 40, y: 300 }], zenith: { x: cx, y: 110 }, gumReal: gum ? { x: cx, y: 105 } : undefined });
const g = globalThis as { __scallopInject?: number };

g.__scallopInject = 0;
// four drawn crowns, all with a real gum margin: three spans, ten points each, plus the last zenith
let r = scallopForDrawn([crown(100, true), crown(200, true), crown(300, true), crown(400, true)], 40);
ok("four real margins: 31 points, three arcs", r.curve.length === 31 && r.check.ok, JSON.stringify(r.check));
// bug 2: a crown with no real margin contributes no zenith (its top is the visible tooth under the lip)
r = scallopForDrawn([crown(100, true), crown(200, false), crown(300, true)], 40);
ok("a crown without a real margin gives no zenith", r.zeniths.length === 2 && r.curve.length === 11, `zeniths ${r.zeniths.length}`);
// bug 1: only drawn crowns are passed in, so a refused crown cannot widen the line
const withheld = [crown(100, true), crown(200, true)];
r = scallopForDrawn(withheld, 40);
ok("line stops at the outer drawn zeniths", Math.min(...r.curve.map((p) => p.x)) === 100 && Math.max(...r.curve.map((p) => p.x)) === 200);
ok("fewer than two real margins: no line", scallopForDrawn([crown(100, true), crown(200, false)], 40).curve.length === 0);
// the check bites: a point pushed 40 px outside the drawn extent fails and the curve is dropped
g.__scallopInject = 40;
r = scallopForDrawn([crown(100, true), crown(200, true), crown(300, true)], 40);
ok("injected point 40 px outside fails the check", !r.check.ok && r.check.outsidePx === 40 && r.curve.length === 0, JSON.stringify(r.check));
g.__scallopInject = 0;
const bad = scallopInsideDrawn(scallopThrough([{ x: 100, y: 110 }, { x: 500, y: 110 }], 40), [crown(100, true).poly, crown(200, true).poly]);
ok("a curve wider than the drawn crowns fails", !bad.ok && bad.outsidePx > 0);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
