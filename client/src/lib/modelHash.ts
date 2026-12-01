/**
 * S3.5: SHA-256 of the model files, checked in the browser before the bytes reach
 * the engine. Must match client/public/models/SHA256SUMS (npm test checks that).
 * Where the browser has no SubtleCrypto (plain http), the check is skipped and
 * reported as "unchecked"; it never silently passes a mismatch.
 */
export const MODEL_SHA256: Record<string, string> = {
  "mobilesam_encoder.onnx": "580f5fb648ea1062c0aabc26217aed56921985f03f0cbbd852bba81d760cc749",
  "mobilesam_decoder.onnx": "93915fc7c993ab9d59ab8c9ccd3bce37f7509c81ab4150a74abd4d2abbd8570d",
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
