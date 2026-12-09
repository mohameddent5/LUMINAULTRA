/**
 * A REFUSED CAPTURE MUST NOT PRODUCE A SHAREABLE REPORT - asserted on the decision the page calls, and on the page calling it.
 *
 * The failure this pins: on a 400 px frame the design step refused the photo in its own sentence ("short edge 400 px"), Next stayed
 * enabled, and the share step printed outline counts, offered "Save to patient file" and "Dentist report", and gave a different
 * reason (tooth 13). Two decisions about one photo, disagreeing.
 *
 * The rule: the sentence that refuses the capture is the decision that closes the share step, and the reason the share step prints
 * is that same sentence. This suite drives lib/stepGate, which studio.tsx calls at one place for Next and at every share-step
 * button for its disabled state; the last block asserts the page still routes through it, because a passing function the page does
 * not call proves nothing (the grade line came back once exactly that way).
 *
 * Run with: npm run test:stepgate
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canAdvance, documentActionsClosed, shareClosedLine } from "../client/src/lib/stepGate";

let pass = 0;
const fail: string[] = [];
const ok = (name: string, fn: () => void) => {
  try { fn(); pass++; console.log(`  ok   ${name}`); }
  catch (e) { fail.push(name); console.log(`  FAIL ${name}: ${(e as Error).message}`); }
};

const REFUSAL = "This photo cannot be used: its short edge is 400 px, and a design needs 900 px.";
const base = { step: 2, consent: true, refining: null, samOk: true, captureRefusal: null as string | null };

ok("a refused capture does not advance from the design step, even when everything else passes", () => {
  assert.equal(canAdvance({ ...base, captureRefusal: REFUSAL }), false);
});
ok("the same photo without the refusal advances, so the refusal is the only thing that closed it", () => {
  assert.equal(canAdvance({ ...base }), true);
});
ok("a refused capture closes every share-step action", () => {
  assert.equal(documentActionsClosed(REFUSAL), true);
});
ok("a photo that passed leaves the share-step actions open", () => {
  assert.equal(documentActionsClosed(null), false);
});
ok("the share step prints the refusal's own sentence, then says nothing leaves", () => {
  const line = shareClosedLine(REFUSAL);
  assert.ok(line.startsWith(REFUSAL), `share line must open with the refusal sentence, got: ${line}`);
  assert.ok(/Nothing is saved, reported or shared/.test(line), `share line must say nothing leaves, got: ${line}`);
});
ok("the refusal reason is the one printed, not a second sentence assembled elsewhere", () => {
  // a different refusal must produce a different share line, or the line is a constant dressed as a reason
  const other = "This photo cannot be used: it is too dark to trace an edge (mean 22.0 of 255).";
  assert.notEqual(shareClosedLine(REFUSAL), shareClosedLine(other));
  assert.ok(shareClosedLine(other).startsWith(other));
});
ok("step 0 still needs consent, and a still-refining design still blocks, with no refusal in play", () => {
  assert.equal(canAdvance({ ...base, step: 0, consent: false }), false);
  assert.equal(canAdvance({ ...base, refining: { text: "reading the frame" } }), false);
  assert.equal(canAdvance({ ...base, samOk: false }), false);
});
ok("the page routes Next and every share-step button through that one decision", () => {
  const src = readFileSync(new URL("../client/src/pages/studio.tsx", import.meta.url), "utf8");
  assert.ok(/const canNext = canAdvance\(/.test(src), "studio.tsx must build canNext from canAdvance");
  assert.ok(!/step === 2 \? !refining/.test(src), "studio.tsx must not reassemble the step-2 condition inline");
  // every disabled= that mentions the refusal at all must go through the shared predicate - a button that tests the raw
  // boolean is the same decision written twice, which is the fault this suite exists for
  const mentions = src.match(/disabled=\{[^}]*captureRefusal[^}]*\}/g) ?? [];
  assert.ok(mentions.length >= 4, `expected the save, report, download and share buttons gated, found ${mentions.length}`);
  for (const m of mentions) {
    assert.ok(/documentActionsClosed\(captureRefusal\)/.test(m), `this button gates on the refusal without the shared predicate: ${m}`);
  }
  assert.ok(/data-testid="share-refused"/.test(src), "the share step must print the refusal where the actions are");
  assert.ok(/shareClosedLine\(captureRefusal\)/.test(src), "the share step must print the refusal's own sentence");
});

// ---------------------------------------------------------------- ENUMERATION, NOT A LIST
// The pin above named the buttons I had thought of, and the button I had not thought of - the Report tab's print control -
// walked a refused photo out of a window nobody was watching. So this section does not name controls: it reads the page's
// buttons out of the source, resolves what each one's handler can reach, and requires every handler that can produce a
// document to ask the closed set. A control added tomorrow with a download, a print window or a share in its handler fails
// this suite until it asks too.
{
  // every way a control can hand a document out or put one in the patient file: a window, a print, a file write, a share,
  // an image or PDF built for download, and the patient archive in local storage. A language or theme preference is not a
  // document: the archive is named rather than every local-storage write, so the toggles do not have to ask this set.
  const SINK = /window\.open|window\.print|\.print\(\)|toDataURL|toBlob|createObjectURL|canShare|\.download\s*=|navigator\.share|nav\.share|patientArchive/;
  const FILES = ["client/src/pages/studio.tsx", "client/src/components/DsdFlow.tsx", "client/src/components/ProposedDesign.tsx"];

  /** The opening tag of the button that starts at `at`, by scanning braces and quotes rather than guessing at a regex. */
  const tagAt = (src: string, at: number): string => {
    let i = at, depth = 0, quote: string | null = null;
    while (i < src.length) {
      const ch = src[i];
      if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = null; }
      else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (ch === ">" && depth === 0) return src.slice(at, i + 1);
      i++;
    }
    return src.slice(at);
  };
  /** The balanced `{...}` expression that follows `marker` inside `tag`, or "" when the marker is not there. */
  const exprAfter = (tag: string, marker: string): string => {
    const k = tag.indexOf(marker);
    if (k < 0) return "";
    let i = k + marker.length, depth = 1, quote: string | null = null;
    const from = i;
    while (i < tag.length && depth > 0) {
      const ch = tag[i];
      if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = null; }
      else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") depth--;
      i++;
    }
    return tag.slice(from, i - 1);
  };
  /** The body of a handler defined in this file: from its definition, brace-matched, so indentation cannot cut it short. */
  const handlerBody = (src: string, name: string): string => {
    const at = new RegExp(`(?:const|function|async function)\\s+${name}\\b`).exec(src);
    if (!at) return "";
    const open = src.indexOf("{", at.index);
    if (open < 0) return "";
    let i = open, depth = 0, quote: string | null = null;
    while (i < src.length) {
      const ch = src[i];
      if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = null; }
      else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "{") depth++;
      else if (ch === "}") { depth--; if (depth === 0) return src.slice(open, i + 1); }
      i++;
    }
    return src.slice(open);
  };

  // THE ONE EXCLUSION, and it is asserted rather than trusted: "load a sample" READS a photograph the app ships with. It is not
  // an export, so it cannot leak a refused photo - and if it ever grows a download or an object URL, the assertion below fails.
  const READS_ONLY = new Set(["load-sample"]);
  const found: { file: string; id: string; sink: string; gated: boolean }[] = [];
  for (const file of FILES) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    for (let at = src.indexOf("<button"); at >= 0; at = src.indexOf("<button", at + 7)) {
      const tag = tagAt(src, at);
      const id = /data-testid="([^"]+)"/.exec(tag)?.[1] ?? `(no testid: ${tag.slice(0, 48).replace(/\s+/g, " ")})`;
      const onClick = exprAfter(tag, "onClick={");
      // every function the handler can reach: the inline expression itself, and each named call it makes
      const reach = [onClick];
      // a handler passed by name (onClick={save}) is a reference, not a call: resolve it too
      if (/^[a-zA-Z_$][\w$]*$/.test(onClick.trim())) reach.push(handlerBody(src, onClick.trim()));
      for (const m of onClick.matchAll(/\b([a-zA-Z_$][\w$]*)\s*\(/g)) {
        if (["if", "return", "await", "void", "Math", "String", "Number", "Boolean"].includes(m[1])) continue;
        reach.push(handlerBody(src, m[1]));
      }
      const sink = reach.map((b) => SINK.exec(b)?.[0]).find(Boolean);
      if (!sink) continue;
      if (READS_ONLY.has(id)) {
        // an object URL is not an exit: it is a URL for an <img> the page is showing. A file written, a window opened or a
        // share sheet raised is an exit, and a control on the read-only list may have none of those.
        const exits = reach.some((b) => /window\.open|window\.print|\.print\(\)|\.download\s*=|canShare|share\(/.test(b));
        assert.ok(!exits, `${id} is on the read-only list but its handler can hand a document out`);
        continue;
      }
      found.push({ file, id, sink, gated: /documentActionsClosed\(/.test(tag) });
    }
  }
  console.log(`\n  controls whose handler can produce a document (${found.length}):`);
  for (const f of found) console.log(`     ${f.gated ? "closed " : "OPEN   "} ${f.id}  [${f.sink}]  ${f.file}`);

  ok("every control that can produce a document asks the closed set", () => {
    assert.ok(found.length >= 8, `the enumeration found only ${found.length} controls, so it is not seeing the page`);
    const open = found.filter((f) => !f.gated);
    assert.deepEqual(open.map((f) => `${f.id} in ${f.file}`), [], "these controls can produce a document on a refused capture");
  });
  ok("the report tab's print control is one of them, found rather than remembered", () => {
    assert.ok(found.some((f) => f.id === "report-print"), "the print control must be found by the enumeration");
  });
  ok("the design panel's two image exports are in the set", () => {
    for (const id of ["export-png", "export-svg"]) assert.ok(found.some((f) => f.id === id), `${id} was not found`);
  });
  ok("the trace tab's own exports cannot be reached while the capture is refused", () => {
    // RefLinesEditor and ContourEditor carry their own exports and are not gated one by one: the tab that renders them is not
    // rendered at all under a refusal, which is a stronger closure than a disabled button, so this asserts the stronger fact.
    const src = readFileSync(new URL("../client/src/components/DsdFlow.tsx", import.meta.url), "utf8");
    assert.ok(/hidden=\{step !== "trace"\}[^>]*>\{input\.captureRefusal \? null :/.test(src), "the trace tab must not render its editors under a refusal");
  });
}

console.log(`\nstep-gate: ${pass} passed, ${fail.length} failed`);
if (fail.length) { for (const f of fail) console.log(`  FAILED ${f}`); process.exit(1); }
