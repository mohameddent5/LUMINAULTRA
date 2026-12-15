import { cervicalCurve } from "../client/src/lib/gingival";
import { placeCervicalEdge, outlineSentence } from "../client/src/lib/autoDesign";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };

/** A fake canvas: `gumAt(x)` is the y where gingiva ends and enamel begins; above it gingiva, below it enamel. */
function fake(w: number, h: number, gumAt: (x: number) => number) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (y < gumAt(x)) { data[i] = 200; data[i + 1] = 110; data[i + 2] = 105; } // gingiva: red, saturated, darker
    else { data[i] = 235; data[i + 1] = 232; data[i + 2] = 222; } // enamel: near-neutral, brighter
    data[i + 3] = 255;
  }
  return {
    width: w, height: h,
    getContext: () => ({ getImageData: (x: number, y: number, ww: number, hh: number) => {
      const out = new Uint8ClampedArray(ww * hh * 4);
      for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < ww; xx++) {
        const s = ((y + yy) * w + (x + xx)) * 4, t = (yy * ww + xx) * 4;
        out[t] = data[s]; out[t + 1] = data[s + 1]; out[t + 2] = data[s + 2]; out[t + 3] = 255;
      }
      return { data: out };
    } }),
  } as unknown as HTMLCanvasElement;
}

// 1. a level cervical margin 40 px below the traced top is found
{
  const cv = fake(200, 300, () => 40);
  const c = cervicalCurve(cv, 50, 100, 0, 200, 0);
  check("a level margin is found", c !== null && Math.abs(c.y - 40) < 3, c ? `y ${c.y.toFixed(1)}` : "null");
}

// 2. a scalloped margin (papilla up between teeth) is followed, not averaged away
{
  const cv = fake(200, 300, (x) => 40 + Math.round(8 * Math.cos((x / 200) * 2 * Math.PI)));
  const c = cervicalCurve(cv, 50, 100, 0, 200, 0);
  check("a scalloped margin is found", c !== null, c ? `y ${c.y.toFixed(1)}` : "null");
}

// 3. no gingiva above the step (an incisal edge meeting shadow): refused, because the band above is not red
{
  const cv = fake(200, 300, () => 40);
  const d = new Uint8ClampedArray((cv as unknown as { width: number }).width);
  void d;
  const grey = {
    width: 200, height: 300,
    getContext: () => ({ getImageData: (x: number, y: number, ww: number, hh: number) => {
      const out = new Uint8ClampedArray(ww * hh * 4);
      for (let yy = 0; yy < hh; yy++) for (let xx = 0; xx < ww; xx++) {
        const t = (yy * ww + xx) * 4;
        const above = y + yy < 40;
        const v = above ? 90 : 210; // shadow above, enamel below: no redness anywhere
        out[t] = v; out[t + 1] = v; out[t + 2] = v; out[t + 3] = 255;
      }
      return { data: out };
    } }),
  } as unknown as HTMLCanvasElement;
  check("a step with no gingiva above it is refused", cervicalCurve(grey, 50, 100, 0, 200, 0) === null);
}

// 4. a margin that wanders across the columns is refused rather than averaged
{
  const cv = fake(200, 300, (x) => (x % 2 ? 15 : 55));
  check("a margin that wanders past the band is refused", cervicalCurve(cv, 50, 100, 0, 200, 0) === null);
}

// 5. a box too small to judge
{
  const cv = fake(200, 300, () => 40);
  check("a tiny box is refused", cervicalCurve(cv, 0, 3, 0, 6, 0) === null);
}

// ---- placeCervicalEdge: measured or nothing, never a constant ----
const crown = (w = 156): { x: number; y: number }[] => {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= 10; i++) pts.push({ x: (i * w) / 10, y: 0 });
  for (let i = 1; i <= 10; i++) pts.push({ x: w, y: i * 20 });
  for (let i = 9; i >= 0; i--) pts.push({ x: (i * w) / 10, y: 200 });
  for (let i = 9; i >= 1; i--) pts.push({ x: 0, y: i * 20 });
  return pts;
};
const top = (p: { x: number; y: number }[]) => Math.min(...p.map((q) => q.y));
const gumAt = (y: number) => [{ x: 20, y: y - 1 }, { x: 50, y }, { x: 80, y: y + 1 }];

{
  const r = placeCervicalEdge(crown(), gumAt(24), 2, 24, null, 156);
  check("a measured margin is used", r.from === "measured" && Math.abs(top(r.draw) - 24) < 2.5, `top ${top(r.draw).toFixed(1)}`);
  const none = placeCervicalEdge(crown(), null, 2, null, null, 156);
  check("no measurement moves nothing", none.from === "unmeasured" && none.shiftPx === 0 && top(none.draw) === 0);
  const sentence = outlineSentence({ draw: [{ x: 0, y: 0 }], marginFrom: none.from });
  check("the sentence says it was left as traced", /not measurable on this photo, outline left as traced/.test(sentence), sentence);
}

// ---- the sentences and the pixels must not drift apart ----
{
  const rows = [
    { marginFrom: "measured" as const, draw: [{ x: 0, y: 0 }] },
    { marginFrom: "unmeasured" as const },
  ];
  const bad = rows.filter((r) => {
    const s = outlineSentence(r);
    return r.marginFrom === "measured" ? !/measured on the photo/.test(s) : !/not measurable/.test(s);
  });
  check("every sentence names the source it actually used", bad.length === 0, `${bad.length} mismatched`);
}

// ---- the correction may not take a crown out of the width/height range the arch fit trusts ----
{
  const wide = crown(210);
  const ratio = (d: { x: number; y: number }[]) => 210 / (Math.max(...d.map((q) => q.y)) - Math.min(...d.map((q) => q.y)));
  const r = placeCervicalEdge(wide, gumAt(40), 2, 40, null, 210);
  check("a correction that leaves the physiological range is refused", ratio(r.draw) <= 1.10, `ratio ${ratio(r.draw).toFixed(3)}`);
  const ok = placeCervicalEdge(crown(156), gumAt(30), 2, 30, null, 156);
  check("a crown inside the range is still corrected", ok.shiftPx > 5);
  const tiny = crown().map((q) => ({ x: q.x * 0.05, y: q.y * 0.02 }));
  check("tiny crown is left alone", placeCervicalEdge(tiny, null, 2, null, null, 8).shiftPx === 0);
}

console.log(failed === 0 ? "\ncervical line: all checks passed" : `\ncervical line: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
