/**
 * The Arabic sweep. His rule: no Arabic surface may carry an English word outside a written allowlist, because an Arabic card
 * with an English fragment is the same hole as an English refusal in Arabic mode. One check, two passes:
 *
 *   1. every string withholdText.ts returns in Arabic, called with representative inputs, is scanned for Latin words;
 *   2. every string literal in client/src that contains Arabic is scanned the same way, so a surface that builds its own
 *      Arabic sentence instead of asking the table is caught too.
 *
 * The allowlist is written down with a reason per entry. Anything else fails the check and is a string to fix, not a word to add.
 */
import fs from "fs";
import path from "path";
import * as W from "../client/src/lib/withholdText";

/** Latin that is allowed on an Arabic surface, each with the reason it is there. */
const ALLOW: Record<string, string> = {
  PNG: "export format name, printed on the Arabic landing page",
  SVG: "export format name, printed on the Arabic landing page",
  PDF: "report format name",
  FDI: "tooth notation name, a proper noun in both locales",
  mm: "unit symbol; the mm column is labelled mm in Arabic too",
  px: "unit symbol in the English resolution line; the Arabic one says بكسل",
  PD: "pocket-depth / probing-depth abbreviation used in the periodontal rows",
  A: "the confidence grade letter, which is notation and is printed in both locales; the grade line is where it is explained",
  B: "the confidence grade letter, as above",
  C: "the confidence grade letter, as above",
};

/**
 * Remove every `${...}` hole from a source file before its literals are read. A hole can hold a nested template with its own
 * backticks, quotes and braces, so it is walked with a brace counter and a quote state instead of a regular expression: what
 * sits inside a hole is data the surface interpolates, not a word the surface prints.
 */
function stripHoles(src: string): string {
  let out = "";
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "$" && src[i + 1] === "{") {
      let depth = 1;
      let quote: string | null = null;
      i += 2;
      for (; i < src.length && depth > 0; i++) {
        const c = src[i];
        if (quote) {
          if (c === "\\") i++;
          else if (c === quote) quote = null;
          continue;
        }
        if (c === '"' || c === "'" || c === "`") quote = c;
        else if (c === "{") depth++;
        else if (c === "}") depth--;
      }
      out += " ";
      i--;
      continue;
    }
    out += src[i];
  }
  return out;
}

/** Case ids are data the user or the app made, not UI words: LUM-4F2A, or any run of capitals and digits with a dash. */
const DATA_ID = /^[A-Z0-9]{2,}(-[A-Z0-9]{2,})+$/;
/** A whole case id is data: drop it before scanning so its halves are not read as words. */
const DATA_ID_RUN = /\b[A-Z0-9]{2,}(?:-[A-Z0-9]{2,})+\b/g;

const latinWord = /[A-Za-z][A-Za-z0-9]*/g;
let failures = 0;
const seen = new Map<string, string[]>();

function scan(where: string, text: string) {
  for (const m of text.replace(DATA_ID_RUN, " ").matchAll(latinWord)) {
    const w = m[0];
    if (ALLOW[w]) continue;
    if (DATA_ID.test(w)) continue;
    failures++;
    const list = seen.get(w) ?? [];
    if (!list.includes(where)) list.push(where);
    seen.set(w, list);
  }
}

// ---- the check must be able to fail -------------------------------------------------------------------------------------
// A green sweep over a checker that never flags anything proves nothing, so one planted English word is run through the same
// scan first. It is counted separately so it cannot hide a real failure behind the self-test's own expected hit.
{
  const before = failures;
  scan("self-test/planted", "لا قياس للسن measurement 11");
  if (failures !== before + 1) {
    console.error("FAIL: the scan did not flag a planted English word, so the sweep is not a check");
    process.exit(1);
  }
  failures = before;
  seen.clear();
  console.log("self-test: a planted English word is flagged");
}

// ---- pass 1: the strings the table returns, in Arabic ------------------------------------------------------------------
const table: Array<[string, string]> = [
  ["refusalText/not_verified", W.refusalText("not_verified", "ar")],
  ["refusalText/not_found", W.refusalText("not_found", "ar")],
  ["refusalText/not_read", W.refusalText("not_read", "ar")],
  ["refusalText/no_reference", W.refusalText("no_reference", "ar")],
  ["gradeCapReason/all", W.gradeCapReason([11, 12], [21], 8, "ar")],
  ["gradeCapReason/refused-only", W.gradeCapReason([11], [], 8, "ar")],
  ["gradeCapReason/notfound-only", W.gradeCapReason([], [21], 8, "ar")],
  ["gradeCapLine", W.gradeCapLine(W.gradeCapReason([11], [21], 8, "ar"), "ar")],
  ["countLine", W.countLine([13, 14], "ar")],
  ["correctionRefusedText", W.correctionRefusedText([23], "ar")],
  ["readRefusedLine/boxes", W.readRefusedLine(3, "ar")],
  ["readRefusedLine/none", W.readRefusedLine(0, "ar")],
  ["noOutlinesLine", W.noOutlinesLine("ar")],
  ["resolutionLineText/px", W.resolutionLineText(1024, "ar")],
  ["resolutionLineText/none", W.resolutionLineText(null, "ar")],
  ["tableCaption/calibrated", W.tableCaption(true, "ar")],
  ["tableCaption/pixels", W.tableCaption(false, "ar")],
];
const cant = W.cantRefusedRowAr();
table.push(["cantRefusedRowAr/label", cant.label], ["cantRefusedRowAr/value", cant.value], ["cantRefusedRowAr/note", cant.note]);
const pv = W.previewLabels("ar");
table.push(["previewLabels/before", pv.before], ["previewLabels/design", pv.design], ["previewLabels/disclaimer", pv.disclaimer]);
// The share card, on the case that carries every part of it at once: refused teeth, a detected tooth with no row, nothing
// traced, a cap reason, a case id and the resolution line.
const card = W.shareFooterText({
  acceptable: false, tier: "B", capReason: W.gradeCapReason([11], [21], 8, "ar"), caseId: "LUM-4F2A",
  refused: [11, 12], detectedNotMeasured: [13], nothingTraced: true, resolution: W.resolutionLineText(1024, "ar"), lang: "ar",
});
table.push(["shareFooterText/full", card]);
for (const [where, text] of table) scan(where, text);
console.log(`pass 1: ${table.length} Arabic strings from the table`);

// ---- pass 1b: the same strings in English -------------------------------------------------------------------------------
// The Arabic pass proves the Arabic strings carry no English word. It says nothing at all about the English ones, so a sentence
// could be reworded in one locale and not the other and this harness would stay green in both. These are the same calls the
// Arabic table makes, made in English: each must be there, must carry no Arabic character, the three cap reasons must be three
// different sentences (a case that names refused teeth and one that names teeth the finder never found are not the same thing to
// a reader, and the table already refuses to collapse them), and the cap line must carry the reason it was given.
{
  const en = {
    all: W.gradeCapReason([11, 12], [21], 8, "en"),
    refusedOnly: W.gradeCapReason([11], [], 8, "en"),
    notFoundOnly: W.gradeCapReason([], [21], 8, "en"),
  };
  const enLine = W.gradeCapLine(en.all, "en");
  const ar = /[\u0600-\u06FF]/;
  let enFails = 0;
  const english: Array<[string, string]> = [
    ["gradeCapReason/all", en.all],
    ["gradeCapReason/refused-only", en.refusedOnly],
    ["gradeCapReason/notfound-only", en.notFoundOnly],
    ["gradeCapLine", enLine],
  ];
  for (const [where, text] of english) {
    if (!text || !text.trim()) { console.error(`FAIL: ${where} is empty in English`); enFails++; continue; }
    if (ar.test(text)) { console.error(`FAIL: ${where} carries an Arabic character on an English surface`); enFails++; }
  }
  if (new Set([en.all, en.refusedOnly, en.notFoundOnly]).size !== 3) {
    console.error("FAIL: the three English cap reasons are not three different sentences");
    enFails++;
  }
  if (!enLine.includes(en.all)) {
    console.error("FAIL: gradeCapLine does not carry the English reason it was given");
    enFails++;
  }
  failures += enFails;
  console.log(`pass 1b: ${english.length} English strings, ${enFails} failure(s)`);
}

// ---- pass 2: every Arabic string literal in the client ----------------------------------------------------------------
const roots = ["client/src"];
const files: string[] = [];
const walk = (d: string) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
  }
};
for (const r of roots) walk(r);
const arabic = /[\u0600-\u06FF]/;
let literals = 0;
// A crude but honest literal reader: quoted runs and template runs, with ${...} holes dropped so interpolated data (ids,
// numbers, and the English machine reasons the resolver still returns) is not mistaken for a UI word.
for (const f of files) {
  const src = stripHoles(fs.readFileSync(f, "utf8"));
  const re = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
  for (const m of src.matchAll(re)) {
    const raw = m[1] ?? m[2] ?? m[3] ?? "";
    if (!arabic.test(raw)) continue;
    literals++;
    scan(`${f}`, raw);
  }
}
console.log(`pass 2: ${literals} Arabic string literals in ${files.length} files`);

if (failures) {
  console.error(`\nFAIL: ${failures} Latin word(s) on an Arabic surface outside the allowlist`);
  for (const [w, where] of [...seen].sort()) console.error(`  ${w}  <- ${[...new Set(where)].join(", ")}`);
  process.exit(1);
}
console.log("PASS: no Latin word outside the allowlist on any Arabic surface checked");
