// dsdRuler.ts -- turns a blue endodontic ruler in the photograph into a CALIBRATION (mm per pixel, and v).
// The ruler is the "reference object" the earlier modules asked for. Two things it gives every other module:
//   (1) pxPerMmX, pxPerMmY and v   (v feeds foreshorteningFromCaliper's role: true ratio = apparent ratio * v)
//   (2) a mask of the blue object, to EXCLUDE from enamel analysis (the old "blue object, frame refused" problem)
// What it cannot do: know the ruler's true size, or which plane the ruler lies in. Both are declared inputs.
import type { Img } from "./dsdVerify";
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI;

export interface RulerSpec { lengthMm: number; widthMm: number; source: "measured-with-calipers" | "derived-from-face-on-photo"; }
export type Plane = "coronal" | "occlusal";   // coronal: ruler faces the camera like the labial surfaces; occlusal: lies flat between the teeth

export interface RulerGeom { cx: number; cy: number; lengthPx: number; widthPx: number; rollDeg: number; coverage: number; cropped: boolean; pixels: number; mask: Uint8Array; w: number; h: number; }

function hue(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn; if (dl === 0) return 0;
  let h = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; h *= 60; return h < 0 ? h + 360 : h;
}
export function blueMask(img: Img): Uint8Array {
  const { w, h, ch, d } = img, m = new Uint8Array(w * h);
  if (ch < 3) return m;
  for (let i = 0; i < w * h; i++) {
    const r = d[i * ch], g = d[i * ch + 1], b = d[i * ch + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const hh = hue(r, g, b);
    if (hh >= 170 && hh <= 230 && mx > 0 && (mx - mn) / mx > 0.35 && mx / 255 > 0.24) m[i] = 1;
  }
  return m;
}
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x])
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) out[yy * w + xx] = 1; }
  return out;
}

export function findRuler(img: Img, minPixels = 2000): { status: "OK"; geom: RulerGeom } | { status: string; reason: string } {
  const { w, h } = img, m = blueMask(img), lab = new Int32Array(w * h), stack = new Int32Array(w * h);
  let best: number[] = [], id = 0;
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || lab[s]) continue;
    id++; let sp = 0; const comp: number[] = []; stack[sp++] = s; lab[s] = id;
    while (sp) { const p = stack[--sp]; comp.push(p); const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (m[q] && !lab[q]) { lab[q] = id; stack[sp++] = q; } } }
    if (comp.length > best.length) best = comp;
  }
  if (best.length < minPixels) return { status: "NO_RULER", reason: `largest blue region is ${best.length} px, need ${minPixels}` };
  let mx = 0, my = 0, minX = w, minY = h, maxX = 0, maxY = 0;
  for (const p of best) { const x = p % w, y = (p / w) | 0; mx += x; my += y; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  mx /= best.length; my /= best.length;
  let sxx = 0, syy = 0, sxy = 0; for (const p of best) { const x = (p % w) - mx, y = ((p / w) | 0) - my; sxx += x * x; syy += y * y; sxy += x * y; }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), c = Math.cos(th), s = Math.sin(th);
  const pu = new Float64Array(best.length), pn = new Float64Array(best.length);
  best.forEach((p, i) => { const x = (p % w) - mx, y = ((p / w) | 0) - my; pu[i] = x * c + y * s; pn[i] = -x * s + y * c; });
  pu.sort(); pn.sort(); const lo = Math.floor(best.length * 0.001), hi = best.length - 1 - lo;
  const lengthPx = pu[hi] - pu[lo] + 1, widthPx = pn[hi] - pn[lo] + 1, mask = new Uint8Array(w * h); for (const p of best) mask[p] = 1;
  return { status: "OK", geom: { cx: mx, cy: my, lengthPx, widthPx, rollDeg: deg(th), coverage: best.length / (lengthPx * widthPx),
           cropped: minX <= 0 || minY <= 0 || maxX >= w - 1 || maxY >= h - 1, pixels: best.length, mask, w, h } };
}

export interface Calibration { pxPerMmX: number; pxPerMmY: number; v: number; vRel: number; vRange: [number, number]; xRel: number; yRel: number; rollDeg: number; elevationDeg?: number; plane: Plane; trust: string[]; }
export function calibrate(g: RulerGeom, spec: RulerSpec, plane: Plane, o: { pxEdgeSd?: number; toothTorqueRel?: number } = {}):
  ({ status: "OK" } & Calibration) | { status: string; reason: string } {
  if (g.cropped) return { status: "RULER_CROPPED", reason: "the ruler touches the image border, so its length or width is cut off" };
  if (g.coverage < 0.5) return { status: "RULER_NOT_SOLID", reason: `only ${(g.coverage * 100).toFixed(0)}% of the ruler's rectangle is blue: finger, lip or glare is covering it` };
  if (Math.abs(g.rollDeg) > 15) return { status: "RULER_NOT_LEVEL", reason: `ruler axis is ${g.rollDeg.toFixed(1)} deg off horizontal (limit 15): v is defined for a level ruler` };
  const sx = g.lengthPx / spec.lengthMm, sy = g.widthPx / spec.widthMm, ratio = sy / sx, trust: string[] = [];
  let v: number, elev: number | undefined;
  if (plane === "coronal") {
    if (ratio > 1.05) return { status: "RULER_SPEC_INCONSISTENT", reason: `ruler looks ${ratio.toFixed(2)}x taller than its declared proportions allow: wrong spec, or the ruler is tilted` };
    v = Math.min(ratio, 1);
  } else {
    if (ratio > 1.05) return { status: "RULER_SPEC_INCONSISTENT", reason: "ruler depth looks larger than its declared width" };
    // v = cos(elevation), so as the camera climbs toward straight-down the crown length is divided by v.
    // At ratio 0.9 the amplification is already 2.3x and the ruler's own pixel error is amplified with it.
    // That is not a number with a wide bar, it is no measurement: refuse, never warn.
    if (ratio > 0.9) { const el = deg(Math.asin(ratio)), vv = Math.cos(rad(el));
      return { status: "RULER_ILL_CONDITIONED", reason: `camera is ${el.toFixed(0)} deg above the occlusal plane, so v = ${vv.toFixed(2)} and crown length is amplified ${(1 / vv).toFixed(1)}x: shoot from lower, or use a coronal ruler` }; }
    elev = deg(Math.asin(Math.min(1, ratio))); v = Math.cos(rad(elev));
    if (ratio < 0.2) trust.push(`occlusal-plane estimate is ill-conditioned at elevation ${elev.toFixed(0)} deg`);
  }
  const e = o.pxEdgeSd ?? 1.5, relX = Math.SQRT2 * e / g.lengthPx, relY = Math.SQRT2 * e / g.widthPx, relSpec = spec.source === "measured-with-calipers" ? 0.01 : 0.04;
  const torque = o.toothTorqueRel ?? 0.03;   // labial faces are not exactly parallel to the ruler
  const vRel = Math.hypot(relX, relY, Math.SQRT2 * relSpec, torque) * (plane === "occlusal" && elev !== undefined ? 1 + Math.tan(rad(elev)) : 1);
  if (spec.source === "derived-from-face-on-photo") trust.push("ruler size taken from a photograph, not calipers: verify length and width");
  trust.push(plane === "coronal" ? "assumes the ruler faces the camera like the labial surfaces" : "assumes the ruler lies flat in the occlusal plane");
  // sx itself carries the ruler's pixel error and its declared size; v carries those again, so the y scale
  // gets both (conservative: correlated terms added in quadrature).
  const xRel = Math.hypot(relX, relSpec), yRel = Math.hypot(xRel, vRel);
  return { status: "OK", pxPerMmX: sx, pxPerMmY: sx * v, v, vRel, vRange: [v * (1 - vRel), v * (1 + vRel)], xRel, yRel, rollDeg: g.rollDeg, elevationDeg: elev, plane, trust };
}

// true ratio = apparent ratio * v, with the calibration's uncertainty carried through
export const trueRatioRange = (apparent: number, c: Calibration): [number, number] => [apparent * c.vRange[0], apparent * c.vRange[1]];

// A tooth box in pixels -> millimetres. Crown length is refused unless the gingival margin is actually visible.
export function measureTooth(box: { x0: number; x1: number; y0: number; y1: number }, c: Calibration, o: { marginVisible: boolean; perspectiveRel?: number }) {
  if (!isFinite(c.pxPerMmX) || !isFinite(c.pxPerMmY) || c.pxPerMmX <= 0 || c.pxPerMmY <= 0)
    return { status: "CALIBRATION_UNUSABLE", reason: `px/mm is ${c.pxPerMmX} x ${c.pxPerMmY}: nothing can be measured against it` } as any;
  const wPx = box.x1 - box.x0, lPx = box.y1 - box.y0;
  const given = o.perspectiveRel !== undefined, p = o.perspectiveRel ?? 0.03;   // ruler and tooth are at slightly different depths
  // the width is wPx / pxPerMmX, so its bar must carry pxPerMmX's own error (c.xRel), not only the pixel edges
  const widthMm = wPx / c.pxPerMmX, lenMm = lPx / c.pxPerMmY,
        wRel = Math.hypot(p, c.xRel, 2 / wPx), lRel = Math.hypot(p, c.yRel, 2 / lPx);
  const out: any = { status: "OK", widthMm, widthRangeMm: [widthMm * (1 - wRel), widthMm * (1 + wRel)],
                     assumptions: { perspectiveRel: p, perspectiveRelGiven: given } };
  if (!given) out.assumptions.note = `perspectiveRel defaulted to ${p}: ruler and tooth assumed within ${(p * 100).toFixed(0)}% of the same depth`;
  if (!o.marginVisible) return { ...out, crownLength: { status: "REFUSED", reason: "gingival margin is hidden (lip or gum not visible); only the visible length is known", visibleLengthMm: lenMm } };
  return { ...out, crownLength: { status: "OK", lengthMm: lenMm, rangeMm: [lenMm * (1 - lRel), lenMm * (1 + lRel)] } };
}

// ---------- self-test: projects a real-sized ruler and tooth through KNOWN geometry and checks recovery ----------
function render(w: number, h: number, cx: number, cy: number, Lpx: number, Wpx: number, rollDeg: number, edgeBorder = false): Img {
  const d = new Float32Array(w * h * 3), c = Math.cos(rad(rollDeg)), s = Math.sin(rad(rollDeg));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x - cx) * c + (y - cy) * s, n = -(x - cx) * s + (y - cy) * c, inside = Math.abs(u) <= Lpx / 2 && Math.abs(n) <= Wpx / 2 && ((x * 7 + y * 13) % 53 !== 0);
    const i = (y * w + x) * 3; if (inside) { d[i] = 40; d[i + 1] = 150; d[i + 2] = 220; } else { d[i] = 200; d[i + 1] = 170; d[i + 2] = 150; }
  }
  return { w, h, ch: 3, d };
}
export function selfTest() {
  const ok = (c: boolean, m: string) => { if (!c) throw new Error("FAIL " + m); };
  const near = (a: number, b: number, t: number, m: string) => ok(Math.abs(a - b) <= t, `${m}: ${a} vs ${b}`);
  const spec: RulerSpec = { lengthMm: 41.6, widthMm: 12.65, source: "measured-with-calipers" }, S = 18.4;
  // CORONAL: camera pitched 38 deg, yaw 0, roll 2 deg. Ruler faces camera: vertical scale = S*cos(38)
  const pitch = 38, L = spec.lengthMm * S, W = spec.widthMm * S * Math.cos(rad(pitch));
  const f = findRuler(render(900, 1200, 450, 700, L, W, 2)); ok(f.status === "OK", "ruler found");
  const g = (f as any).geom as RulerGeom; near(g.lengthPx, L, 2, "length px"); near(g.widthPx, W, 2, "width px"); near(g.rollDeg, 2, 0.3, "roll");
  const cal = calibrate(g, spec, "coronal") as any; ok(cal.status === "OK", "calibrates");
  near(cal.v, Math.cos(rad(pitch)), 0.02, "v = cos(pitch)"); near(cal.pxPerMmX, S, 0.2, "px/mm");
  // a TRUE 8.5 x 10 mm tooth in that frame
  const tw = 8.5 * S, tl = 10 * S * Math.cos(rad(pitch));
  const t = measureTooth({ x0: 100, x1: 100 + tw, y0: 100, y1: 100 + tl }, cal, { marginVisible: true });
  near(t.widthMm, 8.5, 0.15, "tooth width mm"); near(t.crownLength.lengthMm, 10, 0.25, "tooth length mm");
  const tr = trueRatioRange(tw / tl, cal); ok(tr[0] <= 0.85 && 0.85 <= tr[1], "true ratio 0.85 inside the range");
  // OCCLUSAL: ruler lies flat, camera elevation 52 deg: depth shows as W*sin(52); tooth length shows as 10*cos(52)
  const el = 52, W2 = spec.widthMm * S * Math.sin(rad(el));
  const g2 = (findRuler(render(900, 1200, 450, 700, L, W2, 0)) as any).geom, c2 = calibrate(g2, spec, "occlusal") as any;
  near(c2.v, Math.cos(rad(el)), 0.03, "occlusal v = cos(elevation)");
  const t2 = measureTooth({ x0: 0, x1: 100, y0: 0, y1: 10 * S * Math.cos(rad(el)) }, c2, { marginVisible: true }); near(t2.crownLength.lengthMm, 10, 0.4, "occlusal tooth length");
  // wrong plane assumption would give a different answer: the module makes you say which
  ok(Math.abs(c2.v - (calibrate(g2, spec, "coronal") as any).v) > 0.1, "plane declaration changes v");
  // refusals
  ok((calibrate({ ...g, cropped: true }, spec, "coronal") as any).status === "RULER_CROPPED", "cropped refused");
  ok((calibrate({ ...g, coverage: 0.3 }, spec, "coronal") as any).status === "RULER_NOT_SOLID", "covered ruler refused");
  ok((calibrate({ ...g, rollDeg: 30 }, spec, "coronal") as any).status === "RULER_NOT_LEVEL", "tilted ruler refused");
  ok((calibrate({ ...g, widthPx: g.lengthPx }, spec, "coronal") as any).status === "RULER_SPEC_INCONSISTENT", "impossible proportions refused");
  const hidden = measureTooth({ x0: 0, x1: 100, y0: 0, y1: 85 }, cal, { marginVisible: false }); ok(hidden.crownLength.status === "REFUSED" && hidden.crownLength.visibleLengthMm > 0, "lip-hidden margin: length refused");
  ok(findRuler({ w: 50, h: 50, ch: 3, d: new Float32Array(7500).fill(120) }).status === "NO_RULER", "no ruler refused");
  const derived = calibrate(g, { ...spec, source: "derived-from-face-on-photo" }, "coronal") as any; ok(derived.vRel > cal.vRel && derived.trust.some((x: string) => /calipers/.test(x)), "photo-derived size widens the range and says so");
  // REGRESSION 1: a near-straight-down occlusal ruler must refuse, not return an amplified length
  const straight = calibrate({ ...g, widthPx: spec.widthMm * S * 0.91 }, spec, "occlusal") as any;
  ok(straight.status === "RULER_ILL_CONDITIONED", `ratio 0.91 must be refused, got ${straight.status}`);
  ok((calibrate({ ...g, widthPx: spec.widthMm * S * 0.99 }, spec, "occlusal") as any).status === "RULER_ILL_CONDITIONED", "ratio 0.99 refused");
  ok((calibrate({ ...g, widthPx: spec.widthMm * S * 0.6 }, spec, "occlusal") as any).status === "OK", "a workable occlusal ruler still calibrates");
  // REGRESSION 2: the width bar must cover a wrong declared ruler size
  const bad = calibrate(g, { ...spec, lengthMm: spec.lengthMm * 1.04, widthMm: spec.widthMm * 1.04, source: "derived-from-face-on-photo" }, "coronal") as any;
  const tb = measureTooth({ x0: 0, x1: 8.5 * S, y0: 0, y1: 10 * S }, bad, { marginVisible: true });
  ok(tb.widthRangeMm[0] <= 8.5 && 8.5 <= tb.widthRangeMm[1], `width bar must cover a 4% ruler spec error, got ${tb.widthRangeMm.map((x: number) => x.toFixed(3)).join(" .. ")} for a true 8.500`);
  ok(tb.assumptions.perspectiveRelGiven === false, "an invented perspective term is declared in the output");
  ok(measureTooth({ x0: 0, x1: 100, y0: 0, y1: 100 }, { ...cal, pxPerMmY: 0 }, { marginVisible: true }).status === "CALIBRATION_UNUSABLE", "unusable px/mm refused");
  return "all passed";
}
const entry = typeof process !== "undefined" && process.argv[1] ? /dsdRuler(?:[-.][^/\\]*)?\.ts$/.test(process.argv[1]) : false;
if (entry) console.log(selfTest());
