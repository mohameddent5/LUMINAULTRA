/**
 * Regression: the drawn crown's cervical edge must sit on the gum margin, not on the SAM mask top.
 *
 * Measured on image-6a3328bb (live, production 89a9297): all six drawn crowns started 16 to 37 px above the first
 * gum-to-tooth step in the same column, 9 to 20% of crown height. The cause is that the drawn outline was the mask
 * contour, and the mask top sits above the anatomical cervical line by 5% (central), 9.5% (lateral) and 14% (canine)
 * of crown height on his own labelled photos (CERVICAL_BIAS_POS in proposedOutline.ts).
 *
 * Run with `npm run test:design-margin`.
 */
import { placeCervicalEdge, outlineSentence } from "../client/src/lib/autoDesign";

let failed = 0;
const check = (n: string, ok: boolean, extra = "") => { console.log(`  ${ok ? "ok  " : "FAIL"} ${n}${extra ? ` (${extra})` : ""}`); if (!ok) failed++; };

// a crown: 100 wide, 200 tall, top at y=0, incisal edge at y=200, with a cervical scallop at the top
const crown = (): { x: number; y: number }[] => {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= 10; i++) pts.push({ x: i * 10, y: 0 });            // mask top, flat
  for (let i = 1; i <= 10; i++) pts.push({ x: 100, y: i * 20 });
  for (let i = 9; i >= 0; i--) pts.push({ x: i * 10, y: 200 });
  for (let i = 9; i >= 1; i--) pts.push({ x: 0, y: i * 20 });
  return pts;
};
const top = (p: { x: number; y: number }[]) => Math.min(...p.map((q) => q.y));
const bottom = (p: { x: number; y: number }[]) => Math.max(...p.map((q) => q.y));

// 1. a traced gum margin 24 px below the mask top: the drawn top moves onto it, the incisal edge does not move
{
  const r = placeCervicalEdge(crown(), [{ x: 20, y: 24 }, { x: 50, y: 22 }, { x: 80, y: 26 }], 2, 24);
  check("measured margin is used", r.from === "measured");
  check("top lands on the margin", Math.abs(top(r.draw) - 24) < 2.5, `top ${top(r.draw).toFixed(1)}`);
  check("incisal edge does not move", Math.abs(bottom(r.draw) - 200) < 0.01);
  check("shift is reported", Math.abs(r.shiftPx - 24) < 2.5, `${r.shiftPx} px`);
}

// 2. no traced margin: the measured bias for that position moves the top down, and the tooth says it was estimated
{
  const central = placeCervicalEdge(crown(), null, 2);
  check("central fallback is estimated", central.from === "estimated");
  check("central fallback moves 5% of the crown", Math.abs(top(central.draw) - 10) < 1, `top ${top(central.draw).toFixed(1)}`);
  const canine = placeCervicalEdge(crown(), null, 0);
  check("canine fallback moves 14% of the crown", Math.abs(top(canine.draw) - 28) < 1, `top ${top(canine.draw).toFixed(1)}`);
  check("canine fallback is deeper than central", top(canine.draw) > top(central.draw));
}

// 3. a "margin" sitting at the mask top is not a margin: it would draw the crown into the gum again
{
  const r = placeCervicalEdge(crown(), [{ x: 20, y: 1 }, { x: 50, y: 0 }, { x: 80, y: 2 }], 2);
  check("margin at the mask top is refused", r.from === "estimated");
  check("refused margin still moves the top down", top(r.draw) > 5);
}

// 4. a "margin" deeper than 45% of the crown is not a margin either (that is a line through the crown)
{
  const r = placeCervicalEdge(crown(), [{ x: 20, y: 120 }, { x: 50, y: 130 }, { x: 80, y: 125 }], 2);
  check("margin through the crown is refused", r.from === "estimated");
}

// 5. a tiny crown is left alone rather than divided by a height it does not have
{
  const tiny = crown().map((p) => ({ x: p.x * 0.05, y: p.y * 0.02 }));
  const r = placeCervicalEdge(tiny, null, 2);
  check("tiny crown is left alone", r.shiftPx === 0);
}

// 6. the sentence says what the outline is and where its gum edge came from
{
  const traced = outlineSentence({ draw: [{ x: 0, y: 0 }], marginFrom: "measured" });
  check("measured sentence names the photo", /this tooth in the photo/.test(traced) && /margin measured on the photo/.test(traced), traced);
  const est = outlineSentence({ draw: [{ x: 0, y: 0 }], marginFrom: "estimated", marginShiftPx: 24 });
  check("estimated sentence gives the px and direction", /margin estimated/.test(est) && /24 px down/.test(est), est);
  const templ = outlineSentence({ marginFrom: "estimated", marginShiftPx: 0 });
  check("template sentence says proportions", /proportions, not this tooth/.test(templ), templ);
  const none = outlineSentence({ draw: [{ x: 0, y: 0 }] });
  check("unadjusted sentence is plain", /margin not adjusted/.test(none), none);
}

// 7. the traced points are corroboration only: a "margin" that is the mask top is refused, and a measurement that
//    disagrees with them by more than 12% of the crown falls back to the bias rather than to either
{
  const atMaskTop = placeCervicalEdge(crown(), [{ x: 20, y: 1 }, { x: 50, y: 0 }, { x: 80, y: 2 }], 2, null);
  check("traced points at the mask top fall back to the bias", atMaskTop.from === "estimated" && Math.abs(top(atMaskTop.draw) - 10) < 1, `top ${top(atMaskTop.draw).toFixed(1)}`);
  const agree = placeCervicalEdge(crown(), [{ x: 20, y: 25 }, { x: 50, y: 24 }, { x: 80, y: 26 }], 2, 24);
  check("a measurement the trace agrees with is used", agree.from === "measured" && Math.abs(top(agree.draw) - 24) < 2);
  const disagree = placeCervicalEdge(crown(), [{ x: 20, y: 30 }, { x: 50, y: 30 }, { x: 80, y: 30 }], 2, 70);
  check("a measurement the trace contradicts falls back to the bias", disagree.from === "estimated" && Math.abs(top(disagree.draw) - 10) < 1, `top ${top(disagree.draw).toFixed(1)}`);
}

console.log(failed === 0 ? "\ndesign margin: all checks passed" : `\ndesign margin: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
