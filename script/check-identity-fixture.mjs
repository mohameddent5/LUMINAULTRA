// Checks a frame's traced contours against the identity fixture: centroid x, and the IoU between each traced contour and the
// design polygon it was matched to, against the recorded values, and that the teeth the fixture calls refused are the ones
// under the IoU floor.
//
// usage: node script/check-identity-fixture.mjs --polys /downloads/out1.overlay.polys.json [--fixture script/fixtures/out1-identity.json]
//
// The polys file comes from `node script/overlay-contacts.mjs --polys ...`, which draws and exports from the same contour data.
import fs from "fs";

const argv = process.argv.slice(2);
const val = (n, d = null) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const polysPath = val("--polys");
const fixturePath = val("--fixture", "script/fixtures/out1-identity.json");
if (!polysPath || !fs.existsSync(polysPath)) {
  console.error("need --polys PATH (from overlay-contacts.mjs --polys)");
  process.exit(3);
}
const polys = JSON.parse(fs.readFileSync(polysPath, "utf8"));
const fx = JSON.parse(fs.readFileSync(fixturePath, "utf8"));

const area = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
};
const centroidX = (p) => {
  let a = 0, cx = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i], r = p[(i + 1) % p.length];
    const cr = q.x * r.y - r.x * q.y;
    a += cr;
    cx += (q.x + r.x) * cr;
  }
  a /= 2;
  return a ? cx / (6 * a) : NaN;
};
const mask = (p) => {
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys));
  const w = Math.ceil(Math.max(...xs)) - x0 + 2, h = Math.ceil(Math.max(...ys)) - y0 + 2;
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const yy = y0 + y + 0.5;
    const xsAt = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if ((a.y <= yy && b.y > yy) || (b.y <= yy && a.y > yy)) xsAt.push(a.x + ((b.x - a.x) * (yy - a.y)) / (b.y - a.y));
    }
    xsAt.sort((m1, m2) => m1 - m2);
    for (let k = 0; k + 1 < xsAt.length; k += 2) {
      const from = Math.ceil(xsAt[k] - x0 - 0.5), to = Math.floor(xsAt[k + 1] - x0 - 0.5);
      for (let x = Math.max(0, from); x <= Math.min(w - 1, to); x++) m[y * w + x] = 1;
    }
  }
  return { m, x0, y0, w, h };
};
const iou = (A, B) => {
  const a = mask(A), b = mask(B);
  const x0 = Math.min(a.x0, b.x0), y0 = Math.min(a.y0, b.y0);
  const W = Math.max(a.x0 + a.w, b.x0 + b.w) - x0, H = Math.max(a.y0 + a.h, b.y0 + b.h) - y0;
  let inter = 0, uni = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ax = x + x0 - a.x0, ay = y + y0 - a.y0;
      const bx = x + x0 - b.x0, by = y + y0 - b.y0;
      const av = ax >= 0 && ay >= 0 && ax < a.w && ay < a.h ? a.m[ay * a.w + ax] : 0;
      const bv = bx >= 0 && by >= 0 && bx < b.w && by < b.h ? b.m[by * b.w + bx] : 0;
      if (av || bv) uni++;
      if (av && bv) inter++;
    }
  }
  return uni ? inter / uni : 0;
};

let fails = 0;
const refused = [];
for (const want of fx.teeth) {
  const got = polys.find((t) => t.fdi === want.fdi);
  if (!got) {
    console.log(`FAIL fdi ${want.fdi}: not traced`);
    fails++;
    continue;
  }
  const cx = centroidX(got.real);
  const v = iou(got.real, got.poly);
  if (v < fx.iouFloor) refused.push(want.fdi);
  const cxOk = Math.abs(cx - want.centroidX) <= 2;
  const iouOk = Math.abs(v - want.iou) <= 0.05;
  console.log(`${cxOk && iouOk ? "ok  " : "FAIL"} fdi ${want.fdi}: centroid ${cx.toFixed(1)} (recorded ${want.centroidX}), IoU ${v.toFixed(2)} (recorded ${want.iou})`);
  if (!cxOk || !iouOk) fails++;
}
const wantRefused = [...fx.expectRefused].sort().join(",");
const gotRefused = [...refused].sort().join(",");
const refuseOk = wantRefused === gotRefused;
console.log(`${refuseOk ? "ok  " : "FAIL"} identity refuses [${gotRefused}], fixture expects [${wantRefused}]`);
if (!refuseOk) fails++;
console.log(fails ? `${fails} checks failed` : "all identity fixture checks passed");
process.exit(fails ? 1 : 0);
