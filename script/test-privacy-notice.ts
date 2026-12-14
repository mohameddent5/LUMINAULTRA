/**
 * The privacy sentence a clinician reads has to stay true for the build it is shown in.
 *
 * luminaultra-sandy is the static build (vercel.json builds with VITE_STATIC=1): no /api, no accounts, every
 * saved case in localStorage. On that build "never uploaded" is literally true, and /api/health answers 404.
 * The full build keeps the clinic's records on its own server, so the same words there would be false.
 *
 * This test holds the promise in place: the short guarantee says the photo is read on the device and never
 * uploaded, the archive statement never claims the same thing about a build that stores records server-side,
 * and the old "Test build" caveat does not come back.
 *
 * Run with `npm run test:privacy-notice`.
 */
import { PRIVACY_SHORT, privacyDetail } from "../client/src/lib/privacyNotice";

let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };

console.log("The guarantee");
check("says the photo is read on the device", /on this device/i.test(PRIVACY_SHORT));
check("says it is never uploaded", /never uploaded/i.test(PRIVACY_SHORT));
check("is one sentence", (PRIVACY_SHORT.match(/\./g) ?? []).length === 1);
check("does not call the product a test build or unfinished", !/test build|unfinished|demo|preview build/i.test(PRIVACY_SHORT));

console.log("The Patient files statement, per build");
const stat = privacyDetail(true);
const full = privacyDetail(false);
check("static build: never uploaded", /never uploaded/i.test(stat));
check("static build: says cases stay in this browser", /stay in this browser/i.test(stat));
check("static build: says clearing the browser deletes them", /deletes them/i.test(stat));
check("full build: does not claim nothing reaches the server", !/nothing about a patient is sent/i.test(full));
check("full build: says a saved case is stored in the clinic account", /clinic account on this server/i.test(full));
check("full build: still says the reading itself is on the device", /read on this device/i.test(full));
check("the two builds do not get the same sentence", stat !== full);
for (const [n, t] of [["static", stat], ["full", full]] as const) {
  check(`${n}: carries no internal vocabulary`, !/localStorage|POST|endpoint|api\/|database|JSON/i.test(t));
}

console.log(failed ? `privacy-notice: ${failed} FAILED` : "privacy-notice: all checks passed");
process.exit(failed ? 1 : 0);
