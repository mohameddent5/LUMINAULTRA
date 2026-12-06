/* S3.5 negative check: a pinned hash that does not match must be refused, not warned about. */
import { readFileSync } from "node:fs";
import { checkModelBytes, MODEL_SHA256 } from "../client/src/lib/modelHash";
let bad = 0; const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log("FAIL", m); } };
const enc = new Uint8Array(readFileSync("client/public/models/mobilesam_encoder.onnx"));
const wasm = new Uint8Array(readFileSync("client/public/ort/ort-wasm-simd-threaded.wasm"));
ok(await checkModelBytes("mobilesam_encoder.onnx", enc) === "ok", "the encoder on disk matches its pinned hash");
ok(await checkModelBytes("ort-wasm-simd-threaded.wasm", wasm) === "ok", "the wasm engine on disk matches its pinned hash");
const tampered = enc.slice(0, 4096); tampered[100] ^= 0xff;
ok(await checkModelBytes("mobilesam_encoder.onnx", tampered) === "mismatch", "a tampered encoder is refused");
const wrongFile = new Uint8Array(1024);
ok(await checkModelBytes("ort-wasm-simd-threaded.wasm", wrongFile) === "mismatch", "wrong bytes for the engine are refused");
ok(await checkModelBytes("not-pinned.onnx", enc) === "unchecked", "an unpinned name reports unchecked, never ok");
ok(Object.keys(MODEL_SHA256).length >= 6, "the engine and both tooth nets are pinned, not only the SAM pair");
console.log(bad ? `${bad} failed` : "model hash check: all checks passed"); process.exit(bad ? 1 : 0);
