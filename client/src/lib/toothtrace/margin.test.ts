import test from 'node:test';
import assert from 'node:assert/strict';
import { traceTooth, inPolygon, type Image } from './toothTrace';

test('no gingival boundary still traces; only crown height and gum show refuse', () => {
  const W = 200, H = 180;
  // top edge steeper than 60 degrees, so nothing in the central width faces gingivally
  const poly = [{ x: 100, y: 20 }, { x: 140, y: 120 }, { x: 140, y: 140 }, { x: 100, y: 140 }];
  const im: Image = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  const mask = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    const on = inPolygon((p % W) + 0.5, Math.floor(p / W) + 0.5, poly);
    mask[p] = on ? 1 : 0;
    im.data.set(on ? [220, 210, 190, 255] : [25, 10, 10, 255], p * 4);
  }
  const lips = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }];
  const t = traceTooth(im, { fdi: 11, mask }, lips);
  assert.equal(t.ok, true, t.reasons.join());
  assert.ok(t.outline.length > 0);
  assert.equal(t.gingival, null);
  assert.equal(t.crownHeightPx, null);
  assert.equal(t.gumShowPx, null);
});
