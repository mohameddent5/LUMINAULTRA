import { identifyAnterior } from "../client/src/lib/toothIdentity";
import { buildInventory, inventoryFinding, INDISTINCT_SOLIDITY } from "../client/src/lib/fdiInventory";
import { screen, inventoryOf } from "../client/src/lib/screening";
import { metricStates } from "../client/src/lib/metricStates";

let passed = 0, failed = 0;
const check = (name: string, cond: boolean) => { if (cond) { passed++; console.log("  ok  ", name); } else { failed++; console.log("  FAIL ", name); } };

let id = 0;
const tooth = (cx: number, bw = 40, solidity = 0.95) => ({ id: id++, cx, cy: 100, bx: cx - bw / 2, by: 60, bw, bh: 50, incisalDown: true, solidity });
// a normal six-anterior row: UR 13,12,11 then UL 21,22,23 (image left is the patient's right)
const six = () => [
  tooth(60, 26), tooth(105, 28), tooth(160, 40), // UR canine, lateral, central
  tooth(215, 40), tooth(268, 28), tooth(312, 26), // UL central, lateral, canine
];

console.log("Slot assignment");
{
  const premolar = tooth(770, 56);
  const widths=[61,91,116,116,76,56], centers=[255,364,462,573,663,726];
  const sig=centers.map((cx,i)=>({...tooth(cx,widths[i]),id:100+i}));
  const iden=identifyAnterior([...sig,premolar]);
  check("width signature selects six anterior detections and excludes one-sided premolar",iden.status==="established"&&iden.selected.map(q=>q.tooth.cx).join(",")==="255,364,462,573,663,726"&&!iden.selected.some(q=>q.tooth===premolar));
  check("width signature derives FDI from morphology",iden.selected.map(q=>q.fdi).join(",")==="13,12,11,21,22,23");
  const noCanine=identifyAnterior(sig,{canineTracesUsable:false});
  check("untraceable canine leaves identity unconfirmed without FDI",noCanine.status==="unconfirmed"&&noCanine.selected.every(q=>q.fdi===null));
}
{
  const inv = buildInventory(six(), 187);
  const at = (fdi: number) => inv.slots.find((s) => s.fdi === fdi)!;
  check("six anterior teeth map to slots 13..23", [13, 12, 11, 21, 22, 23].every((f) => at(f).state === "present"));
  check("posterior slots are excluded", inv.slots.length === 6 && !inv.slots.some((s) => s.fdi >= 14 && s.fdi <= 18 || s.fdi >= 24 && s.fdi <= 28));
  check("both centrals present", inv.centralsPresent);
  check("sufficient with 6 anterior slots", inv.sufficient && inv.anteriorPresent === 6);
  check("summary never calls a slot missing", !/missing/.test(inv.summary) && /posterior detections are excluded/.test(inv.summary));
  check("report wording disclaims implant/pontic/restored guessing", /never guessed from a photo/.test(inventoryFinding(inv).note));
}
{
  const inv = buildInventory([tooth(160), tooth(195)], 150);
  check("identity failure does not claim FDI slots",inv.identityStatus==="failed"&&inv.slots.every(s=>s.state==="unknown"));
}
{
  const inv = buildInventory([tooth(60,26),tooth(105,28),tooth(160,40),tooth(215,40),tooth(268,28),tooth(312,26)], 500);
  check("width identity ignores reference distance",inv.identityStatus==="established"&&inv.midX!==null);
}
{
  const t = six();
  t[1].solidity = 0.7; // UR lateral ragged
  const inv = buildInventory(t, 187);
  const at = (fdi: number) => inv.slots.find((s) => s.fdi === fdi)!;
  check("a ragged outline is indistinct, still occupied", at(12).state === "indistinct" && inv.anteriorPresent === 6);
  check("a solid outline is present", INDISTINCT_SOLIDITY <= 0.95 && at(11).state === "present");
}
{
  const t = six();
  t[1].bw = 44; // UR lateral as wide as the central
  t[1].bx = t[1].cx - 22;
  const inv = buildInventory(t, 187);
  check("lateral outside identity signature withholds FDI",inv.identityStatus==="failed"&&inv.slots.every(s=>s.state==="unknown"));
  check("within-band teeth carry no morphology note", inv.slots.find((s) => s.fdi === 11)!.note === undefined);
}
{
  const inv = buildInventory(six().slice(1, 4), 187); // 3 teeth only
  check("3 detections fail closed without FDI",inv.identityStatus==="failed"&&!inv.sufficient&&inv.slots.every(s=>s.state==="unknown"));
}

console.log("Screening row and metric demotion");
{
  const region = { x0: 0, y0: 0 };
  const face: any = { ipl: [{ x: 100, y: 10 }, { x: 280, y: 10 }], mid: [{ x: 187, y: 0 }, { x: 187, y: 200 }], com: [{ x: 90, y: 120 }, { x: 285, y: 120 }], lowerLip: [60, 105, 160, 215, 268, 312].map((x) => ({ x, y: 170 })), mouthInner: [{ x: 90, y: 110 }, { x: 285, y: 110 }], irisPx: 40, marks: { glabella: { x: 187, y: -40 }, subnasale: { x: 187, y: 60 }, stomion: { x: 187, y: 100 }, menton: { x: 187, y: 200 }, upperLip: { x: 187, y: 90 } } };
  const rows = screen({ face, teeth: six(), region });
  const row = rows.find((r) => r.id === "fdi-inventory");
  check("screen() adds the FDI inventory row", !!row);
  check("the inventory row lists the occupied slots", !!row && /11/.test(row.value) && /23/.test(row.value));
  const states = metricStates(rows, null, "posed", inventoryOf({ face, teeth: six(), region }));
  check("full row keeps the midline metric free of slot reasons", !states.find((s) => s.key === "midline")!.reasons.some((r) => /11\/21/.test(r)));
  // slots unassignable (teeth far from the reference): the midline metric abstains with the slot reason
  const far = buildInventory([tooth(300), tooth(350)], 60);
  const rows3 = [{ id: "midline", value: "0.5 mm toward the patient's left", level: "ok", note: "" }];
  const states3 = metricStates(rows3, null, "posed", far);
  const mid = states3.find((s) => s.key === "midline")!;
  check("central slots not occupied demotes the midline metric with the slot reason", mid.state === "abstained" && mid.reasons.some((r) => /11\/21/.test(r)));
  const arc = metricStates([{ id: "smile-arc", value: "consonant", level: "ok", note: "" }], null, "posed", buildInventory(six().slice(0, 4), 187));
  check("fewer than 5 occupied anterior slots demotes the smile arc", arc.find((s) => s.key === "smileArc")!.state === "abstained" && arc.find((s) => s.key === "smileArc")!.reasons.some((r) => /anterior FDI slots/.test(r)));
}

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
