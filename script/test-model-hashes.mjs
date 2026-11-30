import { createHash } from "node:crypto"; import { readFileSync } from "node:fs";
const d = "client/public/models/"; let bad = 0, n = 0;
for (const l of readFileSync(d + "SHA256SUMS", "utf8").trim().split("\n")) {
  const [h, f] = l.split(/\s+/); n++;
  const got = createHash("sha256").update(readFileSync(d + f)).digest("hex");
  if (got !== h) { bad++; console.log("MISMATCH", f); }
}
console.log(bad ? `${bad} model hash mismatches` : `model hashes: ${n} files match SHA256SUMS`); process.exit(bad ? 1 : 0);
