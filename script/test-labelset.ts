import { checkLabelSet, compareSets, FORMAT, type LabelSet, type LabelTooth } from "../client/src/lib/labelSet";

let bad = 0;
const ok = (c: boolean, m: string) => {
  if (!c) {
    bad++;
    console.log("  FAIL", m);
  } else console.log("  ok  ", m);
};
const kinds = (ds: { kind: string }[]) => ds.map((d) => d.kind);
const has = (ds: { kind: string }[], k: string) => kinds(ds).includes(k);

const tooth = (i: number, x0: number, x1: number, extra: Partial<LabelTooth> = {}): LabelTooth => {
  const w = x1 - x0;
  const h = w * 1.1;
  return {
    index: i,
    span_px: [x0, x1],
    width_px: w,
    height_px: h,
    h_over_w: Number((h / w).toFixed(3)),
    class: i <= 2 ? 1 : 2,
    contour_px: [
      [x0, 100],
      [x1, 100],
      [x1, 100 + h],
      [x0, 100 + h],
    ],
    ...extra,
  };
};
const set = (teeth: LabelTooth[], extra: Partial<LabelSet> = {}): LabelSet => ({
  format: FORMAT,
  source: "image-a.jpg",
  annotator: "user",
  teeth,
  ...extra,
});
const frame = { w: 800, h: 600 };

console.log("label sets:");
{
  const d = checkLabelSet("a.label.json", set([tooth(1, 100, 220), tooth(2, 220, 330)]), frame);
  ok(d.length === 0, `a clean set reports nothing${d.length ? ` (${kinds(d).join(", ")})` : ""}`);
}
{
  const d = checkLabelSet("b.label.json", set([tooth(1, 100, 220, { width_px: 200 })]), frame);
  ok(has(d, "span-width-disagree"), "a width that disagrees with its own span is named");
}
{
  const d = checkLabelSet("c.label.json", set([tooth(1, 100, 220, { contour_px: [[0, 0], [900, 0], [900, 900]] })]), frame);
  ok(has(d, "contour-outside-frame"), "a contour point outside the frame is named");
}
{
  const d = checkLabelSet("d.label.json", set([tooth(1, 100, 220, { class: 4, index: 7 })]), frame);
  ok(has(d, "unknown-class"), "a class that is not 1, 2 or 3 is named");
  ok(has(d, "unknown-class-index"), "a tooth index outside 1 to 6 is named");
}
{
  const d = checkLabelSet("e.label.json", set([tooth(1, 100, 220), tooth(2, 200, 330)]), frame);
  ok(has(d, "overlapping-spans"), "two teeth sharing an interval are named");
}
{
  const d = checkLabelSet("f.label.json", set([tooth(1, 100, 220), tooth(1, 220, 330)]), frame);
  ok(has(d, "duplicate-index"), "a repeated tooth index is named");
}
{
  const d = checkLabelSet("g.label.json", { format: "something-else", teeth: [] }, frame);
  ok(has(d, "unknown-format") && has(d, "no-source") && has(d, "empty-set"), "an unknown format, a missing source and an empty set are named");
}
{
  const d = checkLabelSet("h.label.json", set([tooth(1, 100, 220, { height_px: 500 })]), frame);
  ok(has(d, "h-over-w-disagree"), "a height over width that disagrees with its own numbers is named");
}
{
  // the ex9/ex3 defect: one photograph, two sets, and the second is the first moved
  const a = { name: "ex3.label.json", set: set([tooth(1, 100, 220), tooth(2, 220, 330)]) };
  const shifted = set(
    [tooth(1, 112, 232), tooth(2, 232, 342)].map((t) => ({
      ...t,
      contour_px: (t.contour_px as number[][]).map(([x, y]) => [x, y - 8]),
    })),
  );
  const b = { name: "ex9.label.json", set: shifted };
  const d = compareSets(a, b);
  ok(has(d, "two-sets-one-photo"), "two sets for one photograph are named as such");
  const off = d.find((x) => x.kind === "constant-offset");
  ok(!!off, "a second set that is the first one moved is named as an offset");
  ok(!!off && /\(12\.0, -8\.0\)/.test(off.detail), `the offset is reported in pixels${off ? ` (${off.detail})` : ""}`);
}
{
  // a redraw is not a shift: the same photograph, annotated again, with different contours
  const a = { name: "ex3.label.json", set: set([tooth(1, 100, 220), tooth(2, 220, 330)]) };
  const b = {
    name: "ex9.label.json",
    set: set([
      tooth(1, 100, 220, { contour_px: [[100, 100], [220, 140], [200, 240], [90, 230]] }),
      tooth(2, 220, 330, { contour_px: [[220, 90], [330, 150], [300, 250], [210, 260]] }),
    ]),
  };
  const d = compareSets(a, b);
  ok(has(d, "two-sets-one-photo") && !has(d, "constant-offset"), "a redraw is still two sets, but it is not called a shift");
}
if (bad) {
  console.log(`label sets: ${bad} FAILED`);
  process.exit(1);
}
console.log("label sets: all checks passed");
