import { createHash } from "node:crypto"; import { readFileSync, readdirSync } from "node:fs";
const dirs = ["client/public/models/", "client/public/ort/"]; let bad = 0, n = 0;
const sums = readFileSync(dirs[0] + "SHA256SUMS", "utf8").trim().split("\n").map((l) => l.split(/\s+/));
const where = (f) => { for (const d of dirs) { try { readFileSync(d + f); return d; } catch { /* next */ } } return null; };
for (const [h, f] of sums) {
  n++;
  const d = where(f);
  if (!d) { bad++; console.log("MISSING", f); continue; }
  const got = createHash("sha256").update(readFileSync(d + f)).digest("hex");
  if (got !== h) { bad++; console.log("MISMATCH", f); }
}
const src = readFileSync("client/src/lib/modelHash.ts", "utf8");
for (const [h, f] of sums) if (src.includes(`"${f}"`) && !src.includes(h)) { bad++; console.log("modelHash.ts differs from SHA256SUMS for", f); }
// every asset the app names must be pinned: a new model or engine file cannot ship unpinned
const named = new Set();
for (const f of readdirSync("client/src/lib")) {
  if (!f.endsWith(".ts")) continue;
  const t = readFileSync("client/src/lib/" + f, "utf8");
  for (const m of t.matchAll(/(?:models|ort)\/([A-Za-z0-9_.-]+\.(?:onnx|wasm|mjs))/g)) named.add(m[1]);
}
for (const f of named) if (!sums.some(([, s]) => s === f)) { bad++; console.log("UNPINNED asset named by the app:", f); }
console.log(bad ? `${bad} model hash problems` : `model hashes: ${n} pinned files match, ${named.size} assets named by the app are all pinned`);
process.exit(bad ? 1 : 0);
