import test from 'node:test';
import assert from 'node:assert/strict';
import { inPolygon, type Image, type Pt } from './toothTrace';
import * as impl from './toothTrace';

const W = 320, H = 170;
const lips: Pt[] = [{ x: 5, y: 15 }, { x: 315, y: 15 }, { x: 315, y: 155 }, { x: 5, y: 155 }];
const P = (a: number[][]) => a.map(([x, y]) => ({ x, y }));
// tapered, rounded crowns; 13 and 23 have pointed cusps
const truth = [
  { fdi: 13, polygon: P([[40,48],[60,45],[68,70],[64,92],[50,108],[38,93],[34,70]]) },
  { fdi: 12, polygon: P([[76,50],[96,48],[103,70],[101,96],[94,101],[78,99],[72,90],[71,70]]) },
  { fdi: 11, polygon: P([[114,44],[142,42],[156,70],[155,106],[149,111],[113,112],[107,105],[106,70]]) },
  { fdi: 21, polygon: P([[176,42],[204,44],[212,70],[211,105],[205,112],[169,111],[163,106],[162,70]]) },
  { fdi: 22, polygon: P([[222,48],[242,50],[247,70],[246,90],[240,99],[224,101],[217,96],[215,70]]) },
  { fdi: 23, polygon: P([[258,45],[278,48],[284,70],[280,93],[268,108],[254,92],[250,70]]) },
];

function scene() {
  const im: Image = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) % 9) - 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c = [30, 12, 12];                                        // oral shadow
    if (y < 52 && y > 25 && x > 20 && x < 300) c = [175, 80, 95]; // gum
    if (y >= 116) c = [200, 110, 115];                            // lower lip: bright, strong edge
    const t = truth.find(q => inPolygon(x + 0.5, y + 0.5, q.polygon));
    if (t) {
      const xs = t.polygon.map(p => p.x), u = (x - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs));
      const k = 0.55 + 0.45 * Math.sin(Math.PI * (0.1 + 0.8 * u)); // shaded line angles
      c = [225, 212, 188].map(v => v * k);
      if ((t.fdi === 23 && y > 66 && y < 74) || (t.fdi === 11 && Math.hypot(x - 128, y - 75) < 7)) c = [85, 62, 40]; // stain
      if (Math.hypot(x - 188, y - 70) < 5) c = [255, 255, 255];                                                     // highlight
    }
    im.data.set([...c.map(v => v + noise()), 255], (y * W + x) * 4);
  }
  return im;
}
// SAM-like error: boundary wobbles by up to +/-3 px
const masks = () => truth.map(t => {
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (inPolygon(x + 0.5 + 3 * Math.sin(y / 5), y + 0.5 + 3 * Math.sin(x / 6), t.polygon)) mask[y * W + x] = 1;
  return { fdi: t.fdi, mask };
});

test('curved, stained, shaded teeth above a bright lip', () => {
  const res = impl.traceArch(scene(), masks(), lips);
  const s = impl.score(res.traces, truth, W, H);
  console.log(s.map((r: any) => r.traced ? `${r.fdi} iou=${r.iou.toFixed(2)} edge=${r.incisalErrPx?.toFixed(1)}` : `${r.fdi} REJECTED`).join('\n'));
  for (const r of s) assert.ok(r.traced && r.iou > 0.9 && r.incisalErrPx < 1.5, `tooth ${r.fdi}`);
});
