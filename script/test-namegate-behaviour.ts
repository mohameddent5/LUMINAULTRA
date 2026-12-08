/**
 * The identity gate, behaviourally: a refused name does not become a measured tooth.
 *
 * Sections A-C of test-identity-name-gate.ts call nameGate() on hand-made spans. Section D reads autoDesign.ts as text. Neither
 * asserts what the design does with a refusal, and the source-text assertion that used to stand in for it broke the moment the
 * branch gained a second statement - a property of the text, not of the gate.
 *
 * This drives autoDesign with four synthetic boxes, one adjacent pair sharing 30% of the narrower span, and asserts on the
 * returned design: the pair is refused and each refusal names the other contour, neither refused slot carries a named row or a
 * width, and the slots on the far side are still named, so the refusal is local rather than the whole row failing.
 *
 * Run with: npm run test:namegatebehaviour
 */
import { autoDesign } from "../client/src/lib/autoDesign";

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.log(`  FAIL ${n}${extra ? `: ${extra}` : ""}`); } };

// This fixture has no photograph, so a tooth used to get a traced row from its box alone. A traced row is a measurement and now
// needs a contour and a component extent, so each box carries the mask the finder would hand over and an extent equal to the box:
// every number this suite asserts is unchanged, and the rows it reads are rows a frame could actually produce.
const fullMask = (w: number, h: number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = 232; data[i * 4 + 1] = 226; data[i * 4 + 2] = 214; data[i * 4 + 3] = 255; }
  return { data, width: w, height: h };
};
const tooth = (cx: number, bottom: number, w: number, h = 52): any => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, mw: w, full: fullMask(w, h), incisalDown: true });
// right central 11 (280-320) and right lateral 12 (308-352) share 12 px of the narrower 40 px span = 0.30, over the 0.15 tolerance
const teeth = [tooth(300, 200, 40), tooth(330, 200, 44), tooth(380, 200, 40), tooth(430, 200, 40)];
const d = autoDesign({ teeth, region: { x0: 0, y0: 0 } } as never);
if (!d) { console.log("FAIL: autoDesign refused the fixture, so nothing below could run"); process.exit(1); }

console.log("\nA. the gate refuses the colliding pair and names what each collides with");
const un = d.unresolved.map((u: any) => ({ fdi: u.fdi, code: u.code, with: u.overlapWith, share: +(u.overlapShare ?? 0).toFixed(3) }));
console.log(`  unresolved: ${JSON.stringify(un)}`);
ok("two slots refused", un.length === 2, `${un.length}`);
ok("both refusals are an overlap", un.every((u: any) => u.code === "overlap"), un.map((u: any) => u.code).join(","));
ok("each refusal names the other contour", un.some((u: any) => u.fdi === 11 && u.with === 12) && un.some((u: any) => u.fdi === 12 && u.with === 11), JSON.stringify(un));
ok("the share it reports is the measured 0.30", un.every((u: any) => u.share === 0.3), JSON.stringify(un.map((u: any) => u.share)));

console.log("\nB. a refused name carries no row and no width");
ok("neither refused fdi is in the traced rows", !d.traced.some((t: any) => t.fdi === 11 || t.fdi === 12), d.traced.map((t: any) => t.fdi).join(","));

console.log("\nC. the refusal is local: the far side is still named");
ok("21 and 22 are named", d.traced.some((t: any) => t.fdi === 21) && d.traced.some((t: any) => t.fdi === 22), d.traced.map((t: any) => t.fdi).join(","));

console.log(fail ? `\n${fail} FAILURE(S), ${pass} passed` : `\nnamegate behaviour: ${pass} assertions passed`);
process.exit(fail ? 1 : 0);
