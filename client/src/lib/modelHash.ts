/**
 * S3.5: SHA-256 of the model files, checked in the browser before the bytes reach
 * the engine. Must match client/public/models/SHA256SUMS (npm test checks that).
 * Where the browser has no SubtleCrypto (plain http), the check is skipped and
 * reported as "unchecked"; it never silently passes a mismatch.
 */
export const MODEL_SHA256: Record<string, string> = {
  "mobilesam_encoder.onnx": "580f5fb648ea1062c0aabc26217aed56921985f03f0cbbd852bba81d760cc749",
  "mobilesam_decoder.onnx": "cd88152ed9004a6616035533e4e0f1185fbbe2fa624229608219fcafc7a28396",
  // the wasm engine itself: it executes the models, so it is pinned like they are
  "ort-wasm-simd-threaded.wasm": "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d",
  "lumina_dental_net.onnx": "e5db4475661908808d66665323fe1cf76b65bf9f016b025de49a0291652e3aeb",
  "lumina_dental_net.int8.onnx": "76b22456c4ac946a3d509f0b589105b0f0214b0b87376e69d206da6683cee417",
  "lumina_depth.onnx": "91246373dbaacd52d2cbd7e8dfd27cdd6b67dad601689f31c15a176e3870e2bd",
};

export type HashCheck = "ok" | "mismatch" | "unchecked";

export async function checkModelBytes(name: string, bytes: Uint8Array): Promise<HashCheck> {
  const want = MODEL_SHA256[name];
  const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
  if (!want || !subtle) return "unchecked";
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const got = Array.from(new Uint8Array(await subtle.digest("SHA-256", buf))).map((b) => b.toString(16).padStart(2, "0")).join("");
  return got === want ? "ok" : "mismatch";
}

/**
 * S3.5, the rest of it: fetch a model file and check it against its pinned hash before the bytes reach the engine.
 * The SAM files go through modelStore, which does the same check while it streams and caches them; the dental net
 * and the depth model used to hand their URL straight to ort, so they were pinned in this table but never verified.
 * A mismatch is fatal: the bytes are not returned and the model does not load. Where SubtleCrypto is missing the
 * file loads and the check is reported as "unchecked", never as ok.
 */
export async function fetchModelBytes(url: string, name: string): Promise<{ bytes: Uint8Array; check: HashCheck }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} fetching ${url}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const check = await checkModelBytes(name, bytes);
  if (check === "mismatch") throw new Error(`${name}: SHA-256 does not match the pinned value, so it was not loaded (the file on the server changed, or something rewrote it in transit)`);
  return { bytes, check };
}
