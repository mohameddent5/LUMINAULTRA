import { contactBetween, contactSummary, rowSpans } from "../client/src/lib/contacts";

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, e = "") => { if (c) { pass++; console.log("  ok   " + n); } else { fail++; console.log("  FAIL " + n + (e ? " :: " + e : "")); } };

const mk = (w: number, h: number, x0: number, x1: number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = x0; x <= x1; x++) data[(y * w + x) * 4 + 3] = 255;
  return { data, width: w, height: h };
};
const a = { ...mk(5, 20, 0, 3), bx: 0, by: 0 };
const b = { ...mk(5, 20, 1, 4), bx: 5, by: 0 };

const sp = rowSpans(a);
ok("rowSpans finds the left and right edges", sp.left[0] === 0 && sp.right[0] === 3);

const c = contactBetween(a, b)!;
ok("a uniform 2 px gap is found on every row", c.gapPx === 2 && c.bandRows === 20, JSON.stringify(c));
ok("the contact x sits on the left tooth's right edge", c.x === 3);
ok("the contact is not reported as meeting", c.separated);

const t = contactBetween(a, { ...mk(5, 20, 0, 4), bx: 4, by: 0 })!;
ok("touching masks give a zero gap", t.gapPx === 0);

const wedge = (() => {
  const w = 8, h = 20, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) { const x0 = Math.abs(y - 10) < 2 ? 0 : 2; for (let x = x0; x < w; x++) data[(y * w + x) * 4 + 3] = 255; }
  return { data, width: w, height: h, bx: 6, by: 0 };
})();
const n = contactBetween(a, wedge)!;
ok("a narrow contact band is narrower than the whole mask", n.bandRows < 20, JSON.stringify(n));

const s = contactSummary([c, t, null])!;
ok("the summary counts only pairs it could read", s.pairs === 2);
ok("the summary counts the meeting pairs (a 2 px gap counts as meeting)", s.meeting === 2, JSON.stringify(s));
ok("too few pairs returns null", contactSummary([c]) === null);
ok("heightShare is a share of the crown", c.heightShare >= 0 && c.heightShare <= 1);

console.log(`contacts: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
