import test from 'node:test';
import assert from 'node:assert/strict';
import { traceArch, score, inPolygon, type Image, type Pt } from './toothTrace';

const W = 320, H = 160;
const lips: Pt[] = [{ x: 5, y: 20 }, { x: 315, y: 20 }, { x: 315, y: 135 }, { x: 5, y: 135 }];
// Six teeth with deliberately different shapes: [fdi, x0, x1, top, bottom(x 0..1)]
const spec: [number, number, number, number, (u: number) => number][] = [
  [13, 30, 66, 45, u => 112 - 22 * Math.abs(u - 0.4)],
  [12, 68, 103, 48, u => 100 - 6 * (u - 0.6) ** 2],
  [11, 105, 156, 44, u => 111 - 3 * u],
  [21, 158, 209, 44, () => 109],
  [22, 211, 246, 48, u => 100 - 8 * (u - 0.3) ** 2],
  [23, 248, 284, 45, u => 112 - 20 * Math.abs(u - 0.6)],
];
const poly = ([, x0, x1, top, bot]: (typeof spec)[number]): Pt[] => {
  const lower: Pt[] = [];
  for (let x = x1; x >= x0; x--) lower.push({ x, y: bot((x - x0) / (x1 - x0)) });
  return [{ x: x0, y: top }, { x: x1, y: top }, ...lower];
};

function scene(gum: boolean) {
  const im: Image = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  const truth = spec.map(s => ({ fdi: s[0], polygon: poly(s) }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let rgb = [25, 10, 10];
    if (gum && y >= 30 && y < 50 && x > 20 && x < 295) rgb = [180, 80, 95];
    if (truth.some(t => inPolygon(x + 0.5, y + 0.5, t.polygon))) rgb = [220, 210, 190];
    im.data.set([...rgb, 255], (y * W + x) * 4);
  }
  return { im, truth };
}
// A sloppy SAM mask: the true tooth, shifted 4 px so it over- and undershoots the edge.
const masks = (truth: ReturnType<typeof scene>['truth'], dy: number) => truth.map(t => {
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (inPolygon(x + 0.5, y - dy + 0.5, t.polygon)) mask[y * W + x] = 1;
  return { fdi: t.fdi, mask };
});

for (const dy of [-4, 4]) test(`edge snaps back when the mask is off by ${dy}px`, () => {
  const { im, truth } = scene(true);
  const res = traceArch(im, masks(truth, dy), lips);
  for (const s of score(res.traces, truth, W, H)) {
    assert.ok(s.traced, `${s.fdi} not traced`);
    assert.ok(s.incisalErrPx! < 1.5, `${s.fdi} incisal error ${s.incisalErrPx}`);
    assert.ok(s.iou! > 0.85, `${s.fdi} iou ${s.iou}`);
  }
});

test('incisal line is part of the outline', () => {
  const { im, truth } = scene(true);
  for (const t of traceArch(im, masks(truth, 3), lips).traces)
    for (const p of t.incisal) assert.ok(t.outline.includes(p));
});

test('no gum margin means no gum show and no crown height', () => {
  const { im, truth } = scene(false);
  const res = traceArch(im, masks(truth, 0), lips);
  assert.equal(res.gumShowPercent, null);
  for (const t of res.traces) { assert.equal(t.gingival, null); assert.equal(t.crownHeightPx, null); }
});

test('gum show is reported when the margin is visible', () => {
  const { im, truth } = scene(true);
  assert.ok(traceArch(im, masks(truth, 0), lips).gumShowPercent! > 0);
});

test('edge difference under one pixel is flagged, not printed as zero', () => {
  const { im, truth } = scene(true);
  const flat = truth.map(t => t.fdi === 11 ? { ...t, polygon: poly([11, 105, 156, 44, () => 109]) } : t);
  for (let y = 100; y < 115; y++) for (let x = 105; x < 156; x++)
    im.data.set(y + 0.5 < 109 ? [220, 210, 190, 255] : [25, 10, 10, 255], (y * W + x) * 4);
  assert.equal(traceArch(im, masks(flat, 0), lips).centralEdge!.belowResolution, true);
});

test('a narrow misplaced mask is rejected', () => {
  const { im, truth } = scene(true);
  const m = masks(truth, 0);
  m[0].mask = m[0].mask.map((v, p) => (p % W < 40 ? v : 0));
  assert.equal(traceArch(im, m, lips).traces[0].ok, false);
});
