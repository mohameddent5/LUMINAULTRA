import { readFileSync } from "node:fs";
import { checkModelBytes, fetchModelBytes } from "../client/src/lib/modelHash";
import { createServer } from "node:http";
let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };
const enc = new Uint8Array(readFileSync("client/public/models/mobilesam_encoder.onnx"));
check("the real encoder matches its pinned hash", (await checkModelBytes("mobilesam_encoder.onnx", enc)) === "ok");
const bad = enc.slice(); bad[1000] ^= 1;
check("one flipped bit is a mismatch", (await checkModelBytes("mobilesam_encoder.onnx", bad)) === "mismatch");
check("the encoder bytes do not pass as the decoder", (await checkModelBytes("mobilesam_decoder.onnx", enc)) === "mismatch");
check("an unlisted file is unchecked, not ok", (await checkModelBytes("other.onnx", enc)) === "unchecked");

// S3.5: the path the dental net and the depth model now take, fetched and checked before ort sees the bytes.
const depth = readFileSync("client/public/models/lumina_depth.onnx");
const tampered = Buffer.from(depth); tampered[500] ^= 1;
const srv = createServer((req, res) => {
  if (req.url === "/good.onnx") { res.writeHead(200, { "content-type": "application/octet-stream" }); res.end(depth); }
  else if (req.url === "/bad.onnx") { res.writeHead(200, { "content-type": "application/octet-stream" }); res.end(tampered); }
  else { res.writeHead(404); res.end("no"); }
});
await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
const good = await fetchModelBytes(`${base}/good.onnx`, "lumina_depth.onnx");
check("a fetched file that matches is ok and returns its bytes", good.check === "ok" && good.bytes.length === depth.length);
const threw = await fetchModelBytes(`${base}/bad.onnx`, "lumina_depth.onnx").then(() => "", (e: Error) => e.message);
check("a fetched file with one flipped byte is refused, not loaded", /SHA-256 does not match/.test(threw));
const missing = await fetchModelBytes(`${base}/none.onnx`, "lumina_depth.onnx").then(() => "", (e: Error) => e.message);
check("a missing file is an error naming the status", /HTTP 404/.test(missing));
srv.close();
console.log(failed ? `modelhash: ${failed} FAILED` : "modelhash: all checks passed");
process.exit(failed ? 1 : 0);
