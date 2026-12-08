/**
 * The clause 2 capture gate, on frames where the answer is known before the gate is asked.
 *
 * The rule this file is built to satisfy: a check that cannot fail is not a check. Every one of the eight conditions is
 * given a frame that violates it, and the test asserts the check FAILS on that frame and PASSES on the unviolated
 * original of the same frame. The original is the control: it is the same pixels, so a difference in the verdict can
 * only come from the violation.
 *
 * Two kinds of fixture, labelled as such in every case:
 *   - constructed: a drawn six-crown row, and copies of it with one physical defect applied (blurred, rotated, keystoned,
 *     blown out, banded, flattened, downsampled, cropped). The defect is real in the pixels; the mouth is drawn.
 *   - real: the two frames in client/public/samples. The clinical frame's regions are the four hand-fitted contours in
 *     script/fixtures/panel-clinical-sample.json (its own note: "hand-fitted contours, not a detection result"), so the
 *     regions are hand-placed there, exactly as a dentist's marks would be.
 *
 * Nothing here claims clinical validation: there are no labelled defective clinical photographs in the repo. The limits
 * are engineering choices, and each one is printed with the value that made it fail.
 *
 * Run with: tsx script/test-capture-gate.ts
 */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import {
  GATE_LIMITS,
  LIMIT_EVIDENCE,
  boundaryProbe,
  boxSensitivity,
  compareFrames,
  measureCrowns,
  runCaptureGate,
  type CaptureFrame,
  type CheckId,
  type CrownRegion,
  type GateVerdict,
} from "../client/src/lib/captureGate";
import { OUT_OF_PLANE_WITNESS, vsLimit } from "../client/src/lib/captureGate";

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, condition: boolean, detail = ""): void {
  if (condition) {
    passed += 1;
    console.log(`  ok   ${name}`);
  } else {
    failed += 1;
    failures.push(`${name}${detail ? ` - ${detail}` : ""}`);
    console.log(`  FAIL ${name}${detail ? ` - ${detail}` : ""}`);
  }
}

function section(name: string): void {
  console.log(`\n== ${name}`);
}

/* ------------------------------------------------------------------ frames */

interface RgbFrame {
  data: Uint8Array;
  width: number;
  height: number;
  channels: 3;
}

/** Minimal PNG reader: 8-bit, non-interlaced, RGB or RGBA. No dependency, so the test runs with tsx alone. */
function decodePng(path: string): RgbFrame {
  const buf = readFileSync(path);
  let p = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  const idat: Buffer[] = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString("ascii", p + 4, p + 8);
    const chunk = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      depth = chunk[8] as number;
      color = chunk[9] as number;
      if ((chunk[12] as number) !== 0) throw new Error("interlaced png is not supported");
    } else if (type === "IDAT") idat.push(chunk);
    else if (type === "IEND") break;
    p += 12 + len;
  }
  const src = color === 2 ? 3 : color === 6 ? 4 : 0;
  if (!src || depth !== 8) throw new Error(`unsupported png: color type ${color}, depth ${depth}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * src;
  const out = new Uint8Array(width * height * 3);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)] as number;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = new Uint8Array(stride);
    for (let i = 0; i < stride; i += 1) {
      const a = i >= src ? (cur[i - src] as number) : 0;
      const b = prev[i] as number;
      const c = i >= src ? (prev[i - src] as number) : 0;
      let v = line[i] as number;
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      out[(y * width + x) * 3] = cur[x * src] as number;
      out[(y * width + x) * 3 + 1] = cur[x * src + 1] as number;
      out[(y * width + x) * 3 + 2] = cur[x * src + 2] as number;
    }
    prev = cur;
  }
  return { data: out, width, height, channels: 3 };
}

const asFrame = (f: RgbFrame): CaptureFrame => ({ data: f.data, width: f.width, height: f.height, channels: 3 });
const clone = (f: RgbFrame): RgbFrame => ({ data: new Uint8Array(f.data), width: f.width, height: f.height, channels: 3 });

function put(f: RgbFrame, x: number, y: number, r: number, g: number, b: number): void {
  if (x < 0 || y < 0 || x >= f.width || y >= f.height) return;
  const i = (y * f.width + x) * 3;
  f.data[i] = r;
  f.data[i + 1] = g;
  f.data[i + 2] = b;
}

function get(f: RgbFrame, x: number, y: number): [number, number, number] {
  const i = (y * f.width + x) * 3;
  return [f.data[i] as number, f.data[i + 1] as number, f.data[i + 2] as number];
}

/* --------------------------------------------------------------- fixtures */

/**
 * The drawn row: gum above and below, six ivory crowns, a dark interproximal gap between them, and a hard incisal edge.
 *
 * `lean` tilts one crown's two walls by that many degrees, keeping the crown inside its own box: the shape a tooth has
 * when it is turned in its socket, and it makes the two embrasures beside it wedge-shaped. `taper` closes one crown's
 * walls toward the incisal edge by that many pixels, which is a crown turned away from the camera. The gaps are painted
 * before the crowns, so a leaned crown covers the gap it leans over, exactly as it would on a patient.
 */
interface Synth {
  frame: RgbFrame;
  crowns: CrownRegion[];
  gapX: number[];
}

const GUM: [number, number, number] = [196, 120, 126];
const GUM_LOW: [number, number, number] = [150, 92, 98];
const CAVITY: [number, number, number] = [110, 62, 66];
const GAP: [number, number, number] = [58, 38, 40];

function synthRow(opts: { lean?: Record<number, number>; taper?: Record<number, number> } = {}): Synth {
  const crownW = 112;
  const crownH = 145;
  const gap = 4;
  const marginX = 70;
  const width = marginX * 2 + crownW * 6 + gap * 5;
  const topGum = 120;
  const height = topGum + crownH + 120;
  const incisalY = topGum + crownH;
  const f: RgbFrame = { data: new Uint8Array(width * height * 3), width, height, channels: 3 };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (y < topGum) put(f, x, y, ...GUM);
      else if (y >= incisalY) put(f, x, y, ...(y >= incisalY + 3 ? GUM_LOW : CAVITY));
      else put(f, x, y, ...GUM);
    }
  }
  const fdis = [13, 12, 11, 21, 22, 23];
  const crowns: CrownRegion[] = [];
  const gapX: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    const x0 = marginX + i * (crownW + gap);
    const x1 = x0 + crownW;
    crowns.push({ fdi: fdis[i] as number, x0, y0: topGum, x1, y1: incisalY });
    if (i < 5) gapX.push(x1);
  }
  for (const gx of gapX) for (let y = topGum; y < incisalY; y += 1) for (let x = gx; x < gx + gap; x += 1) put(f, x, y, ...GAP);
  for (let i = 0; i < 6; i += 1) {
    const c = crowns[i] as CrownRegion;
    const lean = opts.lean?.[i] ?? 0;
    const taper = opts.taper?.[i] ?? 0;
    const yc = (c.y0 + c.y1) / 2;
    const tan = Math.tan((lean * Math.PI) / 180);
    for (let y = c.y0; y < c.y1; y += 1) {
      const dy = y - yc;
      const off = dy * tan;
      const close = (dy / (crownH / 2)) * taper;
      const xa = Math.round(c.x0 + off);
      const xb = Math.round(c.x1 + off - close);
      const t = (y - c.y0) / crownH;
      const base = 238 - 36 * t;
      for (let x = Math.max(c.x0, xa); x < Math.min(c.x1, xb); x += 1) put(f, x, y, Math.round(base), Math.round(base - 3), Math.round(base - 14));
    }
  }
  return { frame: f, crowns, gapX };
}

/** Bilinear enlargement, the way an editor or a camera enlarges: no hard blocks, so nothing here invents detail. */
function bilinearTo(f: RgbFrame, nw: number, nh: number): RgbFrame {
  const out: RgbFrame = { data: new Uint8Array(nw * nh * 3), width: nw, height: nh, channels: 3 };
  for (let y = 0; y < nh; y += 1) {
    const sy = Math.min(f.height - 1, Math.max(0, ((y + 0.5) * f.height) / nh - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(f.height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < nw; x += 1) {
      const sx = Math.min(f.width - 1, Math.max(0, ((x + 0.5) * f.width) / nw - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(f.width - 1, x0 + 1);
      const fx = sx - x0;
      for (let c = 0; c < 3; c += 1) {
        const a = f.data[(y0 * f.width + x0) * 3 + c] as number;
        const b = f.data[(y0 * f.width + x1) * 3 + c] as number;
        const d = f.data[(y1 * f.width + x0) * 3 + c] as number;
        const e = f.data[(y1 * f.width + x1) * 3 + c] as number;
        out.data[(y * nw + x) * 3 + c] = Math.round(a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + d * (1 - fx) * fy + e * fx * fy);
      }
    }
  }
  return out;
}

function upsampleTo(f: RgbFrame, nw: number, nh: number): RgbFrame {
  const out: RgbFrame = { data: new Uint8Array(nw * nh * 3), width: nw, height: nh, channels: 3 };
  for (let y = 0; y < nh; y += 1) {
    const sy = Math.min(f.height - 1, Math.round((y * f.height) / nh));
    for (let x = 0; x < nw; x += 1) {
      const sx = Math.min(f.width - 1, Math.round((x * f.width) / nw));
      const i = (sy * f.width + sx) * 3;
      const o = (y * nw + x) * 3;
      out.data[o] = f.data[i] as number;
      out.data[o + 1] = f.data[i + 1] as number;
      out.data[o + 2] = f.data[i + 2] as number;
    }
  }
  return out;
}

function gaussianBlur(f: RgbFrame, sigma: number, rect?: { x0: number; y0: number; x1: number; y1: number }): RgbFrame {
  const radius = Math.max(1, Math.ceil(sigma * 2.5));
  const kernel: number[] = [];
  let sum = 0;
  for (let i = -radius; i <= radius; i += 1) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel.push(v);
    sum += v;
  }
  const k = kernel.map((v) => v / sum);
  const out = clone(f);
  const x0 = rect ? rect.x0 : 0;
  const x1 = rect ? rect.x1 : f.width - 1;
  const y0 = rect ? rect.y0 : 0;
  const y1 = rect ? rect.y1 : f.height - 1;
  const tmp = new Float64Array(f.width * f.height * 3);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      for (let c = 0; c < 3; c += 1) {
        let acc = 0;
        for (let i = -radius; i <= radius; i += 1) {
          const xx = Math.min(f.width - 1, Math.max(0, x + i));
          acc += (f.data[(y * f.width + xx) * 3 + c] as number) * (k[i + radius] as number);
        }
        tmp[(y * f.width + x) * 3 + c] = acc;
      }
    }
  }
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      for (let c = 0; c < 3; c += 1) {
        let acc = 0;
        for (let i = -radius; i <= radius; i += 1) {
          const yy = Math.min(f.height - 1, Math.max(0, y + i));
          acc += (tmp[(yy * f.width + x) * 3 + c] as number) * (k[i + radius] as number);
        }
        out.data[(y * f.width + x) * 3 + c] = Math.max(0, Math.min(255, Math.round(acc)));
      }
    }
  }
  return out;
}

function flattenContrast(f: RgbFrame, factor: number, pivot = 150): RgbFrame {
  const out = clone(f);
  for (let i = 0; i < out.data.length; i += 1) {
    out.data[i] = Math.max(0, Math.min(255, Math.round(((out.data[i] as number) - pivot) * factor + pivot)));
  }
  return out;
}

function fillRect(f: RgbFrame, rect: { x0: number; y0: number; x1: number; y1: number }, rgb: [number, number, number]): void {
  for (let y = rect.y0; y < rect.y1; y += 1) for (let x = rect.x0; x < rect.x1; x += 1) put(f, x, y, ...rgb);
}

function downsample(f: RgbFrame, factor: number): RgbFrame {
  const w = Math.floor(f.width / factor);
  const h = Math.floor(f.height / factor);
  const out: RgbFrame = { data: new Uint8Array(w * h * 3), width: w, height: h, channels: 3 };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const sx = x * factor + dx;
          const sy = y * factor + dy;
          if (sx >= f.width || sy >= f.height) continue;
          const [pr, pg, pb] = get(f, sx, sy);
          r += pr;
          g += pg;
          b += pb;
          n += 1;
        }
      }
      put(out, x, y, Math.round(r / n), Math.round(g / n), Math.round(b / n));
    }
  }
  return out;
}

/** A keystone warp about the vertical axis: the same crowns, photographed from off the midline. */
function keystone(f: RgbFrame, k: number): { frame: RgbFrame; mapX: (x: number) => number } {
  const W = f.width;
  const out: RgbFrame = { data: new Uint8Array(f.width * f.height * 3), width: f.width, height: f.height, channels: 3 };
  const forward = (x: number): number => {
    const t = Math.min(1, Math.max(0, x / W));
    return W * (t + k * t * (1 - t));
  };
  for (let x = 0; x < W; x += 1) {
    const X = x / W;
    const t = (-(1 - k) + Math.sqrt((1 - k) * (1 - k) + 4 * k * X)) / (2 * k);
    const sx = Math.round(t * W);
    for (let y = 0; y < f.height; y += 1) {
      const [r, g, b] = get(f, Math.min(f.width - 1, Math.max(0, sx)), y);
      put(out, x, y, r, g, b);
    }
  }
  return { frame: out, mapX: forward };
}

/** The same frame with its top rows cut away, so a crown's cervical margin really is outside it. */
function cropTop(f: RgbFrame, startRow: number): RgbFrame {
  const y = Math.max(0, Math.min(startRow, f.height - 1));
  const h = f.height - y;
  const out: RgbFrame = { data: new Uint8Array(f.width * h * 3), width: f.width, height: h, channels: 3 };
  out.data.set(f.data.subarray(f.width * y * 3, f.width * f.height * 3));
  return out;
}

function cropBottom(f: RgbFrame, height: number): RgbFrame {
  const h = Math.min(height, f.height);
  const out: RgbFrame = { data: new Uint8Array(f.width * h * 3), width: f.width, height: h, channels: 3 };
  out.data.set(f.data.subarray(0, f.width * h * 3));
  return out;
}

/* -------------------------------------------------------------- assertions */

/** With GATE_DEBUG=1, print every number the eight checks used, for a reviewer to read. */
function dumpMeasures(label: string, frame: RgbFrame, crowns: CrownRegion[]): void {
  if (!process.env.GATE_DEBUG) return;
  console.log(`  -- ${label}`);
  for (const m of measureCrowns({ frame: asFrame(frame), crowns })) {
    console.log(
      `     ${m.label} w${m.widthPx} h${m.heightPx} h/w ${m.heightOverWidth.toFixed(2)} taper ${m.widthTaperShare.toFixed(2)} ` +
        `cerv ${m.cervicalStep.toFixed(1)} inc ${m.incisalStep.toFixed(1)} edge ${m.incisalEdgeWidthPx === null ? "n/a" : m.incisalEdgeWidthPx} ` +
        `embL ${m.embrasureLeftPx === null ? "n/a" : m.embrasureLeftPx.toFixed(1)} embR ${m.embrasureRightPx === null ? "n/a" : m.embrasureRightPx.toFixed(1)} ` +
        `wallL ${m.wallLeftDeg === null ? "n/a" : m.wallLeftDeg.toFixed(1)} wallR ${m.wallRightDeg === null ? "n/a" : m.wallRightDeg.toFixed(1)} rot ${m.rotationDeg === null ? "n/a" : m.rotationDeg.toFixed(1)}`,
    );
  }
}

const statusOf = (v: GateVerdict, id: CheckId): string => v.checks.find((c) => c.id === id)?.status ?? "missing";
const reasonsOf = (v: GateVerdict, id: CheckId): string[] => v.checks.find((c) => c.id === id)?.reasons ?? [];
const notesOf = (v: GateVerdict, id: CheckId): string[] => v.checks.find((c) => c.id === id)?.notes ?? [];

/**
 * The shape every check's failing case has: the control passes the check, the violated copy of the same frame fails it,
 * the failure carries at least one reason, and that reason names the tooth that was violated.
 */
function failsOn(label: string, id: CheckId, control: GateVerdict, violated: GateVerdict, mustName?: string): void {
  check(`${label}: control passes ${id}`, statusOf(control, id) === "pass", `control was ${statusOf(control, id)}`);
  const status = statusOf(violated, id);
  check(`${label}: ${id} fails on the violated frame`, status === "fail", `was ${status}`);
  const reasons = reasonsOf(violated, id);
  check(`${label}: ${id} says why`, reasons.length > 0, "no reason was returned");
  if (mustName) {
    check(`${label}: ${id} names ${mustName}`, reasons.some((r) => r.includes(mustName)), reasons[0] ?? "no reason");
  }
  if (process.env.GATE_REPORT) for (const r of reasons) console.log(`       [${id}] ${r}`);
}

/* -------------------------------------------------------------------- run */

const base = synthRow();
const baseFrame = asFrame(base.frame);
const baseVerdict = runCaptureGate({ frame: baseFrame, crowns: base.crowns });

section("the drawn control row passes all eight conditions");
for (const c of baseVerdict.checks) {
  check(`${c.id} passes on the control`, c.status === "pass", `${c.status}: ${c.reasons[0] ?? ""}`);
}
check("the control's verdict is pass", baseVerdict.verdict === "pass", baseVerdict.verdict);

section("1. all six teeth visible");
{
  const five = base.crowns.slice(0, 5);
  const v = runCaptureGate({ frame: baseFrame, crowns: five });
  failsOn("one crown without a region", "sixVisible", baseVerdict, v, "23");
  check("a missing crown is a refusal, not an incomplete", v.verdict === "refuse", v.verdict);

  const merged = clone(base.frame);
  const gx = base.gapX[2] as number;
  fillRect(merged, { x0: gx - 1, y0: 121, x1: gx + 5, y1: 264 }, [220, 214, 200]);
  const regions: CrownRegion[] = base.crowns.filter((c) => c.fdi !== 11);
  const idx = regions.findIndex((c) => c.fdi === 21);
  regions[idx] = { fdi: 11, x0: base.crowns[2]!.x0, y0: base.crowns[2]!.y0, x1: base.crowns[3]!.x1, y1: base.crowns[3]!.y1 };
  const v2 = runCaptureGate({ frame: asFrame(merged), crowns: regions });
  failsOn("two crowns in one region", "sixVisible", baseVerdict, v2, "11");
  check(
    "the merged region is named against the crowns beside it",
    reasonsOf(v2, "sixVisible").some((r) => r.includes("one span is covering two crowns") && r.includes("11")),
    reasonsOf(v2, "sixVisible")[0] ?? "",
  );
}

section("1b. a row that narrows toward the ends is not a merged row");
{
  // The width profile of a real oblique capture: widest in the middle, narrowing to the ends, nothing merged. A row-median
  // test refused that frame at 1.53 and called it two unseparated crowns; a neighbour step reads 1.21 and passes, because
  // a gradient between neighbours is small however wide the row's middle is.
  const widths = [73, 94, 136, 130, 84, 74];
  const fdis = [13, 12, 11, 21, 22, 23];
  let x = 251;
  const crowns: CrownRegion[] = widths.map((w, i) => {
    const r = { fdi: fdis[i], x0: x, y0: 300, x1: x + w, y1: 492 };
    x += w + 3;
    return r;
  });
  const v = runCaptureGate({ frame: baseFrame, crowns });
  const measured = v.checks.find((c) => c.id === "sixVisible")?.measured ?? {};
  console.log(`     gradient row: widest neighbour step ${measured.widestNeighbourStep}, median ${measured.medianWidthPx}`);
  check("an oblique gradient row passes sixVisible", statusOf(v, "sixVisible") === "pass", reasonsOf(v, "sixVisible")[0] ?? "");
  check(
    "and its widest neighbour step is about 1.2, not near the 1.5 floor",
    Number(measured.widestNeighbourStep) > 1.0 && Number(measured.widestNeighbourStep) < 1.3,
    String(measured.widestNeighbourStep),
  );
}

section("2. both gingival and incisal boundaries visible");
{
  // The incisal edge is outside the frame: the photograph was taken too low.
  const cut = cropBottom(base.frame, 258);
  const crowns = base.crowns.map((c) => ({ ...c, y1: Math.min(c.y1, 257) }));
  const v = runCaptureGate({ frame: asFrame(cut), crowns });
  failsOn("incisal edge cropped off", "boundariesVisible", baseVerdict, v, "11");
  check(
    "the cropped case says the incisal edge is outside the region",
    reasonsOf(v, "boundariesVisible").some((r) => r.includes("incisal edge")),
    reasonsOf(v, "boundariesVisible")[0] ?? "",
  );
  // All six fail the same way here, so the reader gets one line that lists the six, not six lines that differ only in a
  // label. This assertion fails on the version that pushed one reason per crown.
  const incisalLines = reasonsOf(v, "boundariesVisible").filter((r) => r.includes("incisal edge"));
  check(
    "a whole-row incisal failure is one reason, not one per crown",
    incisalLines.length === 1,
    `${incisalLines.length} lines mention the incisal edge`,
  );
  check(
    "the collapsed reason names every crown it covers",
    ["11", "12", "13", "21", "22", "23"].every((l) => (incisalLines[0] ?? "").includes(l)),
    incisalLines[0] ?? "",
  );
}

section("2b. a short crown is a note on the frame, never a refusal");
{
  // The row with its top cut away through the cervical thirds: the crowns are now genuinely short and one cause is real,
  // because the frame stops above them. Proportion still refuses nothing: the boundary condition is decided by the
  // boundary's own step. This section pins that the proportion appears as a note and never as a reason, and that a crown
  // cut off at the top still does not pass.
  const cut = cropTop(base.frame, 175);
  const crowns = base.crowns.map((c) => ({ ...c, y0: Math.max(0, c.y0 - 175), y1: c.y1 - 175 }));
  const v = runCaptureGate({ frame: asFrame(cut), crowns });
  const notes = notesOf(v, "boundariesVisible");
  console.log(`     top cropped: boundaries ${statusOf(v, "boundariesVisible")}, ${notes.length} note(s): ${(notes[0] ?? "none").slice(0, 90)}`);
  check("a crown cut off at the top does not pass the boundary check", statusOf(v, "boundariesVisible") !== "pass", statusOf(v, "boundariesVisible"));
  check(
    "the short crown's proportion is recorded as a note",
    notes.some((n) => n.includes("of its width tall")),
    notes.join(" | ") || "no note at all",
  );
  check(
    "and no refusal anywhere on that frame is made on the crown's proportion",
    v.checks.every((c) => c.reasons.every((r) => !/proportionally short|of its width tall/i.test(r))),
    v.reasons.find((r) => /proportionally short|of its width tall/i.test(r)) ?? "",
  );
}

section("2c. the noise floor changes wording, never the verdict");
{
  // A flat two-tone frame: grey gum above row 100, grey enamel below, a crown region 100 px wide and 60 px tall so the
  // height test fires. The only thing that differs between the two builds is the size of the step across the boundary, so
  // the pair isolates the noise floor. If a future change to that constant starts deciding pass or fail, the third
  // assertion here breaks instead of the refusal quietly changing.
  const build = (delta: number): GateVerdict => {
    const w = 200;
    const h = 200;
    const data = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const v = y < 100 ? 150 : 150 - delta;
        const i = (y * w + x) * 3;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
      }
    }
    return runCaptureGate({
      frame: { data, width: w, height: h, channels: 3 },
      crowns: [{ fdi: 11, x0: 50, y0: 100, x1: 150, y1: 160 }],
    });
  };
  const under = build(2);
  const over = build(4);
  const line = (v: GateVerdict): string => reasonsOf(v, "boundariesVisible").find((r) => r.includes("gingival boundary")) ?? "";
  const note = (v: GateVerdict): string => notesOf(v, "boundariesVisible").find((n) => n.includes("of its width tall")) ?? "";
  console.log(`     step 2: ${line(under).slice(0, 90)}`);
  console.log(`     step 4: ${line(over).slice(0, 90)}`);
  check("a boundary under the noise floor is called absent from the frame", line(under).includes("behind the lip"), line(under));
  check("a boundary over it is called present and too flat to place", line(over).includes("too flat to place"), line(over));
  check("the note follows the same floor: no boundary found at 2 levels", note(under).includes("no boundary was found"), note(under));
  check("...and at 4 levels the note says where the visible crown ends", note(over).includes("the visible crown ends there"), note(over));
  check(
    "and the verdict is the same either side, so the floor never decides pass or fail",
    statusOf(under, "boundariesVisible") === statusOf(over, "boundariesVisible"),
    `${statusOf(under, "boundariesVisible")} against ${statusOf(over, "boundariesVisible")}`,
  );
}

section("2d. the lip is not a gingival margin, when the caller supplies the mouth opening");
{
  // Control: the drawn row judged on the pixels alone. Every boundary is inside the frame, so presence passes.
  const plain = runCaptureGate({ frame: baseFrame, crowns: base.crowns });
  const plainMeasured = plain.checks.find((c) => c.id === "boundariesVisible")?.measured ?? {};
  check("without an aperture the boundary check records that it had none", plainMeasured.aperture === "not supplied", String(plainMeasured.aperture));
  check(
    "and a note says a lip edge cannot then be told from a margin",
    notesOf(plain, "boundariesVisible").some((n) => n.includes("without a mouth aperture")),
    notesOf(plain, "boundariesVisible").join(" | "),
  );

  // An aperture whose upper lip's inner edge sits below every placed top edge: the gate must refuse those boundaries by
  // POSITION. That is the point: on a well-lit frame a lip edge is strong, so no step measurement can catch it.
  const topY = Math.min(...base.crowns.map((c) => c.y0));
  const lipAt = topY + 6;
  const closed = {
    polygon: [
      { x: 0, y: lipAt },
      { x: base.frame.width, y: lipAt },
      { x: base.frame.width, y: base.frame.height },
      { x: 0, y: base.frame.height },
    ],
    upperLipInner: [
      { x: 0, y: lipAt },
      { x: base.frame.width, y: lipAt },
    ],
  };
  const v = runCaptureGate({ frame: baseFrame, crowns: base.crowns, aperture: closed });
  const lines = reasonsOf(v, "boundariesVisible");
  console.log(`     aperture above the margins: ${statusOf(v, "boundariesVisible")} - ${(lines[0] ?? "no line").slice(0, 120)}`);
  check("a boundary the aperture puts on the lip fails presence", statusOf(v, "boundariesVisible") === "fail", statusOf(v, "boundariesVisible"));
  check(
    "and the reason says the lip covers the margin, in a dentist's words",
    lines.some((r) => r.includes("lip covers the gingival margin") && r.includes("not in the frame")),
    lines[0] ?? "",
  );
  check("and it names the crowns it covers", lines.some((r) => r.includes("11") && r.includes("21")), lines[0] ?? "");
  check(
    "and it does not blame the light for a boundary it found",
    lines.every((r) => !r.includes("too flat") && !r.includes("Even the light")),
    lines.join(" | "),
  );

  // The gingival band: tissue between the crown's top edge and the lip means the margin is visible, enamel there means the
  // lip is over the margin. Both are painted on the same frame, so the only difference is what the band contains.
  const bandTop = topY - 30;
  const lipLine = [
    { x: 0, y: bandTop },
    { x: base.frame.width, y: bandTop },
  ];
  const bandAperture = {
    polygon: [...lipLine, { x: base.frame.width, y: base.frame.height }, { x: 0, y: base.frame.height }],
    upperLipInner: lipLine,
  };
  const withTissue = clone(base.frame);
  fillRect(withTissue, { x0: 0, y0: bandTop, x1: base.frame.width - 1, y1: topY - 1 }, [200, 120, 120]);
  const vTissue = runCaptureGate({ frame: asFrame(withTissue), crowns: base.crowns, aperture: bandAperture });
  const tissueMeasured = vTissue.checks.find((c) => c.id === "boundariesVisible")?.measured ?? {};
  console.log(`     band of tissue: ${statusOf(vTissue, "boundariesVisible")} band ${tissueMeasured.gingivalBandPx} px, tissue share ${tissueMeasured.bandTissueShare}`);
  check("a band of tissue above the crowns leaves presence passing", statusOf(vTissue, "boundariesVisible") === "pass", reasonsOf(vTissue, "boundariesVisible")[0] ?? "");
  check(
    "and the band is measured and recorded",
    Number(tissueMeasured.gingivalBandPx) >= 20 && Number(tissueMeasured.bandTissueShare) > 0.9,
    JSON.stringify(tissueMeasured),
  );

  // A band thinner than the gate can place a boundary to is not evidence either way. It must be cannot-run: certifying a
  // margin from two or three pixels of anything is exactly the false pass this check exists to stop.
  const thinTop = topY - 3;
  const thinLine = [
    { x: 0, y: thinTop },
    { x: base.frame.width, y: thinTop },
  ];
  const thinAperture = {
    polygon: [...thinLine, { x: base.frame.width, y: base.frame.height }, { x: 0, y: base.frame.height }],
    upperLipInner: thinLine,
  };
  const withThin = clone(base.frame);
  fillRect(withThin, { x0: 0, y0: thinTop, x1: base.frame.width - 1, y1: topY - 1 }, [200, 120, 120]);
  const vThin = runCaptureGate({ frame: asFrame(withThin), crowns: base.crowns, aperture: thinAperture });
  console.log(`     band of 3 px: ${statusOf(vThin, "boundariesVisible")} - ${(reasonsOf(vThin, "boundariesVisible")[0] ?? "").slice(0, 110)}`);
  check(
    "a band thinner than the gate's placement precision is cannot-run, not a pass",
    statusOf(vThin, "boundariesVisible") === "cannot-run",
    statusOf(vThin, "boundariesVisible"),
  );
  check(
    "and the reason says how thin it is and why it cannot be judged",
    reasonsOf(vThin, "boundariesVisible").some((r) => r.includes("thinner than the 5 px")),
    reasonsOf(vThin, "boundariesVisible")[0] ?? "",
  );
  check(
    "and the note records that no crown was passed on it",
    notesOf(vThin, "boundariesVisible").some((n) => n.includes("neither passed nor refused")),
    notesOf(vThin, "boundariesVisible").join(" | "),
  );

  const withEnamel = clone(base.frame);
  fillRect(withEnamel, { x0: 0, y0: bandTop, x1: base.frame.width - 1, y1: topY - 1 }, [222, 216, 205]);
  const vEnamel = runCaptureGate({ frame: asFrame(withEnamel), crowns: base.crowns, aperture: bandAperture });
  const enamelLines = reasonsOf(vEnamel, "boundariesVisible");
  console.log(`     band of enamel: ${statusOf(vEnamel, "boundariesVisible")} - ${(enamelLines[0] ?? "").slice(0, 110)}`);
  check("a band of enamel up to the lip refuses presence", statusOf(vEnamel, "boundariesVisible") === "fail", statusOf(vEnamel, "boundariesVisible"));
  check(
    "and it says the lip covers the margin, not that a boundary was soft",
    enamelLines.some((r) => r.includes("lip covers the gingival margin") && r.includes("enamel runs")),
    enamelLines[0] ?? "",
  );

  // An aperture that contains the boundaries changes nothing: the input bounds where the mouth is, it is not a threshold.
  const open = {
    polygon: [
      { x: 0, y: 0 },
      { x: base.frame.width, y: 0 },
      { x: base.frame.width, y: base.frame.height },
      { x: 0, y: base.frame.height },
    ],
  };
  const vOpen = runCaptureGate({ frame: baseFrame, crowns: base.crowns, aperture: open });
  check("an aperture containing the boundaries leaves the check passing", statusOf(vOpen, "boundariesVisible") === "pass", statusOf(vOpen, "boundariesVisible"));
  check(
    "and the aperture moves no other check",
    plain.checks
      .filter((c) => c.id !== "boundariesVisible")
      .every((c) => c.status === vOpen.checks.find((d) => d.id === c.id)?.status),
    "a status outside the boundary check moved",
  );
  check(
    "the supplied aperture is recorded in the measured fields",
    vOpen.checks.find((c) => c.id === "boundariesVisible")?.measured.aperture === "supplied",
    String(vOpen.checks.find((c) => c.id === "boundariesVisible")?.measured.aperture),
  );
}

section("3. no tooth significantly obscured");
{
  const f = clone(base.frame);
  const c = base.crowns[1] as CrownRegion;
  const bandTop = Math.round(c.y1 - 0.3 * (c.y1 - c.y0));
  fillRect(f, { x0: c.x0 - 6, y0: bandTop, x1: c.x1 + 6, y1: bandTop + 30 }, [55, 45, 48]);
  const v = runCaptureGate({ frame: asFrame(f), crowns: base.crowns });
  failsOn("a band across one crown", "notObscured", baseVerdict, v, "12");
}

section("4. image resolution sufficient for boundary localization");
{
  const small = downsample(base.frame, 3);
  const crowns = base.crowns.map((c) => ({
    ...c,
    x0: Math.round(c.x0 / 3),
    y0: Math.round(c.y0 / 3),
    x1: Math.round(c.x1 / 3),
    y1: Math.round(c.y1 / 3),
  }));
  const v = runCaptureGate({ frame: asFrame(small), crowns });
  failsOn("the same row at a third of the pixels", "resolution", baseVerdict, v, "13");
  // A downscaled copy can clear this on its own, so the reason offers the original before it asks anyone to re-shoot.
  check(
    "the resolution reason offers the original file before asking for a new shot",
    reasonsOf(v, "resolution").some((r) => r.includes("send the original")),
    reasonsOf(v, "resolution")[0] ?? "",
  );
  check(
    "the resolution reason carries the measured width and the floor",
    reasonsOf(v, "resolution").some((r) => r.includes(String(GATE_LIMITS.minCrownWidthPx))),
    reasonsOf(v, "resolution")[0] ?? "",
  );
}

section("5. the six crowns sufficiently in focus");
{
  const c = base.crowns[2] as CrownRegion;
  const one = gaussianBlur(base.frame, 4, { x0: c.x0 - 8, y0: c.y0 - 8, x1: c.x1 + 8, y1: c.y1 + 8 });
  const v = runCaptureGate({ frame: asFrame(one), crowns: base.crowns });
  failsOn("only the centrals out of focus", "focus", baseVerdict, v, "11");
  check(
    "the focus reason compares against the sharpest crown in the row",
    reasonsOf(v, "focus").some((r) => r.includes("where 13 changes in")),
    reasonsOf(v, "focus")[0] ?? "",
  );

  const all = gaussianBlur(base.frame, 5);
  const v2 = runCaptureGate({ frame: asFrame(all), crowns: base.crowns });
  failsOn("the whole frame out of focus", "focus", baseVerdict, v2, "13");
}

section("6. camera perspective distortion within limits");
{
  const { frame, mapX } = keystone(base.frame, 0.4);
  const crowns = base.crowns.map((c) => ({ ...c, x0: Math.round(mapX(c.x0)), x1: Math.round(mapX(c.x1)) }));
  const v = runCaptureGate({ frame: asFrame(frame), crowns });
  const status = statusOf(v, "perspective");
  check("keystoned: perspective fails", status === "fail", `was ${status}`);
  check(
    "keystoned: the asymmetry is named with both widths",
    reasonsOf(v, "perspective").some((r) => r.includes("wider on one side")),
    reasonsOf(v, "perspective")[0] ?? "",
  );
}

section("7. the six teeth not excessively rotated");
{
  const leaned = synthRow({ lean: { 1: 25 } });
  dumpMeasures("leaned 25 on 12", leaned.frame, leaned.crowns);
  const v = runCaptureGate({ frame: asFrame(leaned.frame), crowns: leaned.crowns });
  failsOn("one crown with both walls leaned 25 degrees", "rotation", baseVerdict, v, "12");
  check(
    "the rotation reason names the wedge, which is what was measured",
    reasonsOf(v, "rotation").some((r) => r.includes("embrasures beside it change width in opposite directions")),
    reasonsOf(v, "rotation")[0] ?? "",
  );
  check(
    "the leaned crown is the one named, not its neighbours",
    reasonsOf(v, "rotation").every((r) => r.startsWith("12 ")),
    reasonsOf(v, "rotation").join(" / "),
  );

  // A documented limit, asserted so it cannot be forgotten. A crown turned AWAY from the camera closes on itself toward
  // the incisal edge. The measurement exists (widthTaperShare) but it is not gated: on one frame that taper cannot be
  // told apart from the crown's own shape, and the repo has no frame with a known out-of-plane rotation to calibrate it
  // against. So the test records the measurement and the absence of a verdict, rather than claiming the condition.
  const tapered = synthRow({ taper: { 2: 34 } });
  dumpMeasures("taper 34 on 11", tapered.frame, tapered.crowns);
  const v2 = runCaptureGate({ frame: asFrame(tapered.frame), crowns: tapered.crowns });
  const taperedCrown = measureCrowns({ frame: asFrame(tapered.frame), crowns: tapered.crowns }).find((m) => m.fdi === 11);
  check(
    "the taper of a crown closing toward the incisal edge is measured",
    !!taperedCrown && Math.abs(taperedCrown.widthTaperShare) >= GATE_LIMITS.minWidthTaperShare,
    taperedCrown ? taperedCrown.widthTaperShare.toFixed(2) : "not measured",
  );
  console.log(`     the frame that would unblock it: ${OUT_OF_PLANE_WITNESS}`);
  check(
    "the frame that would unblock the gap is named, not left to be rediscovered",
    OUT_OF_PLANE_WITNESS.includes("15") && OUT_OF_PLANE_WITNESS.includes("plumb"),
    OUT_OF_PLANE_WITNESS,
  );
  check(
    "out-of-plane rotation is NOT gated on one frame, as documented",
    statusOf(v2, "rotation") !== "fail",
    `${statusOf(v2, "rotation")}: if this ever fails, the limitation has been closed and this expectation should be rewritten`,
  );
}

section("8. lighting does not obscure tooth boundaries");
{
  const f = clone(base.frame);
  const c = base.crowns[3] as CrownRegion;
  const cy = Math.round((c.y0 + c.y1) / 2);
  fillRect(f, { x0: c.x0 + 18, y0: cy - 38, x1: c.x1 - 18, y1: cy + 38 }, [252, 252, 252]);
  const v = runCaptureGate({ frame: asFrame(f), crowns: base.crowns });
  failsOn("a blown highlight on one crown", "lighting", baseVerdict, v, "21");

  // Flattened light, witnessed on a REAL frame. A drawn plate cannot show this any more: its edges are drawn steps of
  // about a hundred levels, so even at an eighth of its contrast it reads above a real mouth's floor, and the witness
  // would be testing the drawing. The real clinical capture at a quarter of its own contrast reads a row median of 2.2
  // levels where the same frame at full contrast reads 9.3.
  const realFrame = decodePng("client/public/samples/clinical-sample.png");
  const realCrowns = clinicalCrowns();
  const flat = flattenContrast(realFrame, 0.25);
  const v2 = runCaptureGate({ frame: asFrame(flat), crowns: realCrowns });
  check("flattened light on a real frame: lighting fails", statusOf(v2, "lighting") === "fail", statusOf(v2, "lighting"));
  check(
    "flattened light on a real frame: the reason says the boundary was flattened",
    reasonsOf(v2, "lighting").some((r) => r.includes("flat")),
    reasonsOf(v2, "lighting")[0] ?? "",
  );
}

section("absent is not the same as not found");
{
  // The clinical frame carries only one complete homologous pair, so the perspective comparison cannot run there.
  const clinical = decodePng("client/public/samples/clinical-sample.png");
  const crowns: CrownRegion[] = clinicalCrowns();
  const v = runCaptureGate({ frame: asFrame(clinical), crowns });
  if (process.env.GATE_REPORT) {
    console.log(`     clinical-sample verdict: ${v.verdict}`);
    for (const r of v.reasons) console.log(`       [refuse] ${r}`);
    for (const r of v.unresolved) console.log(`       [cannot-run] ${r}`);
    for (const n of notesOf(v, "boundariesVisible")) console.log(`       [note] ${n}`);
  }
  check("the clinical frame is refused", v.verdict === "refuse", v.verdict);
  check("the perspective check cannot run with one side missing", statusOf(v, "perspective") === "cannot-run", statusOf(v, "perspective"));
  check(
    "the unresolved list says which comparison could not run",
    v.unresolved.some((r) => r.includes("left-right comparison cannot run")),
    v.unresolved[0] ?? "",
  );
  check(
    "a condition that could not run is never reported as a pass",
    v.checks.every((c) => !(c.status === "cannot-run" && c.reasons.length === 0)),
    "a cannot-run check came back without a reason",
  );
  // This real capture's centrals are proportionally short, and both of their margins are in the frame at 10 and 9 levels.
  // The gate records the proportion and refuses nothing on it: the condition is that the boundary is visible, and it is.
  const shortNotes = notesOf(v, "boundariesVisible").filter((n) => n.includes("of its width tall"));
  check(
    "the clinical frame's short centrals are recorded as a note",
    shortNotes.some((n) => n.includes("11")) && shortNotes.some((n) => n.includes("21")),
    notesOf(v, "boundariesVisible").join(" | ") || "no note at all",
  );
  check(
    "and no refusal on that frame is made on the crown's proportion",
    v.reasons.every((r) => !/proportionally short|of its width tall/i.test(r)),
    v.reasons.find((r) => /proportionally short|of its width tall/i.test(r)) ?? "",
  );
  check(
    "no reason blames the lip for a boundary the gate found",
    v.reasons.every((r) => !r.includes("upper lip is covering")),
    v.reasons.find((r) => r.includes("upper lip is covering")) ?? "",
  );

  // The other half of the rule, on the same real frame with one gum line dimmed: a minority cervical failure keeps its own
  // line, because then that crown is the subject and the rest of the row is fine.
  const dimmed = clone(clinical);
  const c12 = crowns.find((c) => c.fdi === 12) as CrownRegion;
  // Cover 12's cervical third with one flat tone, so there is no step anywhere inside the window the gate searches: the gum
  // line is not modelled there at all. The other three crowns are untouched, so this failure is a minority and keeps its
  // own line.
  fillRect(dimmed, { x0: c12.x0, y0: 0, x1: c12.x1, y1: c12.y0 + 25 }, [150, 150, 150]);
  const vd = runCaptureGate({ frame: asFrame(dimmed), crowns });
  const cervicalLines = reasonsOf(vd, "boundariesVisible").filter((r) => r.includes("gingival boundary"));
  check(
    "one crown's cervical failure keeps its own line",
    cervicalLines.length === 1 && (cervicalLines[0] ?? "").includes("12"),
    cervicalLines.join(" | ") || "no per-crown gingival line",
  );
  const clinicalIncisal = reasonsOf(v, "boundariesVisible").filter((r) => r.includes("incisal edge"));
  check(
    "the clinical frame's three incisal failures collapse to one line",
    clinicalIncisal.length === 1,
    `${clinicalIncisal.length} lines: ${clinicalIncisal.join(" | ")}`,
  );

  // A measured value that rounds up to the floor it broke reads as a contradiction ("8 levels, under the 8"), which is
  // the line that makes a reader stop trusting the number. 12's cervical step is 7.8 here.
  check(
    "no boundary reason prints a value that rounds to the limit it broke",
    reasonsOf(v, "boundariesVisible").every((r) => !/\bis (\d+) levels?, under the \1\b/.test(r)),
    reasonsOf(v, "boundariesVisible").find((r) => /\bis (\d+) levels?, under the \1\b/.test(r)) ?? "",
  );

  const empty = runCaptureGate({ frame: baseFrame, crowns: [] });
  check("no regions at all is a refusal", empty.verdict === "refuse", empty.verdict);
  check("no regions: every check reports a state", empty.checks.length === 8 && empty.checks.every((c) => c.status !== "pass"), "a check passed with nothing measured");
  check("no regions: nothing is reported as pass", empty.counts.pass === 0, JSON.stringify(empty.counts));

  const degenerate = runCaptureGate({ frame: { data: new Uint8Array(4), width: 2, height: 2, channels: 3 }, crowns: [{ x0: 0, y0: 0, x1: 1, y1: 1 }] });
  check("a 2x2 frame with one tiny region is refused", degenerate.verdict === "refuse", degenerate.verdict);
  check("a degenerate frame produces no NaN reason", degenerate.reasons.every((r) => !r.includes("NaN")), degenerate.reasons[0] ?? "");

  const outside = runCaptureGate({ frame: baseFrame, crowns: [{ fdi: 11, x0: 5000, y0: 5000, x1: 5100, y1: 5200 }] });
  check("a region entirely outside the frame is refused", outside.verdict === "refuse", outside.verdict);
}

section("a real fixture row passes: the gate does not refuse a good frame");
{
  const shot = decodePng("client/public/samples/synthetic-20px-per-mm.png");
  const crowns: CrownRegion[] = syntheticFixtureCrowns();
  dumpMeasures("real 20 px/mm fixture", shot, crowns);
  const v = runCaptureGate({ frame: asFrame(shot), crowns });
  for (const c of v.checks) {
    check(`${c.id} passes on the real 20 px/mm fixture`, c.status === "pass", `${c.status}: ${c.reasons[0] ?? ""}`);
  }
  check("the real fixture's verdict is pass", v.verdict === "pass", v.verdict);
}

section("a value printed beside the limit it broke never reads as the limit");
{
  // The rule itself, at each unit the reasons use. A value that rounds onto its own limit is printed with one decimal.
  check("levels: a step just under the 8 floor keeps its decimal", vsLimit(7.8, 8) === "7.8", vsLimit(7.8, 8));
  check("levels: a step clear of the floor prints whole", vsLimit(9.2, 8) === "9", vsLimit(9.2, 8));
  check("levels: the singular survives", vsLimit(1, 8) === "1", vsLimit(1, 8));
  check("pixels: a width just under the 90 floor keeps its decimal", vsLimit(89.6, 90) === "89.6", vsLimit(89.6, 90));
  check("pixels: a width clear of the floor prints whole", vsLimit(37, 90) === "37", vsLimit(37, 90));
  check("percent: a share just over a 4% ceiling keeps its decimal", vsLimit(4.04, 4) === "4.0", vsLimit(4.04, 4));
  check("times: a ratio just over a 1.5 ceiling keeps its decimal", vsLimit(1.51, 1.5, 1) === "1.51", vsLimit(1.51, 1.5, 1));
  check("times: a ratio clear of the ceiling keeps one decimal", vsLimit(2.0, 1.5, 1) === "2.0", vsLimit(2.0, 1.5, 1));

  // ...and end to end, on a frame where the measurement lands inside the band the rule exists for. The measured value is
  // printed either way, because outside that band the assertion cannot bite and saying so is better than implying it did.
  const printsValue = (reason: string, value: number, limit: number, unit: string): boolean => {
    const whole = Math.round(value);
    return reason.includes((whole === Math.round(limit) ? value.toFixed(1) : String(whole)) + unit);
  };

  const band = clone(base.frame);
  const c1 = base.crowns[1] as CrownRegion;
  const bandTop = Math.round(c1.y1 - 0.3 * (c1.y1 - c1.y0));
  fillRect(band, { x0: c1.x0 - 6, y0: bandTop, x1: c1.x1 + 6, y1: bandTop + 18 }, [55, 45, 48]);
  const bandV = runCaptureGate({ frame: asFrame(band), crowns: base.crowns });
  const bandShare = measureCrowns({ frame: asFrame(band), crowns: base.crowns }).find((m) => m.fdi === 12)?.darkBandShare ?? 0;
  const bandReason = reasonsOf(bandV, "notObscured")[0] ?? "";
  console.log(`     band 18 px on 12: dark band ${(bandShare * 100).toFixed(2)}%, reason: ${bandReason.slice(0, 64)}`);
  check(
    "a dark band just over the 12% floor does not print as the floor",
    printsValue(bandReason, bandShare * 100, GATE_LIMITS.minOccluderShare * 100, "%"),
    `${(bandShare * 100).toFixed(2)}%: ${bandReason}`,
  );

  const spot = clone(base.frame);
  const c2 = base.crowns[3] as CrownRegion;
  const w = Math.round((c2.x1 - c2.x0) * 0.6);
  const h = Math.max(4, Math.round((0.036 * (c2.x1 - c2.x0) * (c2.y1 - c2.y0)) / w));
  const spotX = Math.round((c2.x0 + c2.x1) / 2 - w / 2);
  const spotY = Math.round((c2.y0 + c2.y1) / 2 - h / 2);
  fillRect(spot, { x0: spotX, y0: spotY, x1: spotX + w, y1: spotY + h }, [252, 252, 252]);
  const spotV = runCaptureGate({ frame: asFrame(spot), crowns: base.crowns });
  const spotShare = measureCrowns({ frame: asFrame(spot), crowns: base.crowns }).find((m) => m.fdi === 21)?.clippedShare ?? 0;
  const spotReason = reasonsOf(spotV, "lighting").find((r) => r.includes("specular")) ?? "";
  console.log(`     spot ${w}x${h} on 21: clipped ${(spotShare * 100).toFixed(2)}%, reason: ${spotReason.slice(0, 64)}`);
  check(
    "a clipped share just over the 4% ceiling does not print as the ceiling",
    printsValue(spotReason, spotShare * 100, GATE_LIMITS.maxClippedShare * 100, "%"),
    `${(spotShare * 100).toFixed(2)}%: ${spotReason}`,
  );
}

section("the two chosen limits sit in a measured gap");
{
  // maxSideAsymmetry (15%) and minCrownWidthPx (90) are chosen rather than derived, and the comments in GATE_LIMITS say so.
  // This table is the evidence they were chosen against, recorded as data so the empty interval is visible in the repo
  // instead of living in a sentence. The baseline rows are the frames the numbers were picked against. The last of them is
  // an external frame that is not stored in this repo; only the two numbers it produced are here. Any row added later is a
  // protocol frame, and a protocol frame that lands within 20% of a limit is the signal to re-derive that limit from the new
  // data rather than move the limit to fit the frame.
  type Row = { frame: string; asymmetry: number; narrowestPx: number; baseline: boolean };
  const table: Row[] = [];
  const row = (name: string, v: GateVerdict, baseline: boolean): void => {
    table.push({
      frame: name,
      asymmetry: Number(v.checks.find((c) => c.id === "perspective")?.measured.worstAsymmetry ?? NaN),
      narrowestPx: Number(v.checks.find((c) => c.id === "resolution")?.measured.narrowestCrownPx ?? NaN),
      baseline,
    });
  };
  row("drawn control row", baseVerdict, true);
  const shot = decodePng("client/public/samples/synthetic-20px-per-mm.png");
  row("synthetic-20px-per-mm", runCaptureGate({ frame: asFrame(shot), crowns: syntheticFixtureCrowns() }), true);
  table.push({ frame: "an external frame (not stored in this repo)", asymmetry: 0.227, narrowestPx: 78, baseline: true });

  console.log("     frame | worst width asymmetry | narrowest crown px");
  for (const r of table) console.log(`     ${r.frame}${r.baseline ? "" : " [protocol]"} | ${(r.asymmetry * 100).toFixed(1)}% | ${r.narrowestPx} px`);

  check(
    "the repo frames are symmetric, so the 15% limit was never exercised by them",
    table.filter((r) => r.frame.startsWith("drawn") || r.frame.startsWith("synthetic")).every((r) => r.asymmetry <= 0.01),
    table.map((r) => `${r.frame} ${(r.asymmetry * 100).toFixed(1)}%`).join(", "),
  );
  const real = table[2] as Row;
  check(
    "the real frame is past both chosen limits, which is the only reason they have ever fired",
    real.asymmetry > GATE_LIMITS.maxSideAsymmetry && real.narrowestPx < GATE_LIMITS.minCrownWidthPx,
    `${(real.asymmetry * 100).toFixed(1)}% and ${real.narrowestPx} px`,
  );

  // The tripwire. Anchored to the limit, not to the data, so it can actually fire: a protocol frame within 20% of a limit
  // means that limit has finally been tested by something other than the frames it was chosen against.
  const nearLimit = (v: number, limit: number): boolean => Math.abs(v - limit) <= 0.2 * limit;
  const tooClose = table.filter((r) => !r.baseline && (nearLimit(r.asymmetry, GATE_LIMITS.maxSideAsymmetry) || nearLimit(r.narrowestPx, GATE_LIMITS.minCrownWidthPx)));
  check(
    "no protocol frame has come within 20% of either chosen limit yet, so both numbers are still chosen",
    tooClose.length === 0,
    `re-derive the limit from these, do not move the limit to fit them: ${tooClose.map((r) => `${r.frame} ${(r.asymmetry * 100).toFixed(1)}% ${r.narrowestPx} px`).join(", ")}`,
  );
}

section("every check has a witness: a frame on which it fails");
{
  const witnesses: Record<string, number> = {
    sixVisible: 0,
    boundariesVisible: 0,
    notObscured: 0,
    resolution: 0,
    focus: 0,
    perspective: 0,
    rotation: 0,
    lighting: 0,
  };
  const note = (v: GateVerdict): void => {
    for (const c of v.checks) if (c.status === "fail") witnesses[c.id] = (witnesses[c.id] ?? 0) + 1;
  };
  note(runCaptureGate({ frame: baseFrame, crowns: base.crowns.slice(0, 5) }));
  note(runCaptureGate({ frame: asFrame(cropBottom(base.frame, 258)), crowns: base.crowns.map((c) => ({ ...c, y1: Math.min(c.y1, 257) })) }));
  const band = clone(base.frame);
  const c1 = base.crowns[1] as CrownRegion;
  const bt = Math.round(c1.y1 - 0.3 * (c1.y1 - c1.y0));
  fillRect(band, { x0: c1.x0 - 6, y0: bt, x1: c1.x1 + 6, y1: bt + 30 }, [55, 45, 48]);
  note(runCaptureGate({ frame: asFrame(band), crowns: base.crowns }));
  note(runCaptureGate({ frame: asFrame(downsample(base.frame, 3)), crowns: base.crowns.map((c) => ({ ...c, x0: Math.round(c.x0 / 3), y0: Math.round(c.y0 / 3), x1: Math.round(c.x1 / 3), y1: Math.round(c.y1 / 3) })) }));
  const c2 = base.crowns[2] as CrownRegion;
  note(runCaptureGate({ frame: asFrame(gaussianBlur(base.frame, 4, { x0: c2.x0 - 8, y0: c2.y0 - 8, x1: c2.x1 + 8, y1: c2.y1 + 8 })), crowns: base.crowns }));
  const ks = keystone(base.frame, 0.4);
  note(runCaptureGate({ frame: asFrame(ks.frame), crowns: base.crowns.map((c) => ({ ...c, x0: Math.round(ks.mapX(c.x0)), x1: Math.round(ks.mapX(c.x1)) })) }));
  const leaned = synthRow({ lean: { 1: 25 } });
  note(runCaptureGate({ frame: asFrame(leaned.frame), crowns: leaned.crowns }));
  const hl = clone(base.frame);
  const c3 = base.crowns[3] as CrownRegion;
  const cy = Math.round((c3.y0 + c3.y1) / 2);
  fillRect(hl, { x0: c3.x0 + 18, y0: cy - 38, x1: c3.x1 - 18, y1: cy + 38 }, [252, 252, 252]);
  note(runCaptureGate({ frame: asFrame(hl), crowns: base.crowns }));

  for (const [id, n] of Object.entries(witnesses)) {
    check(`${id} has at least one failing witness`, n > 0, `${n} witnesses`);
  }
}


function clinicalCrowns(): CrownRegion[] {
  const fixture = JSON.parse(readFileSync("script/fixtures/panel-clinical-sample.json", "utf8")) as {
    teeth: { fdi: number; points: [number, number][] }[];
  };
  return fixture.teeth.map((t) => ({
    fdi: t.fdi,
    x0: Math.min(...t.points.map((p) => p[0])),
    y0: Math.min(...t.points.map((p) => p[1])),
    x1: Math.max(...t.points.map((p) => p[0])),
    y1: Math.max(...t.points.map((p) => p[1])),
  }));
}

function syntheticFixtureCrowns(): CrownRegion[] {
  // The fixture's own crown edges, read off its column profile: the six gaps sit at 402-410, 538-546, 708-717,
  // 878-886 and 1014-1022, and the row spans 251 to 1173. Not uniform: the centrals are the widest, as they are on a mouth.
  const edges = [251, 406, 542, 712, 882, 1018, 1173];
  const fdis = [13, 12, 11, 21, 22, 23];
  return fdis.map((fdi, i) => ({ fdi, x0: (edges[i] as number) + 4, y0: 300, x1: (edges[i + 1] as number) - 4, y1: 492 }));
}

/* ------------------------------------------------------------------ report */


section("a measured field and the sentence beside it print the same value");
{
  const pctIn = (reason: string): number => Number(/([\d.]+)%/.exec(reason)?.[1] ?? NaN);
  // A crown narrowed by 23 px reads 89 against 112, which is 22.9%: a share carried to one decimal is 0.2 (twenty per
  // cent) while the sentence beside it says 23%. The field has to carry the number the sentence carries.
  const narrow = clone(base.frame);
  const c13 = base.crowns[0] as CrownRegion;
  for (let y = c13.y0; y < c13.y1; y += 1) for (let x = c13.x0; x < c13.x0 + 23; x += 1) put(narrow, x, y, ...GUM);
  const narrowed: CrownRegion[] = [{ ...c13, x0: c13.x0 + 23 }, ...base.crowns.slice(1)];
  const vp = runCaptureGate({ frame: asFrame(narrow), crowns: narrowed });
  const asymCheck = vp.checks.find((c) => c.id === "perspective")!;
  const asymReason = asymCheck.reasons.find((r) => r.includes("wider on one side")) ?? "";
  const asymField = asymCheck.measured.worstAsymmetry as number;
  check("a narrowed crown: perspective fails", asymCheck.status === "fail", asymCheck.status);
  check(
    "the asymmetry field is not rounded to a tenth of a share",
    Math.abs(asymField - Math.round(asymField * 10) / 10) > 1e-9,
    `field ${asymField}`,
  );
  check(
    "the asymmetry field and the sentence print the same value",
    Math.abs(pctIn(asymReason) - asymField * 100) <= 0.05,
    `field ${(asymField * 100).toFixed(1)}% against sentence "${asymReason.slice(0, 46)}..."`,
  );

  // Uneven light across the row: each pixel kept at 0.62 to 1.0 of its own value, so the boundaries stay as sharp as they
  // were and only the brightness across the row changes.
  const uneven = clone(base.frame);
  for (let y = 0; y < uneven.height; y += 1) {
    for (let x = 0; x < uneven.width; x += 1) {
      const k = 0.62 + 0.38 * (x / (uneven.width - 1));
      const [r, g, b] = get(uneven, x, y);
      put(uneven, x, y, Math.round(r * k), Math.round(g * k), Math.round(b * k));
    }
  }
  const vu = runCaptureGate({ frame: asFrame(uneven), crowns: base.crowns });
  const light = vu.checks.find((c) => c.id === "lighting")!;
  const spreadReason = light.reasons.find((r) => r.includes("brighter on")) ?? "";
  const spreadField = light.measured.enamelSpread as number;
  check("uneven light: lighting fails on the spread", spreadReason.length > 0, light.reasons[0] ?? "");
  check(
    "the spread field is not rounded to a tenth of a share",
    Math.abs(spreadField - Math.round(spreadField * 10) / 10) > 1e-9,
    `field ${spreadField}`,
  );
  check(
    "the spread field and the sentence print the same value",
    Math.abs(pctIn(spreadReason) - spreadField * 100) <= 0.05,
    `field ${(spreadField * 100).toFixed(1)}% against sentence "${spreadReason.slice(0, 46)}..."`,
  );
  // And the same frame is the witness that an uneven spread is not the same thing as a flattened boundary: the light is
  // uneven by construction, the edges are untouched, and the boundary check still passes.
  check(
    "uneven light alone does not flatten the boundary",
    statusOf(vu, "boundariesVisible") === "pass",
    statusOf(vu, "boundariesVisible"),
  );

  // A glint covering just over four per cent of one crown: 4.9% of the measured area, printed as 4% by a whole percent.
  const glint = clone(base.frame);
  const c21 = base.crowns[3] as CrownRegion;
  const gx0 = Math.round((c21.x0 + c21.x1) / 2) - 13;
  const gy0 = Math.round((c21.y0 + c21.y1) / 2) - 13;
  fillRect(glint, { x0: gx0, y0: gy0, x1: gx0 + 26, y1: gy0 + 26 }, [255, 255, 255]);
  const vg = runCaptureGate({ frame: asFrame(glint), crowns: base.crowns });
  const gl = vg.checks.find((c) => c.id === "lighting")!;
  const clipReason = gl.reasons.find((r) => r.includes("specular highlight")) ?? "";
  const clipField = gl.measured.worstClippedShare as number;
  check("a small glint: lighting fails on the clipped share", clipReason.length > 0, gl.reasons[0] ?? "");
  check(
    "the clipped-share field and the sentence print the same value",
    Math.abs(pctIn(clipReason) - clipField * 100) <= 0.05,
    `field ${(clipField * 100).toFixed(2)}% against sentence "${clipReason.slice(0, 46)}..."`,
  );
}

section("boundary support: an edge is not a shading gradient");
{
  // A smooth ramp with no edge anywhere. The step reads a change at every row, because a gradient is a change; the probe
  // reads none, because the same drop appears eight pixels away. This is the case the step cannot separate, and it is the
  // reason the probe has a null built into it.
  const ramp: RgbFrame = { data: new Uint8Array(120 * 120 * 3), width: 120, height: 120, channels: 3 };
  for (let y = 0; y < 120; y += 1) {
    const v = Math.max(0, Math.min(255, 60 + 3.3 * (y - 40)));
    for (let x = 0; x < 120; x += 1) {
      const i = (y * 120 + x) * 3;
      ramp.data[i] = v;
      ramp.data[i + 1] = v;
      ramp.data[i + 2] = v;
    }
  }
  const rc: CrownRegion[] = [{ fdi: 11, x0: 30, y0: 45, x1: 90, y1: 75 }];
  const rm = measureCrowns({ frame: asFrame(ramp), crowns: rc });
  const rp = boundaryProbe({ frame: asFrame(ramp), crowns: rc });
  check(
    "a ramp: the step reads a boundary where there is none",
    (rm[0]?.cervicalStep ?? 0) >= GATE_LIMITS.minBoundaryStep,
    `step ${(rm[0]?.cervicalStep ?? 0).toFixed(1)} against the ${GATE_LIMITS.minBoundaryStep} a boundary needs`,
  );
  check(
    "a ramp: the probe reads no support",
    Math.abs(rp[0]?.cervicalSupport ?? 99) <= 2,
    `support ${(rp[0]?.cervicalSupport ?? 99).toFixed(1)}`,
  );

  const dp = boundaryProbe({ frame: asFrame(base.frame), crowns: base.crowns });
  check(
    "the drawn row: every cervical edge is supported",
    dp.every((c) => (c.cervicalSupport ?? -1) > 60),
    `weakest support ${Math.min(...dp.map((c) => c.cervicalSupport ?? -1)).toFixed(1)}`,
  );

  // The same real frame at full and at a quarter of its own contrast: support falls with the light, which is what a floor
  // would read. The best supported row in the window is used, because these regions are rectangles and a rectangle edge
  // can sit several pixels off the anatomy.
  const cli = decodePng("client/public/samples/clinical-sample.png");
  const cc = clinicalCrowns();
  const full = boundaryProbe({ frame: asFrame(cli), crowns: cc });
  const quarter = boundaryProbe({ frame: asFrame(flattenContrast(cli, 0.25)), crowns: cc });
  const bestOf = (ps: typeof full): number => Math.max(...ps.map((p2) => p2.cervicalBestSupport ?? -Infinity));
  check("a real frame at full contrast: the gum line is supported", bestOf(full) > 10, `best ${bestOf(full).toFixed(1)}`);
  check(
    "the same frame at a quarter contrast: the support falls below half",
    bestOf(quarter) < bestOf(full) / 2,
    `${bestOf(quarter).toFixed(1)} against ${bestOf(full).toFixed(1)}`,
  );
  const vProbe = runCaptureGate({ frame: asFrame(base.frame), crowns: base.crowns });
  check(
    "the probe is not one of the eight checks and does not reach the verdict",
    vProbe.verdict === "pass" && vProbe.checks.length === 8,
    `${vProbe.verdict}, ${vProbe.checks.length} checks`,
  );
}

section("two files: the same photograph, or the same photograph enlarged");
{
  const small = downsample(base.frame, 2);
  const same = compareFrames(asFrame(base.frame), asFrame(small));
  check("a downscaled copy is recognised as the same photograph", same.samePhotograph && same.verdict === "same photograph, more detail", JSON.stringify({ rms: same.rmsLevels, ratio: same.detailRatio, v: same.verdict }));
  const back = bilinearTo(small, small.width * 2, small.height * 2);
  const enlarged = compareFrames(asFrame(small), asFrame(back));
  check("an enlargement is recognised as the same photograph with no more detail", enlarged.verdict === "same photograph, no more detail", `${enlarged.verdict}, ratio ${enlarged.detailRatio?.toFixed(2)}`);
  // A different drawing of the same size: the same row with one crown leaned 25 degrees.
  const leaned = synthRow({ lean: { 1: 25 } });
  const other = compareFrames(asFrame(base.frame), asFrame(leaned.frame));
  check("a different frame of the same size is not the same photograph", other.verdict === "different photographs", `${other.verdict}, rms ${other.rmsLevels?.toFixed(1)}`);
  const shaped = compareFrames(asFrame(base.frame), asFrame(cropBottom(base.frame, 300)));
  check("a frame of a different shape cannot be a resize of the other", shaped.verdict === "inconclusive", shaped.verdict);
}

section("how much the verdict depends on where the boxes were placed");
{
  const stable = boxSensitivity({ frame: asFrame(base.frame), crowns: base.crowns });
  check("the drawn control row holds every status across six placements", stable.stable, `unstable: ${stable.unstableChecks.join(",") || "none"}`);
  const tight = clone(base.frame);
  const c13 = base.crowns[0] as CrownRegion;
  const cut = 22;
  for (let y = c13.y0; y < c13.y1; y += 1) for (let x = c13.x0; x < c13.x0 + cut; x += 1) put(tight, x, y, ...GUM);
  const tightCrowns: CrownRegion[] = [{ ...c13, x0: c13.x0 + cut }, ...base.crowns.slice(1)];
  const vs = runCaptureGate({ frame: asFrame(tight), crowns: tightCrowns });
  check("a crown at the 90 px floor still passes resolution", statusOf(vs, "resolution") === "pass", `${statusOf(vs, "resolution")}, ${JSON.stringify(vs.checks.find((c) => c.id === "resolution")?.measured)}`);
  const moved = boxSensitivity({ frame: asFrame(tight), crowns: tightCrowns });
  check("the same row reports instability and names resolution", !moved.stable && moved.unstableChecks.includes("resolution"), `unstable: ${moved.unstableChecks.join(",")}`);
}

section("the real clinical capture after recalibration");
{
  const clinical = decodePng("client/public/samples/clinical-sample.png");
  const crowns = clinicalCrowns();
  const v = runCaptureGate({ frame: asFrame(clinical), crowns });
  check("the real capture passes the lighting condition", statusOf(v, "lighting") === "pass", `${statusOf(v, "lighting")}: ${reasonsOf(v, "lighting")[0] ?? ""}`);
  check("the real capture passes resolution", statusOf(v, "resolution") === "pass", statusOf(v, "resolution"));
  check("the real capture passes notObscured", statusOf(v, "notObscured") === "pass", statusOf(v, "notObscured"));
  check("the real capture passes rotation", statusOf(v, "rotation") === "pass", statusOf(v, "rotation"));
  // What it still fails, and why, so the claim cannot drift: six teeth are needed and four are in the frame, so the gate
  // is right to refuse it. That is a property of the photograph, not of a threshold.
  check(
    "the real capture still fails six teeth, and names the two that are absent",
    statusOf(v, "sixVisible") === "fail" && reasonsOf(v, "sixVisible").some((r) => r.includes("22") && r.includes("23")),
    reasonsOf(v, "sixVisible")[0] ?? "",
  );
  // The same frame at a quarter of its own contrast must still be refused on the light: the band has a floor.
  const flat = flattenContrast(clinical, 0.25);
  const vf = runCaptureGate({ frame: asFrame(flat), crowns });
  check("the same real capture at a quarter contrast is refused on the light", statusOf(vf, "lighting") === "fail", statusOf(vf, "lighting"));
}

section("every chosen limit names the evidence it rests on");
{
  const keys = Object.keys(GATE_LIMITS) as (keyof typeof GATE_LIMITS)[];
  const missing = keys.filter((k) => !(k in LIMIT_EVIDENCE));
  check("every limit in GATE_LIMITS has an evidence entry", missing.length === 0, missing.join(", "));
  const extra = Object.keys(LIMIT_EVIDENCE).filter((k) => !(k in GATE_LIMITS));
  check("no evidence entry names a limit that is gone", extra.length === 0, extra.join(", "));
  // Every later guard runs only on the limits that have an entry, so a missing one shows up once, in its own assertion,
  // instead of crashing the section and hiding the rest.
  const known = keys.filter((k) => k in LIMIT_EVIDENCE);
  const unnamed = known.filter((k) => !LIMIT_EVIDENCE[k].frames.length);
  check("every entry names the frames the number was read off", unnamed.length === 0, unnamed.join(", "));
  const blank = known.filter((k) => !LIMIT_EVIDENCE[k].readings.trim() || !LIMIT_EVIDENCE[k].replaceWith.trim());
  check("every entry carries its readings and the line that would replace it", blank.length === 0, blank.join(", "));
  const outside = known.filter((k) => {
    const e = LIMIT_EVIDENCE[k];
    return e.interval ? GATE_LIMITS[k] < e.interval[0] || GATE_LIMITS[k] > e.interval[1] : false;
  });
  check(
    "every chosen value lies inside the interval its evidence names",
    outside.length === 0,
    outside.map((k) => `${k}=${GATE_LIMITS[k]} outside ${JSON.stringify(LIMIT_EVIDENCE[k].interval)}`).join(", "),
  );
  const noSpread = known.filter((k) => LIMIT_EVIDENCE[k].basis === "chosen" && !LIMIT_EVIDENCE[k].interval);
  console.log(`     ${keys.length} limits, ${keys.length - noSpread.length} with a measured interval, ${noSpread.length} chosen with no spread yet: ${noSpread.join(", ")}`);
  if (process.env.GATE_REPORT) {
    for (const k of known) {
      const e = LIMIT_EVIDENCE[k];
      console.log(`     ${k} = ${GATE_LIMITS[k]} [${e.basis}] ${e.frames.join("; ")} :: ${e.readings}`);
    }
  }
}

section("no reason names a cause the gate cannot distinguish, without the alternative");
{
  // The rule: every reason has to be a claim about the photograph that a dentist could check by looking at it. Where a
  // measurement supports two causes and the gate cannot tell them apart, the reason must offer both, or it sends someone off
  // to fix something that was never wrong. This scans the module's own reason strings, because a wording regression is
  // exactly what a fixture-driven test misses: the number stays right while the sentence rots.
  const src = readFileSync("client/src/lib/captureGate.ts", "utf8");
  const blocks: string[] = [];
  let at = 0;
  while ((at = src.indexOf("reasons.push(", at)) >= 0) {
    let j = at + "reasons.push(".length;
    let depth = 1;
    while (j < src.length && depth > 0) {
      const ch = src[j];
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      j += 1;
    }
    blocks.push(src.slice(at, j));
    at = j;
  }
  check("the reason strings were found and split", blocks.length >= 15, `${blocks.length} reason pushes found`);
  const pairs: [string, string, string][] = [
    ["perspective: off the midline or a real asymmetry", "wider on one side", "cannot tell which"],
    ["sixVisible: a merge or a wide crown", "one span is covering two crowns", "cannot tell which"],
    ["boundariesVisible: flat light or defocus", "too flat to place", "out of focus"],
    ["perspective: a tipped camera or uneven incisal edges", "bows by", "uneven"],
    ["lighting: uneven light or darker enamel", "brighter on", "genuinely darker"],
  ];
  for (const [where, cause, alternative] of pairs) {
    const withCause = blocks.filter((b) => b.includes(cause));
    check(`${where}: the cause is stated somewhere`, withCause.length > 0, "the cause text is gone: update this guard");
    check(
      `${where}: and every reason stating it also offers the alternative`,
      withCause.every((b) => b.includes(alternative)),
      (withCause.find((b) => !b.includes(alternative)) ?? "").slice(0, 140),
    );
  }
}

section("gate counts");
const rows: { name: string; verdict: GateVerdict }[] = [
  { name: "drawn control", verdict: baseVerdict },
  { name: "clinical-sample (4 hand-fitted crowns)", verdict: runCaptureGate({ frame: asFrame(decodePng("client/public/samples/clinical-sample.png")), crowns: clinicalCrowns() }) },
  { name: "synthetic-20px-per-mm (6 crowns)", verdict: runCaptureGate({ frame: asFrame(decodePng("client/public/samples/synthetic-20px-per-mm.png")), crowns: syntheticFixtureCrowns() }) },
];
const header = ["frame", ...rows[0]!.verdict.checks.map((c) => c.id), "verdict"];
console.log(header.join(" | "));
for (const r of rows) {
  const cells = r.verdict.checks.map((c) => (c.status === "pass" ? "pass" : c.status === "fail" ? "FAIL" : "n/r"));
  console.log([r.name, ...cells, r.verdict.verdict].join(" | "));
}
const totals = { pass: 0, fail: 0, "cannot-run": 0 };
for (const r of rows) for (const c of r.verdict.checks) totals[c.status] += 1;
console.log(`checks over ${rows.length} frames: ${totals.pass} pass, ${totals.fail} fail, ${totals["cannot-run"]} cannot-run`);
console.log(`frames: ${rows.filter((r) => r.verdict.verdict === "pass").length} pass, ${rows.filter((r) => r.verdict.verdict === "refuse").length} refuse, ${rows.filter((r) => r.verdict.verdict === "incomplete").length} incomplete`);

console.log("\nmeasured values, clinical-sample (the frame the gate refuses):");
for (const m of measureCrowns({ frame: asFrame(decodePng("client/public/samples/clinical-sample.png")), crowns: clinicalCrowns() })) {
  console.log(
    `  ${m.label}: ${m.widthPx}x${m.heightPx} px, h/w ${m.heightOverWidth.toFixed(2)}, cervical step ${m.cervicalStep.toFixed(1)} (off ${m.cervicalOffsetPx}), ` +
      `incisal step ${m.incisalStep.toFixed(1)} (off ${m.incisalOffsetPx}), edge ${m.incisalEdgeWidthPx === null ? "n/a" : m.incisalEdgeWidthPx.toFixed(1)} px, ` +
      `dark band ${(m.darkBandShare * 100).toFixed(0)}%, clipped ${(m.clippedShare * 100).toFixed(1)}%, rotation ${m.rotationDeg === null ? "n/a" : m.rotationDeg.toFixed(1)} deg`,
  );
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) {
  console.log("failures:");
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
