/**
 * S3.5: SHA-256 of the model files, checked in the browser before the bytes reach
 * the engine. Must match client/public/models/SHA256SUMS (npm test checks that).
 * Where the browser has no SubtleCrypto (plain http), the check is skipped and
 * reported as "unchecked"; it never silently passes a mismatch.
 */
export const MODEL_SHA256: Record<string, string> = {
  "mobilesam_encoder.onnx": "580f5fb648ea1062c0aabc26217aed56921985f03f0cbbd852bba81d760cc749",
  "mobilesam_decoder.onnx": "cd88152ed9004a6616035533e4e0f1185fbbe2fa624229608219fcafc7a28396",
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
