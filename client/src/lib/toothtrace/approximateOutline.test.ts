import test from 'node:test';
import assert from 'node:assert/strict';
import { boundedApproximateOutline, type AutoDesign } from '../autoDesign';
import { tracedContours } from '../designDraw';

test('refused trace becomes a visible approximate crown bounded by gum and fitted incisal curve', () => {
  const contour = [
    { x: -5, y: -4 }, { x: 0, y: -5 }, { x: 5, y: -4 },
    { x: 6, y: 3 }, { x: 5, y: 14 }, { x: 0, y: 15 },
    { x: -5, y: 14 }, { x: -6, y: 3 },
  ];
  const approx = boundedApproximateOutline(contour, (p) => ({ a: p.x, b: p.y }), (a, b) => ({ x: a, y: b }), 0, () => 10, ['incisal support below threshold']);
  assert.ok(approx, 'an identified tooth is represented rather than dropped');
  assert.match(approx.reason, /approximate: trace refused.*incisal support below threshold/);
  assert.ok(approx.outline.every((p) => p.y >= -1e-6 && p.y <= 10 + 1e-6), 'every point lies between supported gingival and fitted incisal bounds');
});

test('approximate outline refuses when either required boundary is unavailable', () => {
  const contour = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos(i * Math.PI / 4) * 4, y: Math.sin(i * Math.PI / 4) * 5 }));
  assert.equal(boundedApproximateOutline(contour, (p) => ({ a: p.x, b: p.y }), (a, b) => ({ x: a, y: b }), null, () => 10, ['edge missing']), null);
});


test('approximate identified crowns reach the outline layer, while extras outside FDI 11-13 / 21-23 do not', () => {
  const tooth = (fdi: number, trace?: { ok: boolean; outline: { x: number; y: number }[] }, approximate?: { outline: { x: number; y: number }[]; reason: string }, extra = false) => ({
    fdi, trace, approximate, extra, name: 'fixture', side: 'R' as const, poly: [], zenith: { x: 0, y: 0 }, edge: { x: 0, y: 0 }, widthRel: 1, wh: 1, source: 'fit' as const, wMm: 1, hMm: 1, heightFrom: 'ideal (width / 0.78)' as const,
  });
  const traced = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 8 }, { x: 0, y: 8 }, { x: 2, y: 9 }, { x: 1, y: 5 }, { x: -1, y: 5 }];
  const approx = { outline: traced.map((p) => ({ x: p.x + 10, y: p.y })), reason: 'approximate: test refusal' };
  const d = { teeth: [tooth(13, undefined, approx), tooth(12, { ok: true, outline: traced }), tooth(11, { ok: true, outline: traced }), tooth(21, { ok: true, outline: traced }), tooth(22, { ok: true, outline: traced }), tooth(23, { ok: true, outline: traced }), tooth(14, { ok: true, outline: traced }, undefined, true)], angle: 0 } as unknown as AutoDesign;
  const rows = tracedContours(d);
  assert.equal(rows.length, 6);
  assert.equal(rows.find((t) => t.fdi === 13)?.status, 'approximate');
  assert.equal(rows.find((t) => t.fdi === 13)?.reason, approx.reason);
  assert.equal(rows.some((t) => t.fdi === 14), false);
});
