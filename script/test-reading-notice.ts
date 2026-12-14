/**
 * A dentist must never read the reading's own trace.
 *
 * On image-9c22e44b the refusal area printed "pass 768x1024: refused, only 1 tooth/teeth in the row (3 needed) ...
 * 97 candidates, 123 decoder calls ... provider webgpu for 28157093 B model" straight into the sentence a clinician
 * reads. That is engineer's output: it reads as a broken product and tells a dentist nothing they can act on.
 *
 * Every dentist-facing string for a failed reading now lives in client/src/lib/readingNotice.ts, and the trace goes
 * behind a collapsed "Technical details" expander. This test holds both halves: the sentences stay plain, and the
 * trace is still produced in full so we can still diagnose a failure.
 *
 * Run with `npm run test:reading-notice`.
 */
import {
  TECHNICAL_LABEL, READING_NOT_SEPARATED, FAST_MODE_HINT, READING_TOO_LONG, READING_ENGINE_FAILED,
  PHOTO_UNREADABLE, REPORT_BUILD_FAILED, readingNotSeparated, technicalTrace,
} from "../client/src/lib/readingNotice";

let failed = 0;
const check = (n: string, ok: boolean) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };

/** Vocabulary that only makes sense to whoever wrote the reader. Word-bounded so "sometimes" is not "ms". */
const INTERNAL = [
  /\bpass(es)?\b/i, /\bcandidate/i, /\bdecoder\b/i, /\bprovider\b/i, /\bwebgpu\b/i, /\bwasm\b/i, /\bonnx\b/i,
  /\bworker\b/i, /\bregion\b/i, /\bmask\b/i, /\btensor/i, /\bmodel\b/i, /\bMB\b/, /\bbytes?\b/i, /\bpx\b/i,
  /\bresolution\b/i, /\battempt/i, /\btrace\b/i, /\bstack\b/i, /\bundefined\b/i, /\bNaN\b/, /\bnull\b/i,
  /\bexception\b/i, /\brefused\b/i, /\bhttp\b/i, /\bjson\b/i, /\bgrid\b/i, /\bencoder\b/i, /\bpool\b/i,
  /\b\d+x\d+\b/, /\.(ts|tsx|js)\b/, /\b[a-z]+_[a-z_]+\b/,
];

const dentist = {
  "reading not separated": readingNotSeparated(false),
  "reading not separated, Fast mode": readingNotSeparated(true),
  "reading too long": READING_TOO_LONG,
  "reading engine failed": READING_ENGINE_FAILED,
  "photo unreadable": PHOTO_UNREADABLE,
  "report build failed": REPORT_BUILD_FAILED,
};
/** the ones that stand where a design would have been, so they have to say why there is none */
const readingFailures = ["reading not separated", "reading not separated, Fast mode", "reading too long", "reading engine failed"];

console.log("Dentist-facing sentences carry no internal vocabulary");
for (const [name, text] of Object.entries(dentist)) {
  const hits = INTERNAL.filter((re) => re.test(text)).map(String);
  check(`${name}: no internal vocabulary${hits.length ? ` (found ${hits.join(", ")})` : ""}`, hits.length === 0);
  check(`${name}: is a sentence, under 320 characters`, text.length > 40 && text.length < 320 && text.trim().endsWith("."));
  if (readingFailures.includes(name)) check(`${name}: says no design is drawn`, /no design is drawn/i.test(text));
}

console.log("The sentences say what to do next");
check("not-separated names a retake or another photo", /retake|choose a different photo/i.test(READING_NOT_SEPARATED));
check("too-long names a retake or another try", /retake|try again/i.test(READING_TOO_LONG));
check("engine-failed names a reload", /reload the page/i.test(READING_ENGINE_FAILED));
check("unreadable names a retake or another photo", /retake|choose a different photo/i.test(PHOTO_UNREADABLE));
check("Fast mode hint is appended only in Fast mode",
  readingNotSeparated(true).endsWith(FAST_MODE_HINT) && !readingNotSeparated(false).includes("Fast mode"));

console.log("The trace survives, for us");
const trace = technicalTrace([
  "pass 768x1024: refused, only 1 tooth/teeth in the row (3 needed)",
  undefined,
  "  ",
  "provider webgpu for 28157093 B model",
]);
check("the trace keeps every non-empty line", trace.split("\n").length === 2);
check("the trace keeps the numbers we need to diagnose a failure", /768x1024/.test(trace) && /webgpu/.test(trace));
check("an empty trace stays empty, so the expander does not open on nothing", technicalTrace([undefined, ""]) === "");
check("the expander has a plain label", TECHNICAL_LABEL === "Technical details");

console.log(failed ? `reading-notice: ${failed} FAILED` : "reading-notice: all checks passed");
process.exit(failed ? 1 : 0);
