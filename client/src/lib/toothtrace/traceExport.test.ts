import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { runDsdCrossCheck } from './toothTrace';
import { buildReport } from './reportGate';
import { traceArch, type Image, type Pt, inPolygon } from './toothTrace';
import { exportTrace, scoreExport } from './traceExport';

const W = 160, H = 140;
const lips: Pt[] = [{ x: 4, y: 20 }, { x: 156, y: 20 }, { x: 156, y: 125 }, { x: 4, y: 125 }];
const box = (x0: number, x1: number) => [{ x: x0, y: 45 }, { x: x1, y: 45 }, { x: x1, y: 105 }, { x: x0, y: 105 }];
const marks = [{ fdi: 11, polygon: box(25, 75) }, { fdi: 21, polygon: box(80, 130) }];
const im: Image = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
for (let p = 0; p < W * H; p++) {
  const x = (p % W) + 0.5, y = Math.floor(p / W) + 0.5;
  const c = marks.some(m => inPolygon(x, y, m.polygon)) ? [220, 210, 190] : y < 45 && y > 32 ? [180, 80, 95] : [25, 10, 10];
  im.data.set([...c, 255], p * 4);
}
const traces = traceArch(im, marks.map(m => ({
  fdi: m.fdi,
  mask: Uint8Array.from({ length: W * H }, (_, p) => (inPolygon((p % W) + 0.5, Math.floor(p / W) + 0.5, m.polygon) ? 1 : 0)),
})), lips).traces;

test('export survives a JSON round trip and scores against marks', () => {
  const ex = JSON.parse(JSON.stringify(exportTrace({ width: W, height: H, lips, traces })));
  assert.deepEqual(ex.image, { width: W, height: H });
  assert.equal(ex.surface, null);
  assert.ok(ex.teeth.every((t: any) => t.outline.every((p: any) => p.z === null)));
  const s = scoreExport(ex, marks);
  assert.equal(s.teethScored, 2);
  assert.ok(s.incisalSigmaPx! < 0.25 && s.gingivalSigmaPx! < 0.25, JSON.stringify(s));
});
test('a known offset in the marks comes back as the error', () => {
  const moved = marks.map(m => ({ fdi: m.fdi, polygon: m.polygon.map(p => ({ x: p.x, y: p.y + 3 })) }));
  const s = scoreExport(exportTrace({ width: W, height: H, lips, traces }), moved);
  assert.ok(Math.abs(s.incisalSigmaPx! - 3) < 0.5, String(s.incisalSigmaPx));
});
test('a refused tooth is exported, flagged and left out of sigma', () => {
  const bad = [{ ...traces[0], ok: false, reasons: ['weak edge'] }, traces[1]];
  const ex = exportTrace({ width: W, height: H, lips, traces: bad });
  assert.equal(ex.teeth[0].refused, true);
  assert.equal(scoreExport(ex, marks).teethScored, 1);
});
test('depth gives z and a visible-surface point set; wrong size throws', () => {
  const depth = Float32Array.from({ length: W * H }, (_, p) => p % W);
  const ex = exportTrace({ width: W, height: H, lips, traces, depth });
  assert.ok(ex.surface!.length > 0 && ex.surface!.some(p => p.fdi === 11));
  assert.ok(ex.teeth[0].outline.every(p => typeof p.z === 'number'));
  assert.throws(() => exportTrace({ width: W, height: H, lips, traces, depth: new Float32Array(4) }));
  writeFileSync('example_synthetic_export.json', JSON.stringify(exportTrace({ width: W, height: H, lips, traces })));
});

test('shape score penalizes a half-width trace', () => {
  const ex = exportTrace({ width: W, height: H, lips, traces });
  const narrow = { ...ex, teeth: ex.teeth.map((t, i) => i === 0 ? { ...t, outline: t.outline.map(p => ({ ...p, x: 50 + (p.x - 50) * 0.5 })), widthPx: t.widthPx * 0.5 } : t) };
  const s = scoreExport(narrow, marks);
  assert.ok(s.rows[0].iou! < 0.8, JSON.stringify(s.rows[0]));
  assert.ok(s.rows[0].widthRatio! < 0.6, JSON.stringify(s.rows[0]));
  assert.ok(s.meanIou! < 1 && s.meanWidthRatio! < 1);
});

test('dsd graph valid bits agree with reportGate on the same traced inputs', async () => {
  const raw = readFileSync('client/public/models/dsd.onnx');
  const modelBytes = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
  const graph = await runDsdCrossCheck(modelBytes, { width: [50,50,50,50,50,50], incisal_y: [100,100,100,100,100,100], crown_height: [60,60], midline_x: [0,0], edge_sigma: [1] });
  const gate = buildReport([{fdi:11,source:'contour',ok:true,outline:[{x:0,y:0},{x:50,y:0},{x:25,y:60}],widthPx:50,incisalY:100,gumShowPx:10,crownHeightPx:60},{fdi:21,source:'contour',ok:true,outline:[{x:50,y:0},{x:100,y:0},{x:75,y:60}],widthPx:50,incisalY:100,gumShowPx:10,crownHeightPx:60}],1);
  const expected=[gate.rows[0].gum.status==='measured'?1:0,gate.rows[0].gum.status==='measured'?1:0,gate.gumShow.status==='measured'?1:0,gate.centralEdge.status==='measured'?1:0];
  assert.equal(graph.valid[3],1, `graph central-edge output is valid for current edge_sigma, metrics=${Array.from(graph.metrics)}`);
  assert.equal(gate.centralEdge.status,'refused','reportGate must reject below-resolution central edges when diff is zero');
  assert.ok(graph.valid.length===10);
  assert.deepEqual(Array.from(graph.valid.slice(0,3)), expected.slice(0,3), `model metrics=${Array.from(graph.metrics)}`);
});
