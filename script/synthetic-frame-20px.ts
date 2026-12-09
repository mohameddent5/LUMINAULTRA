/**
 * The drawn frame, at 20.00 px per mm, and its geometry. Shared by the fixture that asserts the detector's refusal of it
 * and by the measurement script that reports the seven the app would draw against the drawn contacts, so the two cannot
 * drift apart: both render the same pixels from the same code.
 *
 * Six anterior teeth marked in his convention, at widths and a scale that appear on none of the photographs: 1400 by 700
 * at exactly 20.00 px/mm, six crowns 10.00 mm tall, mesiodistal widths 7.8, 6.8, 8.5, 8.5, 6.8, 7.8 mm, contacts at 250,
 * 406, 542, 712, 882, 1018, 1174. It is not a photograph and it does not pretend to be one: it exercises the pixel path
 * and the scale arithmetic, not the detector's behaviour on real enamel.
 */
import { deflateSync } from "node:zlib";

export const W = 1400;
export const H = 700;
export const PX_PER_MM = 20;
export const CROWN_MM = 10;
export const WIDTHS_MM = [7.8, 6.8, 8.5, 8.5, 6.8, 7.8];
export const CAL_POSITION = 3; // the caliper tooth: a central incisor
export const CAL_MM = 8.5;
const Y_GUM = 300;
const Y_INCISAL = 300 + CROWN_MM * PX_PER_MM; // 500

export const bounds: number[] = [250];
for (const w of WIDTHS_MM) bounds.push(bounds[bounds.length - 1] + Math.round(w * PX_PER_MM));

// A deterministic stand-in for sensor noise: the same frame every run, no Math.random.
function jitter(i: number, amp: number): number {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return (x - Math.floor(x) - 0.5) * 2 * amp;
}

export function render(): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4);
  const put = (x: number, y: number, r: number, g: number, b: number) => {
    const i = (y * W + x) * 4;
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
    px[i + 3] = 255;
  };
  // dark retracted surround, pink gingiva above and below, both saturated so the enamel gate has contrast to find
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (y < Y_GUM) {
        const v = jitter(y * W + x, 5);
        put(x, y, 196 + v, 116 + v, 124 + v);
      } else if (y > Y_INCISAL) {
        const v = jitter(y * W + x, 5);
        put(x, y, 150 + v, 80 + v, 92 + v);
      } else {
        put(x, y, 30, 20, 22);
      }
    }
  }
  // the six crowns: a vertical gradient, darker toward the edges (convex) and toward the gum
  for (let t = 0; t < 6; t++) {
    const x0 = bounds[t];
    const x1 = bounds[t + 1];
    for (let x = x0; x < x1; x++) {
      const u = (x - x0) / Math.max(1, x1 - x0 - 1);
      const base = 224 - 14 * Math.abs(u - 0.5) * 2;
      for (let y = Y_GUM; y < Y_INCISAL; y++) {
        const g = (y - Y_GUM) / Math.max(1, Y_INCISAL - Y_GUM - 1);
        const v = base - 16 * g + jitter(y * W + x, 4);
        put(x, y, v, v * 0.975, v * 0.95);
      }
    }
  }
  // interproximal shadows: 9 px of dark column centred on every internal contact
  for (let b = 1; b < bounds.length - 1; b++) {
    const c = bounds[b];
    for (let x = c - 4; x <= c + 4; x++) {
      for (let y = Y_GUM + 6; y < Y_INCISAL - 2; y++) put(x, y, 120, 110, 105);
    }
    for (let x = c - 2; x <= c + 2; x++) {
      for (let y = Y_GUM + 10; y < Y_INCISAL - 6; y++) put(x, y, 92, 84, 80);
    }
  }
  // rounded incisal edge: a shallow arc of gingiva off the bottom of each crown
  for (let t = 0; t < 6; t++) {
    const x0 = bounds[t];
    const x1 = bounds[t + 1];
    for (let x = x0; x < x1; x++) {
      const u = (x - x0) / Math.max(1, x1 - x0 - 1);
      const drop = Math.round(6 * Math.abs(u - 0.5) * 2);
      for (let y = Y_INCISAL - drop; y <= Y_INCISAL + 2; y++) put(x, y, 150, 80, 92);
    }
  }
  // A soft edge, the way a lens gives one: the detector samples on a 4 px grid, and a hard step lets that grid place a
  // contact three cells off its drawn centre. Separable [1,2,1]/4 twice, which is close to a 0.8 px gaussian.
  let cur = px;
  for (let pass = 0; pass < 2; pass++) {
    const tmp = new Uint8ClampedArray(cur.length);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) {
          const l = x > 0 ? cur[i - 4 + c] : cur[i + c];
          const r = x < W - 1 ? cur[i + 4 + c] : cur[i + c];
          tmp[i + c] = (l + 2 * cur[i + c] + r) / 4;
        }
        tmp[i + 3] = 255;
      }
    }
    const out = new Uint8ClampedArray(cur.length);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const up = y > 0 ? i - W * 4 : i;
        const dn = y < H - 1 ? i + W * 4 : i;
        for (let c = 0; c < 3; c++) out[i + c] = (tmp[up + c] + 2 * tmp[i + c] + tmp[dn + c]) / 4;
        out[i + 3] = 255;
      }
    }
    cur = out;
  }
  return cur;
}

export function png(px: Uint8ClampedArray): Buffer {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const o = y * (W * 3 + 1) + 1 + x * 3;
      raw[o] = px[i];
      raw[o + 1] = px[i + 1];
      raw[o + 2] = px[i + 2];
    }
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crcTable: number[] = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([len, body, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

