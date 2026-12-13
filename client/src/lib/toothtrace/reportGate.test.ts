import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, print, type Tooth } from './reportGate';

const tooth = (fdi: number, o: Partial<Tooth> = {}): Tooth => ({
  fdi, source: 'contour', ok: true, outline: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 25, y: 60 }], widthPx: 50,
  incisalY: 100, gumShowPx: 10, crownHeightPx: 60, ...o,
});

for (const source of ['box', 'ideal'] as const) test(`${source} geometry is never drawn or printed`, () => {
  const r = buildReport([tooth(11, { source }), tooth(21, { source, incisalY: 110 })], 1);
  assert.equal(r.gumShow.status, 'refused');
  assert.equal(r.centralEdge.status, 'refused');
  assert.ok(r.rows.every(x => x.outline === null && x.gum.status === 'refused'));
});
test('headline and table agree when a margin is missing', () => {
  const r = buildReport([tooth(11, { gumShowPx: null, crownHeightPx: null }), tooth(21)], 1);
  assert.equal(r.gumShow.status, 'refused');
  assert.equal(r.rows[0].gum.status, 'refused');
});
test('equal edges print as below resolution, not 0%', () => {
  const r = buildReport([tooth(11), tooth(21)], 1);
  assert.equal(r.centralEdge.status, 'refused');
  assert.match(print(r.centralEdge), /below resolution/);
  assert.doesNotMatch(print(r.centralEdge), /^0/);
});
test('real differences and margins are printed', () => {
  const r = buildReport([tooth(11), tooth(21, { incisalY: 104 })], 1);
  assert.equal(print(r.centralEdge), '8.0% (4.0 px, noise limit 2.8 px)');
  assert.equal(print(r.gumShow), '16.7%');
});
test('a rejected tooth blocks the headline', () => {
  const r = buildReport([tooth(11, { ok: false, reason: 'weak edge' }), tooth(21)], 1);
  assert.match(print(r.gumShow), /weak edge/);
});

test('with no measured edge error the central edge is refused', () => {
  for (const sigma of [null, undefined, NaN, 0, -1]) {
    const r = buildReport([tooth(11), tooth(21, { incisalY: 120 })], sigma as number | null);
    assert.match(print(r.centralEdge), /edge error not measured/, String(sigma));
  }
});
test('the refusal is decided in pixels and the pixels are printed', () => {
  for (const widthPx of [50, 400]) {
    const at = (d: number) => buildReport([tooth(11, { widthPx }), tooth(21, { widthPx, incisalY: 100 + d })], 2).centralEdge;
    assert.equal(at(4).status, 'refused');
    assert.match(print(at(4)), /4\.0 px.*5\.7 px/);
    assert.match(print(at(8)), /8\.0 px/);
  }
});
test('an empty outline is neither drawn nor printed', () => {
  const r = buildReport([tooth(11, { outline: [] }), tooth(21, { incisalY: 110 })], 1);
  assert.equal(r.rows[0].outline, null);
  assert.equal(r.rows[0].gum.status, 'refused');
  assert.equal(r.gumShow.status, 'refused');
  assert.equal(r.centralEdge.status, 'refused');
});
test('gum show below the noise limit is refused in headline and rows', () => {
  const r = buildReport([tooth(11, { gumShowPx: 2 }), tooth(21, { gumShowPx: 2 })], 3);
  assert.match(print(r.gumShow), /below resolution.*2\.0 px.*8\.5 px/);
  assert.match(print(r.rows[0].gum), /below resolution/);
});
test('gum show is refused while edge error is unmeasured', () => {
  const r = buildReport([tooth(11), tooth(21)], null);
  assert.match(print(r.gumShow), /edge error not measured/);
  assert.match(print(r.rows[0].gum), /edge error not measured/);
});
test('a row reads the same at any camera resolution', () => {
  const row = (k: number) => buildReport([tooth(11, {
    widthPx: 50 * k, gumShowPx: 10 * k, crownHeightPx: 60 * k, incisalY: 100 * k,
  })], 1).rows[0].gum;
  for (const k of [1, 8]) assert.match(print(row(k)), /^16\.7% \(/);
});
const junk = [NaN, Infinity, -Infinity, undefined, null, '10'] as unknown as number[];
const statuses = (r: ReturnType<typeof buildReport>) => [r.gumShow, r.rows[0].gum, r.centralEdge].map(v => v.status);
const R = 'refused', M = 'measured';

test('junk in any numeric field is never measured', () => {
  const cases: [keyof Tooth, number[], string[]][] = [
    ['gumShowPx',     [...junk, -1, 0],   [R, R, M]],
    ['crownHeightPx', [...junk, -60, 0],  [R, R, M]],
    ['widthPx',       [...junk, -50, 0],  [R, R, R]],
    ['incisalY',      junk,               [R, R, R]],
  ];
  for (const [field, values, expected] of cases) for (const v of values) {
    const r = buildReport([tooth(11, { [field]: v }), tooth(21, { incisalY: 110 })], 1);
    assert.deepEqual(statuses(r), expected, `${field}=${String(v)}`);
    assert.doesNotMatch([r.gumShow, r.rows[0].gum, r.centralEdge].map(print).join(), /NaN|Infinity/);
  }
});
test('junk sigma and junk outline points are refused', () => {
  for (const s of [...junk, -1, 0]) assert.deepEqual(statuses(buildReport([tooth(11), tooth(21, { incisalY: 110 })], s)), [R, R, R], String(s));
  const r = buildReport([tooth(11, { outline: [{ x: NaN, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }] }), tooth(21)], 1);
  assert.equal(r.rows[0].outline, null);
});
test('out-of-range numbers are refused', () => {
  assert.match(print(buildReport([tooth(11, { gumShowPx: 90 }), tooth(21)], 1).gumShow), /implausible/);
  assert.match(print(buildReport([tooth(11, { crownHeightPx: 500 }), tooth(21)], 1).gumShow), /implausible/);
  assert.match(print(buildReport([tooth(11), tooth(21, { incisalY: 160 })], 1).centralEdge), /implausible/);
});
