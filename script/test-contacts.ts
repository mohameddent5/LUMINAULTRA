import { contactBetween, contactBetweenPolys, contactSummary, polySpans, rowContacts, rowSpans } from "../client/src/lib/contacts";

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

/* ---- outlines ---- */
const rect = (x0: number, x1: number, y0: number, y1: number) =>
  [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

const pr = polySpans(rect(0, 3, 0, 19));
ok("polySpans fills the rectangle's columns", pr.left[0] === 0 && pr.right[0] === 3 && pr.left.length === 20, JSON.stringify(pr.left.slice(0, 3)));

const pc = contactBetweenPolys(rect(0, 3, 0, 19), rect(5, 8, 0, 19))!;
ok("outlines 1 px apart report a 1 px gap", pc.gapPx === 1, JSON.stringify(pc));
ok("touching outlines report a zero gap", contactBetweenPolys(rect(0, 3, 0, 19), rect(4, 8, 0, 19))!.gapPx === 0);
ok("overlapping outlines report a negative gap", contactBetweenPolys(rect(0, 5, 0, 19), rect(4, 8, 0, 19))!.gapPx < 0);
ok("a pointed pair has a narrower band than a straight pair", (() => {
  const pointed = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 9 }, { x: 1, y: 9 }, { x: 1, y: 19 }, { x: 0, y: 19 }];
  const w = contactBetweenPolys(pointed, rect(4, 8, 0, 19))!;
  return w.bandRows < 20 && w.gapPx === 0;
})());
ok("outlines with no shared rows give no contact", contactBetweenPolys(rect(0, 3, 0, 9), rect(5, 8, 12, 19)) === null);

const rc = rowContacts([
  { fdi: 11, poly: rect(0, 9, 0, 19) },
  { fdi: 21, poly: rect(10, 19, 0, 19) },
  { fdi: 22, poly: rect(20, 29, 0, 19) },
]);
ok("rowContacts pairs each neighbour once", rc.length === 2, JSON.stringify(rc.map((r) => [r.a, r.b])));
ok("rowContacts names the pair by fdi", rc[0].a === 11 && rc[0].b === 21);
ok("rowContacts keeps a wide gap as a wide gap", rc.every((r) => r.contact.gapPx === 0));
const diastema = rowContacts([{ fdi: 11, poly: rect(0, 9, 0, 19) }, { fdi: 21, poly: rect(20, 29, 0, 19) }]);
ok("a diastema is reported apart, not as a contact", diastema[0].contact.separated && diastema[0].contact.gapPx === 10);
ok("outlines at different heights are not neighbours", rowContacts([{ fdi: 11, poly: rect(0, 9, 0, 10) }, { fdi: 21, poly: rect(10, 19, 40, 50) }]).length === 0);

console.log(`contacts: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
