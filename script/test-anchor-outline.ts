/**
 * The design layer's own checks: the form library, the placement, the arch axes, the smile curve and the declared scale.
 *
 * Every assertion here is one that can fail. The ones that matter most:
 *  - a placed form fills the width and height it was given, so the number printed under a tooth is the tooth drawn;
 *  - the axes fan out on a curved arch and stay vertical on a flat one, because that is the difference between the
 *    schematic and a real photograph;
 *  - the smile curve passes through the incisal edges it was fitted to, and in propose mode the edges are moved onto it;
 *  - nothing carries a millimetre figure without the declared sentence beside it.
 */
import {
  DECLARED_CENTRAL_MM,
  DECLARED_SCALE_LINE,
  DECLARED_W_OVER_H,
  FORMS,
  HEIGHT_RATIO,
  KIND_ORDER,
  RED_RATIO,
  archAxes,
  designFromRefs,
  formBox,
  formOutline,
  parabola,
  placeForm,
  halfAt,
  apertureSplit,
  insidePolygon,
  type Pt,
} from "../client/src/lib/anchorOutline";

const fail: string[] = [];
const ok = (cond: boolean, msg: string) => {
  if (!cond) fail.push(msg);
};
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const bbox = (pts: Pt[]) => {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

// 1. THE LIBRARY. Three canonical forms, each a closed polygon whose own space is [-1, 1] across.
for (const kind of ["central", "lateral", "canine"] as const) {
  const pts = formOutline(kind);
  ok(pts.length >= 24, `${kind}: outline has ${pts.length} points, expected at least 24`);
  const box = formBox(kind);
  ok(near(box.x0, -1, 1e-9) && near(box.x1, 1, 1e-9), `${kind}: form spans x ${box.x0.toFixed(3)} to ${box.x1.toFixed(3)}, expected -1 to 1`);
  const first = pts[0];
  const last = pts[pts.length - 1];
  ok(Math.hypot(first.x - last.x, first.y - last.y) > 1e-6, `${kind}: outline repeats its first point, so it is not a closed polygon`);
  // no NaN anywhere
  ok(pts.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)), `${kind}: outline carries a non-finite point`);
}
// the forms are different teeth, not the same shape three times: the canine's edge is far narrower than the central's
const edgeWidth = (kind: "central" | "lateral" | "canine") => {
  const pts = formOutline(kind);
  const edge = pts.filter((q) => q.y <= 1e-9);
  return Math.max(...edge.map((q) => q.x)) - Math.min(...edge.map((q) => q.x));
};
ok(edgeWidth("canine") < edgeWidth("lateral"), `canine edge ${edgeWidth("canine").toFixed(2)} is not narrower than the lateral's ${edgeWidth("lateral").toFixed(2)}`);
ok(edgeWidth("lateral") < edgeWidth("central"), `lateral edge ${edgeWidth("lateral").toFixed(2)} is not narrower than the central's ${edgeWidth("central").toFixed(2)}`);
ok(FORMS.canine.dip > FORMS.central.dip, "the canine's cusp is not deeper than the central's incisal curve");

// 2. PLACEMENT. The incisal PLANE sits on the anchor, the crown rises `height` above it, and the edge's dome or cusp
// hangs below it by the form's own dip. That is what makes the smile curve pass through the corners of every tooth and
// dip under a canine's cusp, instead of the whole arch sitting below the curve.
for (const kind of ["central", "lateral", "canine"] as const) {
  const width = 170;
  const height = width / DECLARED_W_OVER_H;
  const n = 12;
  const anchor = { x: 500, y: 400 };
  const pts = placeForm(kind, { incisal: anchor, width, height, axisRad: 0, n, distalSide: 1 });
  const b = bbox(pts);
  ok(near(b.x1 - b.x0, width, 0.5), `${kind}: placed width ${(b.x1 - b.x0).toFixed(2)} px against ${width} given`);
  ok(near((b.x0 + b.x1) / 2, anchor.x, 0.5), `${kind}: placed outline's centre is ${((b.x0 + b.x1) / 2).toFixed(2)}, anchor was ${anchor.x}`);
  // the cervical margin is `height` above the anchor
  ok(near(anchor.y - b.y0, height, 0.5), `${kind}: crown reaches ${(anchor.y - b.y0).toFixed(2)} px above the anchor against a height of ${height.toFixed(2)}`);
  // the mesial corner sits on the anchor plane, the distal corner is the form's skew higher, and the edge dips below
  const mesial = pts[0];
  const distal = pts[n];
  ok(near(mesial.y, anchor.y, 1e-6), `${kind}: the mesial incisal corner is ${(mesial.y - anchor.y).toFixed(2)} px off the anchor plane`);
  ok(near(anchor.y - distal.y, FORMS[kind].skew * height, 1.0), `${kind}: the distal corner sits ${(anchor.y - distal.y).toFixed(2)} px above the plane against a skew of ${(FORMS[kind].skew * height).toFixed(2)}`);
  ok(distal.y < mesial.y, `${kind}: the distal corner is not higher than the mesial one`);
  // The deepest point of the edge, computed the same way the form builds it: the dip less the distal corner's raise, at
  // whichever sampled u is lowest. This is the exact value, not a tolerance around a guessed one.
  const pf = FORMS[kind];
  let edgeMin = Infinity;
  for (let i = 0; i <= n; i++) {
    const uu = -1 + (2 * i) / n;
    edgeMin = Math.min(edgeMin, -pf.dip * (1 - Math.pow(Math.abs(uu), 2 / Math.max(0.15, pf.corner))) + pf.skew * ((uu + 1) / 2));
  }
  // the edge's dip is a share of the crown's own height: formOutline scales the edge by the same normaliser it divides out
  const dipPx = -edgeMin * height;
  ok(near(b.y1 - anchor.y, dipPx, 0.5), `${kind}: the edge dips ${(b.y1 - anchor.y).toFixed(2)} px below the plane against ${dipPx.toFixed(2)}`);
  // rotation keeps the tooth's own width: measured along its own axis, not across the screen
  const rot = (20 * Math.PI) / 180;
  const r = placeForm(kind, { incisal: anchor, width, height, axisRad: rot, n, distalSide: 1 });
  const along = r.map((q) => ({ x: (q.x - anchor.x) * Math.cos(rot) + (q.y - anchor.y) * Math.sin(rot), y: -(q.x - anchor.x) * Math.sin(rot) + (q.y - anchor.y) * Math.cos(rot) }));
  const rb = bbox(along);
  ok(near(rb.x1 - rb.x0, width, 1.0), `${kind}: rotated 20 deg, width along its own axis is ${(rb.x1 - rb.x0).toFixed(2)} against ${width}`);
}
// The form is a crown, not a box: it narrows toward the gum to about three quarters of its incisal width, and its edge is
// a curve rather than a line.
for (const kind of ["central", "lateral"] as const) {
  const ratio = FORMS[kind].neck / FORMS[kind].edge;
  ok(ratio >= 0.6 && ratio <= 0.8, `${kind}: the cervical width is ${(ratio * 100).toFixed(0)} per cent of the incisal width, expected about three quarters`);
  ok(FORMS[kind].dip > 0.03, `${kind}: the incisal edge's dip is ${FORMS[kind].dip}, so the edge would be a straight line`);
  ok(FORMS[kind].widest < 0.45, `${kind}: the widest point is ${FORMS[kind].widest} of the way up, so the crown does not widen toward the gum`);
}
// the canine is the exception, and anatomically so: it narrows toward its cusp, so its neck is WIDER than its edge
ok(FORMS.canine.neck > FORMS.canine.edge, "the canine's cervical half is not wider than its cusp, so it is not tapering to a cusp");
ok(FORMS.canine.dip > 0.03, "the canine's incisal edge has no cusp");
for (const kind of ["central", "lateral", "canine"] as const) ok(FORMS[kind].dip > 0.03, `${kind}: the incisal edge's dip is ${FORMS[kind].dip}, so the edge would be a straight line`);
// and the asymmetry runs the other way on the other side of the midline
const rightSide = formOutline("central", 12, -1);
const leftSide = formOutline("central", 12, 1);
ok(rightSide[0].y > rightSide[12].y, "with the distal side on the screen-left the left-hand corner is not the higher one");
ok(leftSide[12].y > leftSide[0].y, "with the distal side on the screen-right the right-hand corner is not the higher one");

// 3. THE ARCH AXES. Flat arch: vertical axes. Curved arch: the canines fan out, symmetrically.
const flat: Pt[] = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 100 + i * 100, y: 400 }));
const flatAxes = archAxes(flat);
ok(flatAxes.every((a) => near(a, 0, 1e-6)), `flat arch gave axes ${flatAxes.map((a) => a.toFixed(3)).join(", ")}, expected all 0`);
// a smile arch: the ends turn up (y smaller at the ends), which is what a real photograph shows
const arch: Pt[] = [0, 1, 2, 3, 4, 5].map((i) => {
  const x = 100 + i * 100;
  const t = (x - 350) / 250;
  return { x, y: 400 - 60 * (1 - t * t) };
});
const axes = archAxes(arch);
const deg = (a: number) => (a * 180) / Math.PI;
ok(Math.abs(deg(axes[0])) >= 3, `on a curved arch the canine's axis is ${deg(axes[0]).toFixed(1)} deg from vertical, expected at least 3`);
ok(near(axes[0], -axes[5], 1e-9), `the arch's axes are not symmetric: ${deg(axes[0]).toFixed(2)} and ${deg(axes[5]).toFixed(2)}`);
ok(near(axes[2], -axes[3], 1e-9), `the two centrals do not mirror each other about the arch apex: ${deg(axes[2]).toFixed(2)} and ${deg(axes[3]).toFixed(2)}`);

// 4. THE SMILE CURVE. It recovers a known parabola exactly, and it reports its own worst residual.
const known = (x: number) => 0.0004 * (x - 700) * (x - 700) + 300;
const pts: Pt[] = [400, 500, 600, 700, 800, 900, 1000].map((x) => ({ x, y: known(x) }));
const fit = parabola(pts);
ok(!!fit, "the parabola fit returned nothing for seven points on a parabola");
if (fit) {
  ok(fit.worst < 1e-6, `the fit's worst residual on exact data is ${fit.worst.toExponential(2)} px, expected 0`);
  ok(pts.every((q) => near(fit.at(q.x), known(q.x), 1e-6)), "the fit does not reproduce the parabola it was given");
}
// and it can fail: points off the curve give a non-zero residual
const noisy = pts.map((q, i) => ({ x: q.x, y: q.y + (i % 2 ? 3 : -3) }));
const nfit = parabola(noisy);
ok(!!nfit && nfit.worst > 1, `a noisy set gave a worst residual of ${nfit ? nfit.worst.toFixed(2) : "none"}, expected more than 1 px`);

// 5. THE DESIGN. Six teeth, widths off the declared anchor, each on its own axis, edges on the curve in propose mode.
const refs = {
  midX: 640,
  incisal: [0, 1, 2, 3, 4, 5].map((i) => {
    const x = 640 + (i - 2.5) * 120;
    const t = (x - 640) / 300;
    return { x, y: 430 - 40 * (1 - t * t) };
  }),
  pxPerMm: 20,
  smileHalfPx: 420,
};
const design = designFromRefs(refs, "propose");
ok(design.teeth.length === 6, `the design has ${design.teeth.length} teeth, expected 6`);
ok(design.teeth.every((t) => t.basis === "proportion"), "a tooth does not carry the proportion basis");
ok(design.declared.includes("not a measurement"), "the declared sentence does not say the widths are not a measurement");
ok(DECLARED_SCALE_LINE.includes("8.5"), "the declared sentence does not carry the 8.5 anchor");
for (const t of design.teeth) {
  const want = DECLARED_CENTRAL_MM * RED_RATIO[t.slot];
  ok(near(t.widthMm, want, 1e-9), `${t.kind} width ${t.widthMm.toFixed(3)} mm against the declared ${want.toFixed(3)} mm`);
  ok(near(t.widthPx, t.widthMm * refs.pxPerMm, 1e-9), `${t.kind} width in px is not its mm at the declared scale`);
  ok(near(t.heightPx, ((DECLARED_CENTRAL_MM * refs.pxPerMm) / DECLARED_W_OVER_H) * HEIGHT_RATIO[t.slot], 1e-9), `${t.kind} height is not the declared central height times its own ratio's`);
  const d = Math.hypot(t.zenith.x - t.incisal.x, t.zenith.y - t.incisal.y);
  ok(near(d, t.heightPx, 1e-6), `${t.kind}: the two anchors are ${d.toFixed(2)} px apart, the height is ${t.heightPx.toFixed(2)}`);
  if (design.curve) ok(near(t.incisal.y, design.curve.at(t.incisal.x), 1e-6), `${t.kind}: in propose mode the incisal edge is not on the smile curve`);
  const b = bbox(t.outline);
  ok(b.x1 - b.x0 > t.widthPx * 0.9, `${t.kind}: drawn outline spans ${(b.x1 - b.x0).toFixed(1)} px against a declared ${t.widthPx.toFixed(1)} px width`);
}
const central = design.teeth[2];
ok(near(central.widthMm, DECLARED_CENTRAL_MM, 1e-9), `the central is ${central.widthMm.toFixed(2)} mm, expected the declared ${DECLARED_CENTRAL_MM}`);
// the design fans out: the canines' axes differ from vertical and mirror each other
ok(Math.abs(deg(design.teeth[0].axisRad)) >= 2, `the right canine's axis is ${deg(design.teeth[0].axisRad).toFixed(1)} deg, expected the arch to fan it`);
ok(near(design.teeth[0].axisRad, -design.teeth[5].axisRad, 1e-9), "the two canines do not mirror each other's axis");
// the curve is carried past the last tooth, which is what lets the design meet the smile rather than the teeth
ok(!!design.curveFrom && !!design.curveTo, "the smile curve is not carried out to the corners of the smile");
if (design.curveFrom && design.curveTo) {
  ok(Math.abs(design.curveFrom.x - design.teeth[0].incisal.x) > 100, "the curve's end sits on the canine, not past it");
}

// 6. TRACE. It keeps the edges it was given and says out loud that it is not a trace of these crowns.
const trace = designFromRefs(refs, "trace");
ok(trace.notes.some((n) => n.includes("level 2")), "trace mode does not say that a real trace needs detection");
ok(trace.teeth.every((t, i) => near(t.incisal.y, refs.incisal[i].y, 1e-9)), "trace mode moved the incisal edges onto the curve");

// 7. THE MARGIN. The zenith is the patient's where a margin is found: the crown is drawn up to it and no further, and the
// width is not touched, because the design lengthens a short crown by moving its incisal edge and never by raising the gum.
{
  const noMargin = designFromRefs({ ...refs, margin: [null, null, null, null, null, null] }, "propose");
  ok(
    noMargin.teeth.every((t, i) => t.heightPx === design.teeth[i].heightPx && t.zenithSource === "declared"),
    "a frame with no margins found does not draw the declared crown",
  );
  ok(
    noMargin.teeth.every((t, i) => near(t.zenith.y, design.teeth[i].zenith.y, 1e-9) && near(t.outline[0].x, design.teeth[i].outline[0].x, 1e-9)),
    "declaring every margin as null changed the drawing, so the optional input is not inert",
  );

  const centralSlot = 2;
  const c = design.teeth[centralSlot];
  // a margin at 40 per cent of the declared height above the incisal anchor, straight up the tooth's own axis
  const shortMargin = { x: c.incisal.x - Math.sin(c.axisRad) * c.declaredHeightPx * 0.4, y: c.incisal.y - Math.cos(c.axisRad) * c.declaredHeightPx * 0.4 };
  const withMargin = designFromRefs({ ...refs, margin: KIND_ORDER.map((_, i) => (i === centralSlot ? shortMargin : null)) }, "propose");
  const m = withMargin.teeth[centralSlot];
  ok(near(m.heightPx, c.declaredHeightPx * 0.4, 0.6), `a margin 40 per cent up the crown drew the central ${m.heightPx.toFixed(1)} px tall, expected about ${(c.declaredHeightPx * 0.4).toFixed(1)}`);
  ok(m.zenithSource === "margin", "a margin that cuts the crown short was not recorded as the source of the zenith");
  ok(near(m.widthPx, c.widthPx, 1e-9) && near(m.widthMm, c.widthMm, 1e-9), "the margin changed the tooth's width, which is a proportion and not the patient's");
  ok(near(m.zenith.y, shortMargin.y, 0.6) && near(m.zenith.x, shortMargin.x, 0.6), `the drawn zenith (${m.zenith.x.toFixed(1)}, ${m.zenith.y.toFixed(1)}) is not on the margin given (${shortMargin.x.toFixed(1)}, ${shortMargin.y.toFixed(1)})`);
  ok(withMargin.notes.some((n) => n.includes("does not raise it")), "a clamped crown does not say that the gum is the patient's");
  ok(withMargin.teeth.every((t) => t.heightPx <= t.declaredHeightPx + 1e-9), "a margin made a crown taller than the declared proportion, so the clamp is not a limit");
  // the other five are untouched
  ok(withMargin.teeth.every((t, i) => i === centralSlot || near(t.heightPx, design.teeth[i].heightPx, 1e-9)), "one slot's margin changed another tooth");

  // a margin above the declared crown leaves the drawing alone: there is room, so the proportion stands
  const tallMargin = { x: c.incisal.x - Math.sin(c.axisRad) * c.declaredHeightPx * 1.6, y: c.incisal.y - Math.cos(c.axisRad) * c.declaredHeightPx * 1.6 };
  const roomy = designFromRefs({ ...refs, margin: KIND_ORDER.map((_, i) => (i === centralSlot ? tallMargin : null)) }, "propose");
  ok(near(roomy.teeth[centralSlot].heightPx, c.declaredHeightPx, 1e-9), "a margin with room above the declared crown changed its height");
  ok(roomy.teeth[centralSlot].zenithSource === "declared", "a margin with room above the declared crown was recorded as the zenith's source");

  // a margin below the incisal edge cannot be a cervical margin: it is refused and said so, not used silently
  const bad = { x: c.incisal.x, y: c.incisal.y + 40 };
  const refused = designFromRefs({ ...refs, margin: KIND_ORDER.map((_, i) => (i === centralSlot ? bad : null)) }, "propose");
  ok(near(refused.teeth[centralSlot].heightPx, c.declaredHeightPx, 1e-9), "a margin below the incisal edge was used");
  ok(refused.notes.some((n) => n.includes("cannot be a cervical margin")), "a margin below the incisal edge was dropped without saying so");
}

// 8. THE APERTURE. Nothing is drawn outside it; a crown that crosses it is clipped and reported, and a crown entirely
// outside it is a different fault and is reported as that.
{
  const all = design.teeth.flatMap((t) => t.outline);
  const xs = all.map((q) => q.x);
  const ys = all.map((q) => q.y);
  const full: Pt[] = [
    { x: Math.min(...xs) - 20, y: Math.min(...ys) - 20 },
    { x: Math.max(...xs) + 20, y: Math.min(...ys) - 20 },
    { x: Math.max(...xs) + 20, y: Math.max(...ys) + 20 },
    { x: Math.min(...xs) - 20, y: Math.max(...ys) + 20 },
  ];
  const none = apertureSplit(design.teeth, full);
  ok(none.clipped.length === 0 && none.outside.length === 0, `an aperture round everything reported ${none.clipped.length} clipped and ${none.outside.length} outside`);
  ok(insidePolygon(design.teeth[2].incisal, full), "a point inside the aperture is not read as inside it");
  ok(!insidePolygon({ x: Math.min(...xs) - 40, y: design.teeth[2].incisal.y }, full), "a point outside the aperture is read as inside it");

  // an aperture that stops 10 px below the top of the design and 10 px above its bottom: the crowns at the ends of that
  // range are cut, the ones inside it are not
  const band: Pt[] = [
    { x: Math.min(...xs) - 20, y: Math.min(...ys) + 10 },
    { x: Math.max(...xs) + 20, y: Math.min(...ys) + 10 },
    { x: Math.max(...xs) + 20, y: Math.max(...ys) - 10 },
    { x: Math.min(...xs) - 20, y: Math.max(...ys) - 10 },
  ];
  const split = apertureSplit(design.teeth, band);
  ok(split.clipped.length > 0, "an aperture that cuts every crown reported nothing clipped");
  ok(split.outside.length === 0, "an aperture that contains every crown reported some entirely outside");
  for (const slot of split.clipped) {
    const o = design.teeth[slot].outline;
    ok(o.some((q) => insidePolygon(q, band)) && o.some((q) => !insidePolygon(q, band)), `slot ${slot} was reported clipped without a point on each side of the aperture`);
  }

  // an aperture round one tooth only: that tooth is cut, the rest are entirely outside it
  const one = design.teeth[2].outline;
  const tight: Pt[] = [
    { x: Math.min(...one.map((q) => q.x)) + 2, y: Math.min(...one.map((q) => q.y)) + 2 },
    { x: Math.max(...one.map((q) => q.x)) - 2, y: Math.min(...one.map((q) => q.y)) + 2 },
    { x: Math.max(...one.map((q) => q.x)) - 2, y: Math.max(...one.map((q) => q.y)) - 2 },
    { x: Math.min(...one.map((q) => q.x)) + 2, y: Math.max(...one.map((q) => q.y)) - 2 },
  ];
  const only = apertureSplit(design.teeth, tight);
  ok(only.clipped.includes(2), "the tooth the aperture is round is not reported as clipped");
  ok(only.outside.includes(0) && only.outside.includes(5), "teeth far outside the aperture are not reported as outside it");
  ok(!only.outside.includes(2), "the tooth the aperture is round is also reported as outside it");
}

// 9. CURVATURE. Two shapes the references asked for and a rectangle does not have: the proximal surface tucks in under the
// contact before it meets the cervical line, and the cervical line arcs up toward the root instead of running flat.
{
  let CENTRAL_CURVATURE: { hMid: number; hTaper: number; inside: number; inward: number; height: number } | null = null;
  for (const kind of ["central", "lateral", "canine"] as const) {
    const f = FORMS[kind];
    const n = 24;
    const pts = formOutline(kind, n);
    const width = 160;
    const height = width / DECLARED_W_OVER_H;
    const placed = placeForm(kind, { incisal: { x: 0, y: 0 }, width, height, axisRad: 0, n, distalSide: 1 });
    // The widest point of the right side, and the RIGHT END of the cervical margin: the corner is the margin's outermost
    // point, not its highest one, which is the centre and the zenith.
    const right = placed.filter((q) => q.x > 0);
    const widest = right.reduce((a, b) => (b.x > a.x ? b : a), right[0]);
    // The cervical margin is a run of the polygon in a known place: the incisal edge is the first n+1 points, the right side
    // the next 2n, and the margin the n+1 after that, so the corner is the first of them and the centre is its middle.
    // the incisal edge is the first n+1 points, the right side the next 2n (its last point IS the cervical corner), then the
    // margin's own n points, so the run from the right corner to the left one is n+1 points
    const margin = placed.slice(n + 2 * n, n + 2 * n + n + 1);
    const cervicalCorner = margin[0];
    ok(margin.length === n + 1, `${kind}: the cervical margin run has ${margin.length} points, expected ${n + 1}`);
    ok(near(cervicalCorner.x, width / 2 * f.neck, 1), `${kind}: the cervical corner is at x ${cervicalCorner.x.toFixed(1)} against ${(width / 2 * f.neck).toFixed(1)} for a neck of ${f.neck}`);
    // every point between them, on the outline, ordered by height: the surface is concave inward when it lies inside the
    // chord that joins the two ends
    const between = right
      .filter((q) => q.y < widest.y - 1 && q.y > cervicalCorner.y + 1)
      .sort((a, b) => b.y - a.y);
    let inward = 0;
    for (const q of between) {
      const t = (q.y - widest.y) / (cervicalCorner.y - widest.y);
      const chordX = widest.x + (cervicalCorner.x - widest.x) * t;
      inward = Math.max(inward, chordX - q.x);
    }
    ok(between.length >= 4, `${kind}: only ${between.length} points between the widest point and the cervical corner, so the surface cannot be judged`);
    ok(inward > width * 0.01, `${kind}: the proximal surface lies ${inward.toFixed(2)} px inside the chord from the contact to the cervical corner on a ${width} px wide crown, which is too straight to be an S`);
    // The S itself, asked of the shape rather than of a sampled polygon: at the midpoint between the contact and the cervical
    // margin the half-width has to sit at least 5 per cent inside a straight taper between the same two ends. A taper is the
    // reference, so this separates an S from a straight line without naming a pixel count that could be tuned to a frame.
    const midT = (f.widest + 1) / 2;
    const hMid = halfAt(f, midT);
    const hTaper = 1 + (f.neck - 1) * 0.5;
    const inside = 1 - hMid / hTaper;
    ok(inside > 0.05, `${kind}: at the midpoint the half-width is ${(inside * 100).toFixed(1)} per cent inside a straight taper, which reads as a taper rather than an S`);
    if (kind === "central") CENTRAL_CURVATURE = { hMid, hTaper, inside, inward, height };
    // the cervical line's centre against its corners: the arc up toward the root
    const centre = margin[Math.floor(n / 2)];
    const rise = cervicalCorner.y - centre.y;
    ok(rise > 6, `${kind}: the cervical line rises ${rise.toFixed(1)} px from its corner to its centre on a ${height.toFixed(0)} px tall crown, which reads as a flat line`);
    ok(near(rise, (height * f.scallop) / (1 + f.scallop), 1.5), `${kind}: the cervical line rises ${rise.toFixed(1)} px, expected ${((height * f.scallop) / (1 + f.scallop)).toFixed(1)} px from a scallop of ${f.scallop}`);
    if (kind === "central") {
      console.log(
        `curvature: central half-width at the midpoint ${hMid.toFixed(3)} against a taper's ${hTaper.toFixed(3)} ` +
          `(${(inside * 100).toFixed(1)} per cent inside), proximal surface ${inward.toFixed(2)} px inside its chord on a ` +
          `${width} px crown, cervical line rises ${rise.toFixed(1)} px on a ${height.toFixed(0)} px crown`,
      );
    }
  }
}

// 10. A SHORT ANCHOR ARRAY. The contract is six entries with null for a tooth that was not found. A short array is a
// violation, and the layer fills the slot from the last anchor and SAYS SO rather than quietly inventing a tooth.
{
  const short = designFromRefs({ ...refs, incisal: refs.incisal.slice(0, 4) }, "propose");
  ok(short.teeth.length === 6, `a four-anchor array drew ${short.teeth.length} teeth, expected the six slots to be filled`);
  ok(
    short.notes.some((n) => n.includes("no incisal anchor was supplied")),
    "a four-anchor array filled two slots without saying that nothing was supplied for them",
  );
  const full = designFromRefs(refs, "propose");
  ok(!full.notes.some((n) => n.includes("no incisal anchor was supplied")), "a complete anchor array reported a missing anchor");
}

if (fail.length) {
  console.error("test-anchor-outline: FAIL");
  for (const f of fail) console.error("  - " + f);
  process.exit(1);
}
console.log(
  `test-anchor-outline: ok - ${design.teeth.length} outlines from declared proportions, widths ` +
    `${design.teeth.map((t) => t.widthMm.toFixed(2)).join(", ")} mm on a declared ${DECLARED_CENTRAL_MM} mm central, ` +
    `axes ${design.teeth.map((t) => deg(t.axisRad).toFixed(1)).join(", ")} deg, smile curve worst ` +
    `${design.curve ? design.curve.worst.toFixed(2) : "none"} px`,
);
