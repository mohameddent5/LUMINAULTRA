/**
 * M10.3 per-tooth confidence: behaviour pins on synthetic mask crops.
 * Run with `npm run test:toothconf`.
 */
import { LOW_CONFIDENCE, boundaryStep, engineConfidence, toothConfidence } from "../client/src/lib/toothConfidence";

let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };

/** A filled disc or box of enamel on a mid-grey background, with a controllable edge. */
function tooth(opts: { w?: number; h?: number; radius?: number; enamel?: number; bg?: number; hole?: boolean; solidity?: number; tilt?: number; area?: number }) {
  const w = opts.w ?? 60, h = opts.h ?? 70;
  const enamel = opts.enamel ?? 200, bg = opts.bg ?? 70;
  const data = new Uint8ClampedArray(w * h * 4);
  const cx = w / 2, cy = h / 2, r = opts.radius ?? Math.min(w, h) / 2 - 2;
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = (y * w + x) * 4;
    const on = Math.hypot(x - cx, y - cy) <= r && !(opts.hole && Math.abs(x - cx) < 4 && Math.abs(y - cy) < 4);
    if (on) n++;
    const v = on ? enamel : bg;
    data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = on ? 255 : 0;
  }
  return { id: 1, area: opts.area ?? n, tilt: opts.tilt ?? 0.05, solidity: opts.solidity ?? 1, incisalDown: true, cx, cy, bx: 0, by: 0, bw: w, bh: h, own: { data, width: w, height: h }, full: { data, width: w, height: h } } as any;
}

{
  const strong = tooth({});
  const c = toothConfidence(strong);
  check("a crisp, solid, large mask scores high", c.score > 0.7 && !c.low);
  check("its boundary step is close to the enamel/background contrast", boundaryStep(strong) > 100);
}
{
  const faint = tooth({ enamel: 100, bg: 80 });
  check("a low-contrast mask scores lower on the edge part", toothConfidence(faint).parts.edge < 0.5 && toothConfidence(faint).parts.edge < toothConfidence(tooth({})).parts.edge);
}
{
  // Size is read from the pixels across the tooth, not from an absolute area. A guided capture at 17% of frame width
  // gives 20-30 px teeth; on a 24 px tooth one pixel of contour error is 4% of its width, which is inside the accuracy
  // the outline claims, so size must not collapse there (an area target of 2500 px2 marked every tooth on such a
  // frame weak). Below about 8 px across it must collapse.
  const guided = tooth({ w: 24, h: 26, radius: 10 });
  check("a guided-capture sized tooth keeps its size weight", toothConfidence(guided).parts.size > 0.8);
  const tiny = tooth({ w: 9, h: 10, radius: 4 });
  check("a tooth a few pixels across loses size weight", toothConfidence(tiny).parts.size < 0.2);
}
{
  const ragged = tooth({ solidity: 0.45 });
  check("a ragged mask scores clearly lower than a solid one", toothConfidence(ragged).score < toothConfidence(tooth({})).score - 0.15);
  const awful = tooth({ w: 26, h: 28, radius: 11, enamel: 100, bg: 88, solidity: 0.5, tilt: 0 });
  check("a small, faint, ragged, axisless tooth is flagged low", toothConfidence(awful).low);
}
{
  const noAxis = tooth({ tilt: 0 });
  check("a tooth too round to give an axis is penalised", toothConfidence(noAxis).parts.axis < 1);
}
{
  const dark = tooth({});
  // paint a large blue cast block into the enamel: hardware cue
  const d = dark.own.data as Uint8ClampedArray;
  for (let y = 25; y < 45; y++) for (let x = 20; x < 40; x++) { const k = (y * 60 + x) * 4; d[k] = 60; d[k + 1] = 90; d[k + 2] = 200; }
  check("blue hardware inside the mask lowers the hardware part", toothConfidence(dark).parts.hardware < 0.8);
}
{
  check("no engine gives no rows", engineConfidence(null).length === 0);
  const e = { teeth: [tooth({}), tooth({ solidity: 0.4 })] } as any;
  const rows = engineConfidence(e);
  check("engine rows are sorted weakest first", rows.length === 2 && rows[0].score <= rows[1].score && rows[0].score < rows[1].score);
  check("the low threshold is the documented 0.5", LOW_CONFIDENCE === 0.5);
}
console.log(failed ? `tooth confidence: ${failed} FAILED` : "tooth confidence: all checks passed");
process.exit(failed ? 1 : 0);
