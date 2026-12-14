import { cervicalLine, CERVICAL_MAX_SPREAD } from "../client/src/lib/gingival";
import { placeCervicalEdge, outlineSentence } from "../client/src/lib/autoDesign";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };

/** A fake canvas: gum above `edgeAt(x)`, tooth below it. */
function fake(w: number, h: number, edgeAt: (x: number) => number, gum?: (x: number) => boolean) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const isGumHere = (gum ? gum(x) : true) && y < edgeAt(x);
    if (isGumHere) { data[i] = 200; data[i + 1] = 120; data[i + 2] = 110; }
    else { data[i] = 232; data[i + 1] = 226; data[i + 2] = 214; }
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

// 1. a level gum-to-tooth step at y = 60 in a 100 x 200 box (box top 0, height 200)
{
  const cv = fake(100, 200, () => 60);
  const y = cervicalLine(cv, 0, 100, 0, 200);
  check("level step is found", y === 60, `y ${y}`);
}

// 2. a step that wanders by more than the allowed spread is refused
{
  const cv = fake(100, 200, (x) => (x % 2 ? 60 : 60 + Math.round(CERVICAL_MAX_SPREAD * 200) + 6));
  const y = cervicalLine(cv, 0, 100, 0, 200);
  check("a step that wanders is refused", y === null, `y ${y}`);
}

// 3. no gum above the tooth at all: refuse rather than invent a margin
{
  const cv = fake(100, 200, () => 0);
  const y = cervicalLine(cv, 0, 100, 0, 200);
  check("no gum step is refused", y === null, `y ${y}`);
}

// 4. a box too small to judge
{
  const cv = fake(6, 8, () => 4);
  check("a tiny box is refused", cervicalLine(cv, 0, 3, 0, 6) === null);
}

// 5. the sentence must agree with the source it was given, per tooth
{
  const rows: { marginFrom: "measured" | "estimated"; draw?: { x: number; y: number }[] }[] = [
    { marginFrom: "measured", draw: [{ x: 0, y: 0 }] },
    { marginFrom: "estimated", draw: [{ x: 0, y: 0 }] },
    { marginFrom: "measured" },
    { marginFrom: "estimated" },
  ];
  const bad = rows.filter((r) => {
    const s = outlineSentence(r as Parameters<typeof outlineSentence>[0]);
    return r.marginFrom === "measured" ? !/measured on the photo/.test(s) : !/estimated/.test(s);
  });
  check("every sentence names the source it actually used", bad.length === 0, `${bad.length} mismatched`);
}

console.log(failed === 0 ? "\ncervical line: all checks passed" : `\ncervical line: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
