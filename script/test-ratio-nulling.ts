/**
 * INJECTION, BOTH DIRECTIONS. Force a width/height ratio outside the 0.5 to 1.15 band and show, in the same run, that the
 * height and the ratio are withheld on the row that computed them. No photograph is involved: the "photo" below is a
 * synthetic canvas whose gum-to-tooth step is placed so that gingivalTop returns a margin giving a chosen crown height.
 * Every number here is a property of that injection, not of any real image.
 *
 * Why it exists: the band test lives in autoDesign and the table reads a different module, so "no Note goes empty" does not
 * prove the height is withheld on every path that computes a ratio. The negative control runs the same harness inside the
 * band: if the nulling were unconditional that case would fail, and if the band test never ran the forced case would.
 */
import { autoDesign, type AutoDesign } from "../client/src/lib/autoDesign";
import { withheldBrowserNote, withheldItems, withheldSentences } from "../client/src/lib/dentistReport";

const ENAMEL = [232, 226, 214], GUM = [196, 96, 92], W = 600, H = 400;

/** The synthetic photo with its gum-to-tooth step at row gumTo, run through the real autoDesign. */
const run = (gumTo: number) => {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, c = y < gumTo ? GUM : ENAMEL;
    px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255;
  }
  // The only thing autoDesign asks of a photo: width, height, and getImageData over a rectangle.
  const photo = {
    width: W, height: H,
    getContext: () => ({
      getImageData: (x: number, y: number, w: number, h: number) => {
        const out = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const s = ((y + j) * W + (x + i)) * 4, d = (j * w + i) * 4;
          out[d] = px[s]; out[d + 1] = px[s + 1]; out[d + 2] = px[s + 2]; out[d + 3] = px[s + 3];
        }
        return { data: out, width: w, height: h };
      },
    }),
  };
  // `mw` is the component's own extent, and this fixture used to leave it out: the traced width then came from the crop box. It
  // is set EQUAL to the box here so every number this suite asserts stays exactly what it was - the fixture now states the extent
  // it was always assuming. The mask is what the finder hands over for a detection, and a traced row now needs a contour as well
  // as an extent; without it this harness produced no rows to inject into, which is a fixture that cannot test its own subject.
  const fullMask = (w: number, h: number) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { data[i * 4] = 232; data[i * 4 + 1] = 226; data[i * 4 + 2] = 214; data[i * 4 + 3] = 255; }
    return { data, width: w, height: h };
  };
  const tooth = (cx: number, bottom: number, w = 40, h = 52) => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, mw: w, full: fullMask(w, h), incisalDown: true });
  // Six crowns that TOUCH, at 40 px each and 40 px apart, so the row's span is six crowns wide. This matters after 8 December
  // 2026: the identity gate (toothNameGate.ts) compares each crown's measured width with the width its slot's reference gives,
  // and on a row of crowns separated by gaps the app anchors that reference on the smile width instead of on the centrals (the
  // 0.85u to 1.2u test in autoDesign), which put the ladder 65 px above 40 px crowns and refused the two central slots as
  // implausible. That refusal was the gate working on a row that does not look like an anterior segment; touching crowns keep
  // the ladder on the crowns, so this test keeps six rows to inject into and still tests what it is about.
  const teeth = [-100, -60, -20, 20, 60, 100].map((x) => tooth(300 + x, 200));
  const face = { ipl: [{ x: 100, y: 100 }, { x: 500, y: 100 }], mid: [{ x: 300, y: 50 }, { x: 300, y: 400 }], com: [{ x: 200, y: 200 }, { x: 400, y: 200 }] };
  return autoDesign({ face, teeth, region: { x0: 0, y0: 0 } } as never, photo as never) as AutoDesign | null;
};

let fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) console.log(`  ok   ${n}`); else { fail++; console.log(`  FAIL ${n}${extra ? " :: " + extra : ""}`); } };

// The biting edge sits at row 200 and the tooth is 40 px wide, so a step at row g gives a crown height of 200 - g px and a
// ratio of 40 / (200 - g). Row 166 gives 34 px and 1.18 (outside the band); row 149 gives 51 px and 0.78 (inside it).
const cases: [string, number, boolean][] = [
  ["forced out of band: step at row 166, crown height 34 px, ratio about 1.18", 166, true],
  ["negative control: step at row 149, crown height 51 px, ratio about 0.78", 149, false],
];
let dOut: AutoDesign | null = null;
for (const [label, gumTo, forced] of cases) {
  const d = run(gumTo);
  if (forced) dOut = d;
  console.log(`\n  ${label}`);
  ok("the design was produced, so the injection reached the height code and not a refusal", !!d);
  if (!d) continue;
  for (const t of d.traced) {
    const rec = t.heightWithheld?.match(/width over height ([\d.]+)/)?.[1];
    console.log(`     ${t.fdi} ${t.name}: width ${t.wMm?.toFixed(2)} mm, height ${t.hMm == null ? "withheld" : t.hMm.toFixed(2) + " mm"}, ratio ${t.wh == null ? "withheld" : t.wh.toFixed(3)}${rec ? `  (the row records ${rec}, outside the band)` : ""}`);
  }
  const outOfBand = d.traced.filter((t) => t.heightWithheld);
  const leaked = d.traced.filter((t) => t.wh != null && (t.wh < 0.5 || t.wh > 1.15));
  ok("no row keeps a ratio outside the band", leaked.length === 0, leaked.map((t) => `${t.fdi}:${t.wh?.toFixed(3)}`).join(", "));
  ok("no row keeps a height on an out-of-band ratio", outOfBand.every((t) => t.hMm === null));
  if (forced) {
    ok("the injection produced ratios outside the band", outOfBand.length === 6, `heightWithheld on ${outOfBand.length} of ${d.traced.length} rows`);
    ok("every out-of-band row names its cause on the row itself", outOfBand.every((t) => !!t.heightWithheld && /out of proportion|wrong structure/.test(t.heightWithheld)));
    ok("the rows group as out of proportion for the printed page", withheldItems(d).some((x) => /out of proportion/.test(x)), withheldItems(d).join(" | "));
  } else {
    ok("inside the band nothing is withheld, so the test bites only the forced case", outOfBand.length === 0 && d.traced.every((t) => t.hMm != null && t.wh != null));
  }
  console.log(`     page item: ${withheldItems(d).join(" | ") || "(none)"}`);
  console.log(`     screen note: ${withheldBrowserNote(d) ?? "(none)"}`);
}

console.log("\n  the printed sentences for the forced case:");
for (const s of withheldSentences(dOut)) console.log(`     ${s}`);
console.log(fail ? `\n${fail} FAILURE(S)` : "\nratio-nulling injection passes, both directions");
if (fail) process.exit(1);
