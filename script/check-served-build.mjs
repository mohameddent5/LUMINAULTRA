/**
 * The build-stamp gate. Run this before any check against a served build; if the stamp is not the commit just built, the run
 * is about the wrong code and everything it produces is worthless.
 *
 * Usage: node script/check-served-build.mjs http://localhost:PORT <expected-id>
 */
const [url, expected] = process.argv.slice(2);
if (!url || !expected) {
  console.error("usage: node script/check-served-build.mjs <base-url> <expected-build-id>");
  process.exit(64);
}
const res = await fetch(new URL("/build.json", url), { cache: "no-store" }).catch((e) => ({ ok: false, status: String(e) }));
if (!res.ok) {
  console.error(`BUILD-STAMP: no build.json at ${url} (${res.status}) - aborting, the served directory is not a stamped build`);
  process.exit(2);
}
const body = await res.json().catch(() => null);
if (!body || !body.id) {
  console.error("BUILD-STAMP: build.json carries no id - aborting");
  process.exit(2);
}
if (body.id !== expected) {
  console.error(`BUILD-STAMP: served ${body.id}, expected ${expected} - aborting, this run would measure the wrong code`);
  process.exit(3);
}
console.log(`BUILD-STAMP OK: ${body.id}`);
