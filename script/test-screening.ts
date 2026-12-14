/** Screening measurements on synthetic landmarks. Run with `npm run test:screen`. Behaviour pins only. */
import { summarizeFrames } from "../client/src/lib/frameStats";
import { screen, measureLines, reportGumFindings, restDisplay } from "../client/src/lib/screening";
import { autoDesign, maskContour } from "../client/src/lib/autoDesign";
import { getCleanCrown } from "../client/src/lib/designDraw";
import { gingivalTop } from "../client/src/lib/gingival";
import { consensus } from "../client/src/lib/consensus";
import { designSvg } from "../client/src/lib/designExport";
let failed = 0;
const check = (n: string, ok: boolean, detail = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${detail ? ` :: ${detail}` : ""}`); if (!ok) failed++; };
// Fixture note (structural tooth identity, commit 544895f): every tooth below defaults to
// w = 40, so these synthetic rows are six teeth of identical width. That is not anatomy and
// no identity rule can read a central pair out of it: identifyAnterior requires a narrower
// tooth outside the pair and on an all-equal row there is none, so it refuses and screening
// withholds the midline (client/src/lib/screening.ts line 287). The "level symmetric case"
// checks at the top of this file fail for that reason. They also fail on appjet before the
// structural rule existed, verified by restoring the original toothIdentity.ts and re-running
// this suite: same single failure, same crash. A red check here means the fixture is
// unrealistic, not that the rule is broken. Do not loosen a constant to make it green; if this
// suite should cover identity, give the fixture real widths (central > lateral > canine is not
// the shape either: a canine is the widest anterior at the gum, so use measured mask widths).
const tooth = (cx: number, bottom: number, w = 40, h = 52): any => ({ cx, cy: bottom - h / 2, bx: cx - w / 2, by: bottom - h, bw: w, bh: h, incisalDown: true });
const row = (shift = 0, slopeDeg = 0): any[] => [-125, -85, -45, 0, 45, 85, 125].map((x, i) => { void i; return tooth(300 + x + (x > 0 ? 0 : 0) + shift, 200 + Math.tan((slopeDeg * Math.PI) / 180) * x); });
// 6 teeth with the gap at x=300: centres at 255,... build explicit
const teeth = (slope = 0, shift = 0): any[] => [-130, -86, -43, 43, 86, 130].map((x) => tooth(300 + x + shift, 200 + Math.tan((slope * Math.PI) / 180) * x));
const region = { x0: 0, y0: 0 };
const face = (rollDeg = 0, midX = 300): any => ({ ipl: [{ x: 100, y: 100 }, { x: 500, y: 100 + 400 * Math.tan((rollDeg * Math.PI) / 180) }], mid: [{ x: midX, y: 50 }, { x: midX, y: 400 }], com: [{ x: 200, y: 200 }, { x: 400, y: 200 + 200 * Math.tan((rollDeg * Math.PI) / 180) }] });
const get = (a: any[], id: string) => a.find((x) => x.id === id);
void row;
{
  check("default clean outline uses traced boundaries, not ideal crown shapes", getCleanCrown() === false);
  const w = 50, h = 70, data = new Uint8ClampedArray(w * h * 4);
  const poly = [{ x: 22, y: 5 }, { x: 34, y: 20 }, { x: 32, y: 52 }, { x: 25, y: 64 }, { x: 12, y: 50 }, { x: 15, y: 18 }];
  const inside = (x: number, y: number) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit; } return hit; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x + 0.5, y + 0.5)) data[(y * w + x) * 4 + 3] = 255;
  const outline = maskContour({ data, width: w, height: h }, 100, 200);
  check("Moore trace returns a closed boundary for a tapered, off-centre canine mask", !!outline && outline.length > 20);
  if (outline) {
    const top = outline.filter((p) => p.y < 220), bottom = outline.filter((p) => p.y > 250);
    const span = (ps: {x:number;y:number}[]) => Math.max(...ps.map(p=>p.x)) - Math.min(...ps.map(p=>p.x));
    check("canine trace keeps the asymmetric taper instead of replacing it with a template", span(top) < span(bottom) && outline.some(p => p.x > 130) && outline.some(p => p.x < 120));
    const shifted = maskContour({ data, width: w, height: h }, 107, 211);
    check("boundary coordinates preserve independent x/y image offsets", !!shifted && shifted.length === outline.length && shifted.every((p, i) => Math.abs(p.x - outline[i].x - 7) < 1e-6 && Math.abs(p.y - outline[i].y - 11) < 1e-6));
  }
}
{
  const a = screen({ face: face(), teeth: teeth(), region });
  check("level symmetric case: eye line ok", get(a, "eye-line").level === "ok");
  // Known red on this fixture, and red on appjet too: the row above is six equal-width teeth,
  // so identity correctly refuses it. See the fixture note at the top of this file.
  check("level symmetric case: midline is measured from the accepted central pair", !!get(a, "midline") && get(a, "midline").level === "ok");
  check("level symmetric case: incisal plane ok", get(a, "incisal-plane").level === "ok");
  check("level symmetric case: asymmetry ok", get(a, "incisal-asym").level === "ok");
  const subPixel = [tooth(170, 200), tooth(212, 200.4), tooth(255, 200), tooth(345, 200), tooth(388, 200), tooth(430, 200)];
  const subPixelAsym = get(screen({ face: face(), teeth: subPixel, region }), "incisal-asym");
  check("sub-pixel central edge difference is reported below resolution, not as 0.0%", /below image resolution/.test(subPixelAsym.value) && !!subPixelAsym.unreliable && !/0\.0%/.test(subPixelAsym.value));
}
{
  const a = screen({ face: face(6), teeth: teeth(6), region });
  check("6 degree roll flagged on the eye line", get(a, "eye-line").level === "check");
  check("teeth rolled with the head: plane cant vs eye line stays ok", get(a, "incisal-plane").level === "ok");
}
{
  const a = screen({ face: face(), teeth: teeth(5), region });
  const p = get(a, "incisal-plane");
  check("incisal plane 5 degrees off the eye line is flagged", p.level === "check" && /patient's left side lower/.test(p.value));
}
{
  const a = screen({ face: face(), teeth: teeth(0, 14), region });
  const m = get(a, "midline");
  check("dental midline shifted about a third of a central width is flagged", m.level !== "ok" && /patient's left/.test(m.value));
  const b = screen({ face: face(0, 314), teeth: teeth(0, 14), region });
  check("coincident midlines are ok", get(b, "midline").level === "ok");
}
{
  const a = screen({ face: null, teeth: teeth(), region });
  check("no face: facial references reported as n/a, no midline or eye line", get(a, "no-face") && !get(a, "midline") && !get(a, "eye-line"));
  check("no face: incisal plane is against the image horizontal", /image horizontal/.test(get(a, "incisal-plane").label));
}
{
  const a = screen({ face: face(), teeth: [-130, -86, -43, 43, 86].map((x) => tooth(300 + x, 200)), region });
  check("only 2 teeth on one side: central edge explicitly unreliable and incisal plane retained", !!get(a, "incisal-asym") && !!get(a, "incisal-asym").unreliable && !!get(a, "incisal-plane"));
}
{
  const L: any = { ipl: [{ x: 0, y: 0 }, { x: 100, y: 0 }], mid: [{ x: 50, y: -50 }, { x: 50, y: 50 }], dmid: [{ x: 60, y: -10 }, { x: 60, y: 10 }], cw: 20 };
  const a = get(measureLines(L), "midline");
  check("midline: 10 px at central width 20 px is 50%, no mm without calibration", /50% of central width toward/.test(a.value) && !/\d mm/.test(a.value) && a.level === "check");
  const b = get(measureLines({ ...L, pxPerMm: 2 }), "midline");
  check("calibrated: 10 px at 2 px/mm is 5 mm (50% of central width)", /^5 mm \(50% of central width\)/.test(b.value));
  check("a dragged eye line changes the angle", get(measureLines({ ...L, ipl: [{ x: 0, y: 0 }, { x: 100, y: 10 }] }), "eye-line").value === "5.7°");
}
{
  const L: any = { ipl: [{ x: 0, y: 0 }, { x: 100, y: 0 }], mid: [{ x: 50, y: -50 }, { x: 50, y: 50 }], dmid: [{ x: 60, y: -10 }, { x: 60, y: 10 }], cw: 20, irisPx: 24.4 };
  const a = measureLines(L);
  check("no calibration: midline reports percent of central width, no mm from the iris", /50% of central width/.test(get(a, "midline").value) && !/\d mm/.test(get(a, "midline").value));
  check("no calibration: no iris scale cross-check row (mm come only from caliper calibration)", !get(a, "scale-check"));
  const b = measureLines({ ...L, cw: 60 });
  check("implausible tooth box: still no mm, no scale row", !/\d mm/.test(get(b, "midline").value) && !get(b, "scale-check"));
  const c = measureLines({ ...L, marks: { glabella: { x: 50, y: -40 }, subnasale: { x: 70, y: 0 }, stomion: { x: 70, y: 30 }, menton: { x: 50, y: 50 }, upperLip: { x: 60, y: 28 } }, ctop: 25 });
  check("two facial midline estimates disagreeing: midline is marked not reliable", !!get(c, "midline").unreliable && !!get(c, "midline-angle").unreliable);
  const d = measureLines({ ...L, marks: { glabella: { x: 50, y: -40 }, subnasale: { x: 50, y: 0 }, stomion: { x: 50, y: 30 }, menton: { x: 50, y: 50 }, upperLip: { x: 50, y: 28 } }, ctop: 25 });
  check("agreeing estimates: midline not marked", !get(d, "midline").unreliable);
  const boxOnly = measureLines({ ...L, marks: { glabella: { x: 50, y: -40 }, subnasale: { x: 50, y: 0 }, stomion: { x: 50, y: 30 }, menton: { x: 50, y: 50 }, upperLip: { x: 50, y: 20 } }, ctop: 12 });
  check("raw box-top gum estimate is explicitly labeled as a proxy", /box top/.test(get(boxOnly, "gum-show").label) && /not a detected gingival margin/i.test(get(boxOnly, "gum-show").note));
  const withheld = reportGumFindings(boxOnly);
  check("report abstains from gum-show when no detected margin is supplied", !get(withheld, "gum-show") && !!get(withheld, "gum-box") && /not a margin/.test(get(withheld, "gum-box").label));
  const detected = { id: "gum-show", label: "detected margin", value: "0.8 mm", level: "ok" as const, note: "synthetic detector result" };
  const reported = reportGumFindings(boxOnly, detected);
  check("report uses detected margin for gum-show and keeps box-top only as a proxy row", get(reported, "gum-show") === detected && !!get(reported, "gum-box"));
  const pixels = new Uint8ClampedArray(20 * 80 * 4);
  for (let y = 0; y < 80; y++) for (let x = 0; x < 20; x++) { const i = (y * 20 + x) * 4; if (y < 40) { pixels[i] = 255; pixels[i + 1] = 0; pixels[i + 2] = 0; } else { pixels[i] = 245; pixels[i + 1] = 240; pixels[i + 2] = 220; } pixels[i + 3] = 255; }
  const mockCanvas: any = { width: 20, height: 80, getContext: () => ({ getImageData: (x:number,y:number,w:number,h:number) => { const data = new Uint8ClampedArray(w*h*4); for (let yy=0; yy<h; yy++) for (let xx=0; xx<w; xx++) { const from=((y+yy)*20+x+xx)*4,to=(yy*w+xx)*4; data.set(pixels.slice(from,from+4),to); } return {data}; } }) };
  check("synthetic gum-tooth color step is found, but a flat profile is refused", gingivalTop(mockCanvas, 0, 20, 15, 50) !== null && gingivalTop({ ...mockCanvas, getContext: () => ({ getImageData: (x:number,y:number,w:number,h:number) => { const q=mockCanvas.getContext().getImageData(x,y,w,h); for(let i=0;i<q.data.length;i+=4){q.data[i]=245;q.data[i+1]=240;q.data[i+2]=220;} return q; } }) }, 0, 20, 15, 50) === null);
}
{
  const mk = (e: number): any => ({ eyeDeg: e, comDeg: 0.5, midPct: 1, irisRel: 0.02 });
  const fr = summarizeFrames([0.1, -0.2, 0.0, 0.2, -0.1, 0.1, 25, 0.0, -0.1, 0.2].map(mk));
  check("frame consensus: one 25 degree spike frame does not move the median or the spread", !!fr && Math.abs(fr.eye.med) < 0.15 && fr.eye.sd < 0.5);
  check("frame consensus: fewer than 5 frames gives no statistics", summarizeFrames([mk(0), mk(1)]) === null);
  const steady8 = Array.from({ length: 8 }, () => ({ ...mk(0), conf: 1 }));
  const moving9 = Array.from({ length: 9 }, (_, k) => ({ ...mk(1.1 + 0.1 * (k % 3)), conf: 0.05 }));
  const mixed = [...steady8, ...moving9];
  const unweighted = summarizeFrames(mixed.map(({ conf, ...rest }) => rest))!;
  check("frame consensus: plain median follows the moving majority", Math.abs(unweighted.eye.med - 1.1) < 1e-9);
  const weighted = summarizeFrames(mixed)!;
  check("frame consensus: measured confidence weighting keeps the steady frames' reading", Math.abs(weighted.eye.med - 0) < 1e-9);
  check("frame consensus: weighted spread is tighter than the plain one", weighted.eye.sd < unweighted.eye.sd);
}
{
  const xs = [-130, -86, -43, 43, 86, 130];
  const mkT = (ys: number[]): any[] => xs.map((x, i) => tooth(300 + x, ys[i]));
  const lipAt = (x: number) => 230 - 14 * Math.pow((x - 300) / 140, 2);
  const f: any = { ...face(), lowerLip: [-170, -130, -86, -43, 0, 43, 86, 130, 170].map((x) => ({ x: 300 + x, y: lipAt(300 + x) })), mouthInner: [{ x: 130, y: 220 }, { x: 470, y: 220 }] };
  const cls = (ys: number[]) => get(screen({ face: f, teeth: mkT(ys), region }), "smile-arc")?.value || "";
  check("smile arc: edges curved like the lip is consonant", /^consonant/.test(cls([190, 196, 200, 200, 196, 190])));
  check("smile arc: straight edges is flat", /^flat/.test(cls([200, 200, 200, 200, 200, 200])));
  check("smile arc: centrals higher than canines is reverse", /^reverse/.test(cls([205, 200, 190, 190, 200, 205])));
  check("buccal corridor row is informational (ok)", get(screen({ face: f, teeth: mkT([190, 196, 200, 200, 196, 190]), region }), "buccal")?.level === "ok");
  check("no lip points: no smile arc row", !get(screen({ face: face(), teeth: teeth(), region }), "smile-arc"));
  // M4 residual: a smooth parabola has a near-zero quadratic residual; a zigzag edge row has a large one
  const resid = (ys: number[]) => { const m = cls(ys).match(/residual ([0-9.]+)%/); return m ? parseFloat(m[1]) : NaN; };
  check("smile arc: smooth parabola residual under 1%", resid([190, 196, 200, 200, 196, 190]) < 1);
  check("smile arc: zigzag edges residual above 5%", resid([190, 210, 185, 215, 188, 205]) > 5);
}
{
  const inp: any = { face: face(), teeth: teeth(), region };
  const d = autoDesign(inp)!;
  const wid = (n: string) => d.teeth.filter((t) => t.name.startsWith(n)).map((t) => t.wMm);
  check("design: left and right widths are identical (symmetric by construction)", ["Central", "Lateral", "Canine"].every((n) => Math.abs(wid(n)[0] - wid(n)[1]) < 1e-6));
  check("design: central height gives W/H 0.78", Math.abs(d.teeth.find((t) => t.name === "Central R")!.wh - 0.78) < 0.01);
  check("design: centrals and canines share the zenith level, laterals are lower on the screen (more incisal)", (() => { const z = (n: string) => d.teeth.find((t) => t.name === n)!.zenith.y; return Math.abs(z("Central R") - z("Canine R")) < 1 && z("Lateral R") > z("Central R"); })());
  const svg = designSvg(d, d.mmPerPx, d.scaleTag);
  check("svg export has the outlines, the gum line and a 10 mm scale bar", (svg.match(/<path/g) || []).length >= 7 && /10 mm/.test(svg));
}
{
  const f: any = { ...face(), irisPx: 40, marks: { glabella: { x: 300, y: 60 }, subnasale: { x: 300, y: 150 }, stomion: { x: 300, y: 190 }, menton: { x: 300, y: 330 }, upperLip: { x: 300, y: 180 } } };
  const r0 = restDisplay({ face: f, teeth: teeth(), region })!; // central bottoms at y=200, lip edge y=180, no calibration
  check("rest display: without calibration, 20 px in pixels and no mm", !!r0 && r0.mm === null && r0.px === 20 && /px/.test(r0.text));
  const r = restDisplay({ face: f, teeth: teeth(), region }, 40 / 12.2)!; // calibrated at 40 px per 12.2 mm
  check("rest display: calibrated, 20 px is about 6.1 mm", !!r && r.mm !== null && Math.abs(r.mm - 6.1) < 0.1);
  check("rest display: no calibration and no iris still gives px, never mm", restDisplay({ face: { ...f, irisPx: undefined }, teeth: teeth(), region })!.mm === null);
  const lips = (gapIris: number): any => ({ ...f, lowerLip: [0, 1, 2, 3, 4].map(() => ({ x: 0, y: 0 })).concat([{ x: 300, y: 180 + gapIris * 40 }]) });
  const rc = restDisplay({ face: lips(0.05), teeth: [], region })!;
  check("rest display: closed lips and no teeth says no incisor visible, 0 mm", rc.mm === 0 && /closed/.test(rc.text));
  const ro = restDisplay({ face: lips(0.6), teeth: [], region })!;
  check("rest display: open lips and no teeth found is not measurable, never 0", ro.mm === null);
  const deep: any = { ...f, lowerLip: [0, 1, 2, 3, 4].map(() => ({ x: 0, y: 0 })).concat([{ x: 300, y: 190 }]) }; // lip opening 10 px, box edge 20 px below the upper lip
  const rd = restDisplay({ face: deep, teeth: teeth(), region })!;
  check("rest display: box edge below the lower lip is not measured and names the lip opening as the upper bound", rd.mm === null && /at most the lip opening/.test(rd.text));
  check("rest display: no face gives nothing", restDisplay({ face: null, teeth: teeth(), region }) === null);
}
{
  // observed on 9 runs of one held-out smiling selfie (the original and 8 re-encoded, nudged copies); see docs/open-items.md
  const R = (nUp: number, midMm: number | null, gumMm: number | null, arc: string | null, flagged = false) => ({ nUp, midMm, gumMm, arc, flagged });
  const runs = [R(6, 0.9, 4.2, "consonant", true), R(6, 0.5, 3.5, "consonant", true), R(6, 0.2, 4.1, "consonant", true), R(6, 0.7, 3.4, "consonant"), R(6, 0.9, 4.6, "consonant", true), R(7, null, 4.0, "consonant", true), R(6, 0.4, 4.0, "consonant", true), R(6, 0.3, 4.3, "consonant"), R(7, null, 4.4, "consonant", true)];
  const c = consensus(runs)!;
  check("consensus: tooth count is the majority count (6 of 9), the two 7-tooth frames are dropped", c.count!.mode === 6 && c.count!.agree === 7 && c.nUsed === 7);
  check("consensus: midline median over the kept frames is about 0.5 mm", !!c.mid && Math.abs(c.mid.med - 0.5) < 0.05);
  check("consensus: an 8.3 mm spike frame with 7 teeth does not move the midline", Math.abs(consensus([...runs, R(7, 8.3, 4.4, "flat")])!.mid!.med - c.mid!.med) < 1e-9);
  check("consensus: a 3 to 3 tie on tooth count gives no count and no numbers", (() => { const t2 = consensus([R(6, 1, 4, "a"), R(6, 1, 4, "a"), R(6, 1, 4, "a"), R(7, 1, 4, "a"), R(7, 1, 4, "a"), R(7, 1, 4, "a")])!; return t2.count === null && t2.mid === null; })());
  check("consensus: fewer than 3 frames gives nothing", consensus(runs.slice(0, 2)) === null);
  const W = (midMm: number, conf: number) => ({ nUp: 6, midMm, gumMm: 4, arc: "consonant", flagged: false, conf });
  const wc = consensus([W(0.2, 1), W(0.3, 1), W(4.0, 0.1), W(4.1, 0.1), W(4.2, 0.1)])!;
  check("consensus: quality-weighted median follows the sharp frames, not the blurry majority", !!wc.mid && Math.abs(wc.mid.med - 0.3) < 1e-9);
  const uc = consensus([W(0.2, 1), W(0.3, 1), W(4.0, 0.1), W(4.1, 0.1), W(4.2, 0.1)].map(({ conf, ...rest }) => rest))!;
  check("consensus: without weights the same frames give the plain median", !!uc.mid && Math.abs(uc.mid.med - 4.0) < 1e-9);
  check("consensus: a single missing weight falls back to the plain median", (() => { const m = consensus([W(0.2, 1), W(0.3, 1), { nUp: 6, midMm: 4.0, gumMm: 4, arc: "consonant", flagged: false }, W(4.1, 0.1), W(4.2, 0.1)])!; return !!m.mid && Math.abs(m.mid.med - 4.0) < 1e-9; })());
}
{
  // M11.2: past 10 deg yaw/pitch, pose-sensitive numbers are withheld
  const P = (yawDeg: number, pitchDeg = 0): any => ({ ...face(), pose: { yawDeg, pitchDeg, rollDeg: 0, reliability: 0.8, measurementGrade: Math.abs(yawDeg) <= 10 && Math.abs(pitchDeg) <= 10 } });
  const a = screen({ face: P(15), teeth: teeth(0, 14), region });
  const m = get(a, "midline");
  check("yaw 15: midline withheld with a reason and no num", !!m.unreliable && m.num === undefined && /square-on/.test(m.unreliable));
  check("yaw 15: eye line (roll) is not withheld", !get(a, "eye-line").unreliable);
  const b = screen({ face: P(0, 12), teeth: teeth(), region });
  check("pitch 12: incisal plane withheld", !!get(b, "incisal-plane").unreliable);
  const c = screen({ face: P(8), teeth: teeth(0, 14), region });
  check("yaw 8: midline still reported", !get(c, "midline").unreliable);
}
// M8.2 (partial): hardware inside the tooth masks marks the incisal-edge rows unreliable
{
  const px = (fn: (x: number, y: number) => [number, number, number], w = 60, h = 80): any => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = fn(x, y); const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
    return { data, width: w, height: h };
  };
  const smooth = px((x, y) => [225 + (x % 5), 222, 215 + (y % 4)]);
  const checker = px((x, y) => (((x >> 1) + (y >> 1)) % 2 ? [250, 250, 250] : [20, 20, 20]));
  const rowWith = (own: any) => teeth().map((t) => ({ ...t, own }));
  const clean = screen({ face: face(), teeth: rowWith(smooth), region });
  check("no hardware: no appliance row, incisal plane stays reliable", !get(clean, "appliance") && !get(clean, "incisal-plane").unreliable);
  const hw = screen({ face: face(), teeth: rowWith(checker), region });
  const ap = get(hw, "appliance");
  check("hardware row is raised on an edge-heavy row", !!ap && ap.level === "note" && /unreliable/.test(ap.note));
  check("hardware marks the incisal plane unreliable", /appliance hardware/.test(get(hw, "incisal-plane").unreliable || ""));
  check("hardware leaves the eye line and midline alone", !get(hw, "eye-line").unreliable && !get(hw, "midline").unreliable);
  check("hardware does not change the measured value", get(hw, "incisal-plane").value === get(clean, "incisal-plane").value);
}
// A6.3: frames of different capture types are never pooled
{
  const fr = (cap: string | undefined, mid: number): any => ({ nUp: 6, midMm: mid, gumMm: 1, arc: "consonant", flagged: false, cap });
  const mixed = consensus([fr("posed", 1), fr("posed", 1.2), fr("posed", 0.9), fr("relaxed", 7), fr("relaxed", 8)]);
  check("mixed capture types: only the majority type is pooled", !!mixed && mixed.nTotal === 5 && mixed.nUsed === 3 && !!mixed.mid && mixed.mid.med < 2);
  check("all one type: nothing dropped", consensus([fr("posed", 1), fr("posed", 1), fr("posed", 1)])?.nUsed === 3);
  check("no type recorded: frames still pool as before", consensus([fr(undefined, 1), fr(undefined, 1), fr(undefined, 1)])?.nUsed === 3);
}

{
  // Incisal edge fit: a straight row is exactly a quadratic, so every edge is inside the read's own error.
  const a = screen({ face: null, teeth: teeth(), region });
  const r = get(a, "incisal-edge-fit");
  check("incisal edge fit: all six anterior edges are reported consistently", !!r && /6 of 6/.test(r.value) && r.level === "ok", r && r.value);
  check("incisal edge fit: the row says the edges came from boxes, not masks", !!r && /no mask|none was kept/i.test(r.note));
}
{
  // One edge 25% of a central width lower than the rest: the row must name it and raise the level.
  const t = teeth();
  t[3] = tooth(t[3].cx, 200 + 40 * 0.25);
  const r = get(screen({ face: null, teeth: t, region }), "incisal-edge-fit");
  check("incisal edge fit: a step is named by its place in the row", !!r && /4th tooth from the left/.test(r.value), r && r.value);
  check("incisal edge fit: a step over the threshold is a note", !!r && r.level === "note");
  check("incisal edge fit: a lower edge reads as lower in the photo", !!r && /lower in the photo/.test(r.value));
}
{
  // A tooth whose own mask stops above its box bottom: the mask edge is the one used.
  const t = teeth();
  const w = 40, h = 52;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h - 12; y++) for (let x = 0; x < w; x++) data[(y * w + x) * 4 + 3] = 255; // mask stops 12 px above the box bottom
  t[0] = { ...tooth(t[0].cx, 200, w, h), own: { data, width: w, height: h } };
  const r = get(screen({ face: null, teeth: t, region }), "incisal-edge-fit");
  check("incisal edge fit: a tooth's own mask bottom is used when it exists", !!r && /used here/.test(r.note), r && r.note.slice(0, 80));
  check("incisal edge fit: the mask bottom moves that edge's deviation", !!r && !/6 of 6/.test(r.value), r && r.value);
}
check("fewer than 4 teeth: no dental values", !!get(screen({ face: null, teeth: teeth().slice(0, 3), region }), "no-teeth"));
console.log(failed ? `screening: ${failed} FAILED` : "screening: all checks passed");
process.exit(failed ? 1 : 0);
