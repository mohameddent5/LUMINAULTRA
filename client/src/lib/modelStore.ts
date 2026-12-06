import { MODEL_SHA256, checkModelBytes } from "./modelHash";
/**
 * Model downloads that cannot spin silently: stream with byte progress, give up on a stalled connection (no data for
 * STALL_MS), resume with a Range request when the host allows it (else restart), retry a few times, keep the finished
 * file in the Cache API so the next visit costs nothing. Used for the face files and the tooth models.
 */
export interface DlState { file: string; loaded: number; total: number; note: string; attempt: number; failed?: string }
const STALL_MS = 15000;
const TRIES = 4;

export async function downloadKept(opts: {
  url: string; cacheName: string; type: string; knownSize?: number; sha256?: string;
  onBytes?: (delta: number) => void; onState?: (s: DlState) => void;
}): Promise<Uint8Array> {
  const { url, cacheName, type } = opts;
  const name = url.split("/").pop() || url;
  let store: Cache | null = null;
  try {
    store = await caches.open(cacheName);
    const hit = await store.match(url);
    if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); if (!opts.knownSize || b.byteLength === opts.knownSize) { opts.onBytes?.(b.byteLength); opts.onState?.({ file: name, loaded: b.byteLength, total: b.byteLength, note: "from this device", attempt: 0 }); return b; } }
  } catch { /* no Cache API: plain fetch */ }
  const parts: Uint8Array[] = [];
  let got = 0, total = opts.knownSize ?? 0, lastErr = "", noRange = false; // noRange: the host compresses in transit, so byte offsets cannot be resumed
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => ac.abort(), STALL_MS); };
    try {
      opts.onState?.({ file: name, loaded: got, total, note: attempt > 1 ? `no data for ${STALL_MS / 1000} s, retrying (${attempt}/${TRIES})` : "downloading", attempt });
      if (noRange && got > 0) { opts.onBytes?.(-got); parts.length = 0; got = 0; }
      arm();
      const res = await fetch(url, { cache: "no-cache", signal: ac.signal, headers: got > 0 ? { Range: `bytes=${got}-` } : undefined });
      if (res.headers.get("content-encoding")) noRange = true;
      if (res.status === 416) { opts.onBytes?.(-got); parts.length = 0; got = 0; throw new Error("HTTP 416, restarting from zero"); }
      if (got > 0 && res.status !== 206) { opts.onBytes?.(-got); parts.length = 0; got = 0; } // host ignored the Range: start over
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const len = Number(res.headers.get("content-length")) || 0;
      if (len && !res.headers.get("content-encoding")) total = res.status === 206 ? got + len : len; // content-length of a compressed body is not the byte count we read
      const rd = res.body.getReader();
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        arm(); parts.push(value); got += value.length; opts.onBytes?.(value.length);
        opts.onState?.({ file: name, loaded: got, total, note: "downloading", attempt });
      }
      clearTimeout(timer);
      if (total && got !== total) throw new Error(`incomplete (${got} of ${total} bytes)`);
      if (opts.knownSize && got !== opts.knownSize) throw new Error(`unexpected size ${got}, expected ${opts.knownSize}`);
      const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
      // S3.5: a pinned hash is checked before the bytes are cached or handed to the engine. A mismatch is fatal, never a warning.
      if (opts.sha256) {
        const chk = await checkModelBytes(name, buf);
        if (chk === "mismatch") throw new Error(`${name}: SHA-256 does not match the pinned value, so it was not loaded (the file on the server changed, or something rewrote it in transit)`);
        if (chk === "unchecked") opts.onState?.({ file: name, loaded: got, total: got, note: "hash unchecked (no SubtleCrypto on this page)", attempt });
      }
      try { await store?.put(url, new Response(buf.slice(), { headers: { "content-type": type } })); } catch { /* quota: fine */ }
      opts.onState?.({ file: name, loaded: got, total: got, note: "done", attempt });
      return buf;
    } catch (e) {
      clearTimeout(timer);
      lastErr = (e as Error)?.name === "AbortError" ? `no data for ${STALL_MS / 1000} s` : String((e as Error)?.message ?? e);
      if (attempt < TRIES) await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  opts.onState?.({ file: name, loaded: got, total, note: "failed", attempt: TRIES, failed: lastErr });
  opts.onBytes?.(-got);
  throw new Error(`${name}: download failed after ${TRIES} tries (${lastErr}); ${(got / 1e6).toFixed(1)} MB of ${(total / 1e6).toFixed(1)} MB arrived`);
}

/* ---- tooth models: one shared download with progress ---- */
const BASE = import.meta.env.BASE_URL;
export const SAM_FILES = [
  { url: `${BASE}models/mobilesam_encoder.onnx`, size: 28157093, label: "tooth model 1", sha256: MODEL_SHA256["mobilesam_encoder.onnx"] },
  { url: `${BASE}models/mobilesam_decoder.onnx`, size: 16500688, label: "tooth model 2", sha256: MODEL_SHA256["mobilesam_decoder.onnx"] },
  { url: `${BASE}ort/ort-wasm-simd-threaded.wasm`, size: 14848852, label: "engine", sha256: MODEL_SHA256["ort-wasm-simd-threaded.wasm"] },
] as const;
export const SAM_CACHE = "lu-sam-v1";
const SAM_TOTAL = SAM_FILES.reduce((n, f) => n + f.size, 0);
let samLoaded = 0;
let samErr = "";
let samP: Promise<void> | null = null;
let samState = "";
const samSubs = new Set<() => void>();
const tellSam = () => samSubs.forEach((cb) => cb());
export interface SamDl { loadedMB: number; totalMB: number; pct: number; done: boolean; note: string; error: string }
export function samDlState(): SamDl { return { loadedMB: samLoaded / 1e6, totalMB: SAM_TOTAL / 1e6, pct: Math.min(100, Math.round((samLoaded / SAM_TOTAL) * 100)), done: !!samP && samLoaded >= SAM_TOTAL, note: samState, error: samErr }; }
export function onSamProgress(cb: () => void): () => void { samSubs.add(cb); cb(); return () => { samSubs.delete(cb); }; }

/** Download (or find on the device) the tooth models and the engine file. Safe to call many times; a failure can be retried by calling again. */
export function ensureSamFiles(): Promise<void> {
  if (!samP) {
    samErr = ""; samLoaded = 0;
    samP = (async () => {
      for (const f of SAM_FILES) {
        await downloadKept({ url: f.url, cacheName: SAM_CACHE, type: "application/octet-stream", knownSize: f.size, sha256: f.sha256, onBytes: (d) => { samLoaded += d; tellSam(); }, onState: (s) => { samState = `${f.label}: ${s.note}`; tellSam(); } });
      }
      samState = "ready"; tellSam();
    })().catch((e) => { samErr = String(e?.message ?? e); samP = null; tellSam(); throw e; });
  }
  return samP;
}

/** For the engine: the cached bytes of a file, or null (then the caller falls back to its own fetch). */
export async function cachedBytes(url: string): Promise<Uint8Array | null> {
  try { const st = await caches.open(SAM_CACHE); const hit = await st.match(url); return hit ? new Uint8Array(await hit.arrayBuffer()) : null; } catch { return null; }
}
