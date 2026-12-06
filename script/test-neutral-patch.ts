import { readFileSync, existsSync } from "node:fs";
import { findNeutralPatch, applyPatch } from "../client/src/lib/neutralPatch";

let bad = 0;
const ok = (c: boolean, m: string) => {
  if (!c) {
    bad++;
    console.log("  FAIL", m);
  } else console.log("  ok  ", m);
};
const toLin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const toSrgb = (l: number) => {
  const c = Math.max(0, Math.min(1, l));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
};
/** a linear-light colour, written back through the sRGB transfer */
const px = (v: number[]) => v.map((x) => Math.round(toSrgb(x)));

type Rect = { x0: number; y0: number; x1: number; y1: number };
const W = 480;
const H = 360;
/**
 * A mouth-like synthetic frame: skin, a band of enamel, and optionally a card. Everything is built in linear light and
 * then put through the transfer, so a cast is a real per-channel gain on the scene and not a shift of encoded values.
 */
function scene(card: { rect: Rect; value: number } | null, cast: [number, number, number]): Uint8ClampedArray {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v: number[];
      if (y >= 130 && y < 240 && x >= 60 && x < 420) v = [0.62, 0.60, 0.55]; // enamel
      else if (y >= 240 && y < 300 && x >= 60 && x < 420) v = [0.28, 0.09, 0.09]; // lip
      else v = [0.34, 0.22, 0.16]; // skin
      if (card && x >= card.rect.x0 && x < card.rect.x1 && y >= card.rect.y0 && y < card.rect.y1) {
        v = [card.value, card.value, card.value];
      }
      const p = (y * W + x) * 4;
      const out = px([v[0] * cast[0], v[1] * cast[1], v[2] * cast[2]]);
      d[p] = out[0];
      d[p + 1] = out[1];
      d[p + 2] = out[2];
      d[p + 3] = 255;
    }
  }
  return d;
}
const meanIn = (d: Uint8ClampedArray, r: Rect) => {
  let cr = 0;
  let cg = 0;
  let cb = 0;
  let n = 0;
  for (let y = r.y0; y < r.y1; y++) {
    for (let x = r.x0; x < r.x1; x++) {
      const p = (y * W + x) * 4;
      cr += toLin(d[p]);
      cg += toLin(d[p + 1]);
      cb += toLin(d[p + 2]);
      n++;
    }
  }
  return [cr / n, cg / n, cb / n];
};

const CARD = { rect: { x0: 396, y0: 40, x1: 462, y1: 106 }, value: 0.18 };
const cast: [number, number, number] = [0.85, 0.95, 1.18];

console.log("neutral patch:");
{
  const d = scene(CARD, cast);
  const look = findNeutralPatch(d, W, H);
  ok(!!look.patch, `a grey card beside the teeth is found (${look.why})`);
  if (look.patch) {
    const p = look.patch;
    const cx = (p.x0 + p.x1) / 2;
    const cy = (p.y0 + p.y1) / 2;
    ok(Math.abs(cx - 429) < 24 && Math.abs(cy - 73) < 24, `the box is on the card (centre ${cx.toFixed(0)},${cy.toFixed(0)} of 429,73)`);
    ok(p.areaFrac > 0.01 && p.areaFrac < 0.1, `the box covers ${(p.areaFrac * 100).toFixed(1)} percent of the frame`);
    const before = meanIn(d, CARD.rect);
    const spreadBefore = Math.max(...before) / Math.min(...before);
    ok(spreadBefore > 1.3, `the cast really is a cast: the card's channels differ by ${spreadBefore.toFixed(2)}x before balancing`);
    applyPatch(d, p);
    const after = meanIn(d, CARD.rect);
    const spreadAfter = Math.max(...after) / Math.min(...after);
    ok(spreadAfter < 1.05, `after balancing the card's channels are equal within ${((spreadAfter - 1) * 100).toFixed(1)} percent`);
    const lumaAfter = 0.2126 * after[0] + 0.7152 * after[1] + 0.0722 * after[2];
    ok(Math.abs(lumaAfter - 0.18) < 0.03, `after balancing the card sits at ${lumaAfter.toFixed(3)} in linear light, against 0.18`);
  }
}
{
  const d = scene(null, cast);
  const look = findNeutralPatch(d, W, H);
  ok(!look.patch, `with no card in the frame nothing is claimed (${look.why})`);
}
{
  // A white card is neutral, but it is as bright as enamel, and nothing in a frame tells the two apart by brightness. The
  // module refuses it and says so; the capture instruction asks for a grey card for exactly this reason.
  const d = scene({ rect: { x0: 40, y0: 30, x1: 120, y1: 110 }, value: 0.8 }, cast);
  const look = findNeutralPatch(d, W, H);
  ok(!look.patch, `a white card is refused, because brightness cannot tell it from enamel (${look.why})`);
}
{
  // a real photograph's studio wall is neutral, large and flat, and it must never be read as a card. The size rule is
  // what refuses it: a wall fills more of the frame than any card held beside the teeth.
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const inFace = x > 150 && x < 330 && y > 60 && y < 300;
      const inTeeth = x > 190 && x < 290 && y > 170 && y < 215;
      const v = inTeeth ? [0.60, 0.58, 0.54] : inFace ? [0.33, 0.21, 0.16] : [0.24, 0.24, 0.245];
      const out = px(v);
      d[p] = out[0];
      d[p + 1] = out[1];
      d[p + 2] = out[2];
      d[p + 3] = 255;
    }
  }
  const look = findNeutralPatch(d, W, H);
  ok(!look.patch, `a neutral studio wall behind the subject is not read as a card (${look.why})`);
}
{
  // the other false positive worth guarding: a bright page, which is the brightest and most neutral thing in its own
  // frame. It must not fire, and it is why the size floor is not lowered to reach small patches.
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const text = y % 40 < 8 && x > 40 && x < W - 40 && (x * 7 + y * 3) % 23 > 6;
      const out = px(text ? [0.05, 0.05, 0.05] : [0.86, 0.86, 0.86]);
      d[p] = out[0];
      d[p + 1] = out[1];
      d[p + 2] = out[2];
      d[p + 3] = 255;
    }
  }
  const look = findNeutralPatch(d, W, H);
  ok(!look.patch, `a bright page of text is not read as a card (${look.why})`);
}
{
  // the negative that matters: the frames the product is pinned to carry no reference, so the patch path must claim
  // nothing on them. A false positive here would silently re-balance a frame whose numbers are pinned.
  const dirs = [process.env.LUMINA_REAL_FRAMES ?? "/tmp/frames2", "/tmp/frames"];
  const names = ["Jg004_full", "Jg005_full", "image-d62e4737", "image-3433615a"];
  let checked = 0;
  for (const name of names) {
    const hit = dirs.map((d) => `${d}/${name}`).find((p) => existsSync(`${p}.json`) && existsSync(`${p}.rgba`));
    if (!hit) continue;
    const meta = JSON.parse(readFileSync(`${hit}.json`, "utf8")) as { w: number; h: number };
    const d = new Uint8ClampedArray(readFileSync(`${hit}.rgba`));
    const look = findNeutralPatch(d, meta.w, meta.h);
    checked++;
    ok(!look.patch, `${name} carries no reference and none is claimed (${look.why})`);
  }
  if (!checked) console.log("  ..   no target frame dumps to check the negative on");
}
if (bad) {
  console.log(`neutral patch: ${bad} FAILED`);
  process.exit(1);
}
console.log("neutral patch: all checks passed");
