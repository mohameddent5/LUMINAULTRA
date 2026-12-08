/** Scratch: print every boundary's evidence for one frame, to see why a gate fires. */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { contourFrame } from "./contour";
import { loadFrame } from "./frames";
import { BOUNDARY_NAMES } from "./types";

const here = dirname(fileURLToPath(import.meta.url));
const id = process.argv[2] ?? "01_base";
const dir = join(here, "frames");
const frame = loadFrame(dir, id, "fixture");
const { row, claims } = contourFrame(frame);
console.log(`frame ${id} rowAngle ${row.thetaDeg.toFixed(2)}`);
for (const c of claims) {
  console.log(`\nFDI ${c.fdi}  box ${JSON.stringify(frame.teeth.find((t) => t.fdi === c.fdi)!.box)}  status ${c.status}`);
  for (const n of BOUNDARY_NAMES) {
    const b = c.boundaries[n];
    console.log(
      `  ${n.padEnd(9)} ${b.status.padEnd(10)} support ${(b.support * 100).toFixed(0).padStart(3)}%  contrast ${b.contrast.toFixed(3)}  residual ${b.residualPx === null ? "-" : b.residualPx.toFixed(2)}  ${b.cause ?? ""}`,
    );
  }
  if (c.polygon) {
    const xs = c.polygon.map((q) => q.x);
    const ys = c.polygon.map((q) => q.y);
    const t = frame.teeth.find((q) => q.fdi === c.fdi)!;
    console.log(
      `  polygon bbox x ${Math.min(...xs).toFixed(1)}..${Math.max(...xs).toFixed(1)} (box ${t.box.x.toFixed(0)}..${(t.box.x + t.box.w).toFixed(0)})  y ${Math.min(...ys).toFixed(1)}..${Math.max(...ys).toFixed(1)} (box ${t.box.y.toFixed(0)}..${(t.box.y + t.box.h).toFixed(0)})`,
    );
  }
  if (process.argv.includes("--dump") && c.polygon) {
    const poly = c.polygon;
    const n = poly.length;
    const sg = (p1: { x: number; y: number }, q1: { x: number; y: number }, r1: { x: number; y: number }): number =>
      (q1.x - p1.x) * (r1.y - p1.y) - (q1.y - p1.y) * (r1.x - p1.x);
    let found = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const a = poly[i], b = poly[(i + 1) % n], cq = poly[j], d = poly[(j + 1) % n];
        const d1 = sg(a, b, cq), d2 = sg(a, b, d), d3 = sg(cq, d, a), d4 = sg(cq, d, b);
        if (d1 * d2 < 0 && d3 * d4 < 0) {
          found++;
          console.log(`  CROSS ${i} ${j} a=${a.x.toFixed(2)},${a.y.toFixed(2)} b=${b.x.toFixed(2)},${b.y.toFixed(2)} c=${cq.x.toFixed(2)},${cq.y.toFixed(2)} d=${d.x.toFixed(2)},${d.y.toFixed(2)}`);
        }
      }
    }
    console.log(`  crossings ${found} of n=${n}`);
  }
  if (c.corners) {
    const f = (q: { u: number; v: number }): string => `(${q.u.toFixed(1)},${q.v.toFixed(1)})`;
    console.log(`  corners tl ${f(c.corners.tl)} tr ${f(c.corners.tr)} bl ${f(c.corners.bl)} br ${f(c.corners.br)}`);
  }
  for (const g of c.gates) if (!g.pass) console.log(`  GATE FAIL ${g.name}: ${g.detail}`);
}
