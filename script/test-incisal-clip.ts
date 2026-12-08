// The incisal clip: a mask that runs onto the lip must lose the lip, and a mask that does not must be left alone. Both directions,
// because a clip that eats enamel is worse than the lip lobe it removes.
import { clipIncisalLip, tightMask, maskContour, LIP_STEP, LIP_RUN_PX } from "../client/src/lib/autoDesign";

let pass = 0, fail = 0;
const ok = (n: string, c: boolean, extra = "") => { if (c) { pass++; console.log("ok   " + n); } else { fail++; console.log("FAIL " + n + (extra ? " :: " + extra : "")); } };

const ENAMEL = [232, 226, 214], LIP = [233, 96, 83];
type Mask = { data: Uint8ClampedArray; width: number; height: number };
/** A mask: rows 0..toothRows-1 enamel, then lipRows of lip, all with alpha 255. */
const build = (w: number, h: number, toothRows: number, lipRows: number, lipCols = w, enamel = ENAMEL, lip = LIP): Mask => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x, on = y < toothRows || (y >= toothRows && y < toothRows + lipRows && x < lipCols);
    data[k * 4] = y < toothRows ? enamel[0] : lip[0];
    data[k * 4 + 1] = y < toothRows ? enamel[1] : lip[1];
    data[k * 4 + 2] = y < toothRows ? enamel[2] : lip[2];
    data[k * 4 + 3] = on ? 255 : 0;
  }
  return { data, width: w, height: h };
};
const bottomOf = (m: Mask) => { const p = maskContour(m, 0, 0); return p ? Math.max(...p.map((q) => q.y)) : NaN; };
const alphaAt = (m: Mask, x: number, y: number) => m.data[(y * m.width + x) * 4 + 3];

const tooth = build(20, 30, 20, 0);
ok("a mask with no lip is left alone", JSON.stringify(Array.from(clipIncisalLip(tooth).data)) === JSON.stringify(Array.from(tooth.data)));

const lobe = build(20, 30, 20, 10);
ok(`a lobe ${LIP_STEP} above the tooth's own level is cleared where it reaches the mask's bottom`, alphaAt(clipIncisalLip(lobe), 10, 25) === 0 && alphaAt(clipIncisalLip(lobe), 10, 19) === 255);
ok("and the traced outline stops at the incisal edge, not on the lip", Math.abs(bottomOf(clipIncisalLip(lobe)) - 19) <= 1.5, String(bottomOf(clipIncisalLip(lobe))));

const warm = build(20, 30, 20, 6, 20, ENAMEL, [220, 200, 160]);
ok("a warm but even tooth is not lip: nothing stands out from its own level", alphaAt(clipIncisalLip(warm), 10, 25) === 255);

// A column that is red from top to bottom has no enamel-to-lip edge to find, so it is left whole rather than guessed at.
const allRed = build(20, 30, 0, 30, 20, ENAMEL, LIP);
ok("a column that is red top to bottom is not clipped on a guess", alphaAt(clipIncisalLip(allRed), 10, 5) === 255 && alphaAt(clipIncisalLip(allRed), 10, 29) === 255);
const oneRow = build(20, 30, 20, 1);
ok(`one red row is under the run length of ${LIP_RUN_PX} and is not clipped on a guess`, alphaAt(clipIncisalLip(oneRow), 10, 20) === 255);

// A lobe on one side only, as the frame shows under each central: the other columns must keep their full height.
const side = build(20, 30, 20, 10, 10);
const clippedSide = clipIncisalLip(side);
ok("a lobe on the left half only clips the left columns, and the right keeps its own bottom", alphaAt(clippedSide, 5, 25) === 0 && alphaAt(clippedSide, 15, 19) === 255 && alphaAt(clippedSide, 5, 19) === 255);

// End to end through the mask the outline is actually traced from.
const t = { bx: 0, by: 0, bw: 20, bh: 30, full: lobe as unknown as ImageData, own: lobe as unknown as ImageData };
const tm = tightMask(t, [t])!;
ok("tightMask returns a clipped mask, and the engine's own mask is not mutated", alphaAt(tm as unknown as Mask, 10, 25) === 0 && alphaAt(lobe, 10, 25) === 255);
ok("the outline from tightMask stops at the incisal edge", Math.abs(bottomOf(tm as unknown as Mask) - 19) <= 1.5, String(bottomOf(tm as unknown as Mask)));

// An ImageData keeps width and height on its prototype. A clip that returns a plain spread object would hand maskContour an object
// with no dimensions, which traces nothing and looks exactly like a mask with no tooth in it.
const proto = { data: new Uint8ClampedArray(20 * 30 * 4), width: 20, height: 30 };
const asImageData = Object.create(proto) as Mask;
asImageData.data.set(lobe.data);
const outProto = clipIncisalLip(asImageData);
ok("a mask shaped like a real ImageData comes back with its dimensions", outProto.width === 20 && outProto.height === 30 && !!maskContour(outProto, 0, 0));
// The trap the fill sets: a filled lobe carries the nearest own pixel's colour, so the mask says enamel where the photograph says
// lip. Given the photograph, the clip must read the photograph.
const copied = build(20, 30, 20, 10, 20, ENAMEL, ENAMEL); // mask colour: enamel all the way down (as a fill would copy it)
const photo: Mask = build(20, 30, 20, 10, 20, ENAMEL, LIP); // the photograph at the same coordinates: lip below the edge
const withPhoto = clipIncisalLip(copied, photo, 0, 0);
ok("a lobe the fill painted tooth-coloured is clipped when the photograph is supplied", alphaAt(withPhoto, 10, 25) === 0 && alphaAt(withPhoto, 10, 19) === 255);
ok("and without the photograph that same mask is left alone, which is why the photograph is required", alphaAt(clipIncisalLip(copied), 10, 25) === 255);
console.log(fail ? `${fail} of ${pass + fail} incisal-clip checks FAILED` : `all incisal-clip checks passed (${pass})`);
if (fail) process.exit(1);
