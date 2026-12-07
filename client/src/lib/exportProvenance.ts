/**
 * EXPORT PROVENANCE: the app knows what it exported, so it can recognise its own work coming back in.
 *
 * Why this exists instead of a colour detector: the annotated-input guard measured saturated outline colours and failed both
 * ways on real frames. It missed thin outlines (the inked frame reads 0.159 % of the frame, under its 0.2 % cut-off) and it
 * fired on blue nitrile gloves in a clean retracted view (0.273 %, over it). No cut-off on that measure sits below a clean
 * frame and above an inked one, so the measure was retired rather than tuned. Provenance does not look at the picture's
 * colours at all: it asks whether this device wrote this exact image before.
 *
 * THE LIMIT, and it is what the check claims rather than a defect to work around later: a perceptual hash stored on this device
 * only recognises an export made by this app on this device. It does not catch a screenshot, an export from another device, or
 * a frame annotated in another tool. Those arrive looking like fresh photos, and the import prompt is the only thing standing
 * there.
 *
 * The hash is a 64-bit difference hash (dHash) over a 9x8 grayscale reduction, so a re-save or a resize of the same picture
 * still matches, while a different picture does not. Measured on the files in hand: the exported card against a 480x320 resize
 * of itself is 0 bits apart, and the same card against out1 is 27, against 134811 35, against clinical-sample 33, against
 * 20261207_161929 39; out1 against 134811 is 24. The tolerance below is 6, chosen and stated: it sits inside that gap by a wide
 * margin, so a resize matches and a different photo does not.
 */
export type ExportRecord = { hash: string; at: string; kind: string };

const KEY = "luminaExports";
const MAX_RECORDS = 40;
/** Chosen, not derived: 6 of 64 bits, so a resize or a re-encode of the same card still matches. */
export const HASH_TOLERANCE = 6;

type Pixels = { data: Uint8ClampedArray | number[]; width: number; height: number };

/** In-memory fallback so the hash functions can be tested without a browser. */
let memory: ExportRecord[] = [];

function read(): ExportRecord[] {
  try {
    if (typeof localStorage === "undefined") return memory;
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? (list as ExportRecord[]) : [];
  } catch {
    return memory;
  }
}

function write(list: ExportRecord[]): void {
  memory = list;
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* a storage that refuses the write leaves the in-memory list, which still covers this session */
  }
}

/** The 9x8 grayscale reduction a difference hash needs, from any pixel source. */
function grayscale9x8(src: Pixels): number[] {
  const out: number[] = [];
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 9; gx++) {
      const x0 = Math.floor((gx * src.width) / 9), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * src.width) / 9));
      const y0 = Math.floor((gy * src.height) / 8), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * src.height) / 8));
      let sum = 0, n = 0;
      for (let y = y0; y < y1 && y < src.height; y++) {
        for (let x = x0; x < x1 && x < src.width; x++) {
          const i = (y * src.width + x) * 4;
          sum += 0.299 * Number(src.data[i]) + 0.587 * Number(src.data[i + 1]) + 0.114 * Number(src.data[i + 2]);
          n++;
        }
      }
      out.push(n ? sum / n : 0);
    }
  }
  return out;
}

/** A 64-bit difference hash as 16 hex digits: each row compares each pixel with its right neighbour. */
export function differenceHash(src: Pixels): string {
  const g = grayscale9x8(src);
  let bits = "";
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) bits += g[y * 9 + x] < g[y * 9 + x + 1] ? "1" : "0";
  }
  let hex = "";
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

export function hammingHex(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

/** Every export this device has written, newest first. */
export function exportRecords(): ExportRecord[] {
  return read();
}

/** Record an export. Called where the app writes an image the user can get back and re-import. */
export function recordExport(kind: string, src: Pixels): ExportRecord {
  const rec: ExportRecord = { hash: differenceHash(src), at: new Date().toISOString(), kind };
  const list = [rec, ...read()].slice(0, MAX_RECORDS);
  write(list);
  return rec;
}

/** The export this frame matches, if this device wrote one within the tolerance. */
export function matchExport(hash: string): ExportRecord | null {
  let best: ExportRecord | null = null;
  let bestD = HASH_TOLERANCE + 1;
  for (const rec of read()) {
    const d = hammingHex(hash, rec.hash);
    if (d < bestD) { bestD = d; best = rec; }
  }
  return best;
}

/**
 * What the dentist reads when an import matches an export from this device. It says what was found, what it cannot know, and
 * what to do, and it does not claim the frame is unusable or that it is definitely the same picture.
 */
export function provenanceText(match: ExportRecord): string {
  const when = match.at.slice(0, 10);
  return `This photo matches one this app saved on this device (${match.kind}, ${when}). It may be a saved export rather than the original photo. Import the original if you have it. This check only recognises exports from this app on this device: a screenshot, another device or another tool will not be recognised.`;
}

/** The second layer, at the photo step: cheap, honest, and it cannot misfire on a glove or a light. */
export const IMPORT_PROMPT = "Saved from this app or another tool? If the photo already has outlines drawn on it, import the original instead.";
