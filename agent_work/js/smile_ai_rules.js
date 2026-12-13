/* dentist_rules.js: hard-coded smile design knowledge.
   Units: mm and degrees. Frontal view. x+ = viewer's right (patient's left), y+ = downward (incisal).
   Values are textbook / literature averages and design targets, NOT patient measurements.
   Verify them against your own references before clinical use. */
(function (root) {
'use strict';

/* 1. CROWN DIMENSIONS (Wheeler's averages)
      len = cervico-incisal, md = mesiodistal, mdc = mesiodistal at cervix, fl = faciolingual
      tip / torque = Andrews crown angulation / inclination */
const T = (len, md, mdc, fl, tip, torque, form, name) => ({len, md, mdc, fl, tip, torque, form, name});
const TEETH = {
  11: T(10.5, 8.5, 7.0, 7.0, 5,   7, 'central',  'central incisor'),
  12: T( 9.0, 6.5, 5.0, 6.0, 9,   3, 'lateral',  'lateral incisor'),
  13: T(10.0, 7.5, 5.5, 8.0, 11, -7, 'canine',   'canine'),
  14: T( 8.5, 7.0, 5.0, 9.0, 2,  -7, 'premolar', 'first premolar'),
  15: T( 8.5, 7.0, 5.0, 9.0, 2,  -7, 'premolar', 'second premolar'),
  16: T( 7.5,10.0, 8.0,11.0, 5,  -9, 'molar',    'first molar'),
  17: T( 7.0, 9.0, 7.0,11.0, 5,  -9, 'molar',    'second molar'),
  31: T( 9.0, 5.0, 3.5, 6.0, 2,  -1, 'lowerIncisor', 'lower central incisor'),
  32: T( 9.5, 5.5, 4.0, 6.5, 2,  -1, 'lowerIncisor', 'lower lateral incisor'),
  33: T(11.0, 7.0, 5.5, 7.5, 5, -11, 'canine',   'lower canine'),
  34: T( 8.5, 7.0, 5.0, 7.5, 2, -17, 'premolar', 'lower first premolar'),
  35: T( 8.0, 7.0, 5.0, 8.0, 2, -22, 'premolar', 'lower second premolar'),
  36: T( 7.5,11.0, 9.0,10.5, 2, -30, 'molar',    'lower first molar'),
  37: T( 7.0,10.5, 8.0,10.0, 2, -35, 'molar',    'lower second molar')
};
for (let n = 1; n <= 7; n++) { TEETH[20 + n] = TEETH[10 + n]; TEETH[40 + n] = TEETH[30 + n]; }

/* 2. OUTLINES in a unit box. x: 0 = mesial, 1 = distal. y: 0 = gingival zenith, 1 = incisal.
      start point, then cubic Beziers [c1x,c1y,c2x,c2y,x,y]. Segment 0 ends at the zenith. */
const FORMS = {
  central: {start:[.20,.13], seg:[[.33,.04,.44,0,.57,0],[.73,0,.86,.11,.90,.25],[.96,.44,1,.62,1,.78],[1,.93,.95,.99,.83,.995],[.62,1.005,.32,.99,.09,1],[.025,1,0,.975,0,.92],[0,.7,.07,.4,.20,.13]]},
  lateral: {start:[.19,.14], seg:[[.30,.04,.42,0,.53,0],[.71,0,.84,.11,.89,.26],[.96,.44,1,.57,.99,.72],[.98,.91,.87,.98,.68,.99],[.50,1,.32,.99,.20,.985],[.07,.97,.01,.91,.005,.82],[0,.6,.07,.34,.19,.14]]},
  canine:  {start:[.16,.15], seg:[[.28,.04,.41,0,.55,0],[.72,0,.85,.11,.90,.25],[.97,.4,1,.5,.99,.62],[.97,.76,.87,.82,.77,.875],[.68,.93,.58,1,.48,1],[.36,.99,.2,.91,.08,.86],[-.04,.78,.01,.38,.16,.15]]},
  premolar:{start:[.18,.14], seg:[[.30,.04,.4,0,.52,0],[.68,0,.82,.1,.88,.24],[.97,.42,1,.58,.97,.72],[.93,.86,.72,.92,.62,.95],[.55,.99,.45,1.01,.38,.96],[.2,.88,.02,.84,.02,.66],[.01,.46,.08,.27,.18,.14]]},
  molar:   {start:[.12,.14], seg:[[.24,.04,.38,0,.50,0],[.66,0,.84,.06,.91,.2],[.99,.4,1,.6,.97,.78],[.93,.94,.8,1,.7,.95],[.6,.9,.52,.84,.47,.9],[.36,1.02,.06,1.01,.03,.8],[0,.55,.03,.3,.12,.14]]},
  lowerIncisor:{start:[.18,.13], seg:[[.3,.04,.4,0,.5,0],[.62,0,.74,.05,.82,.14],[.92,.42,.99,.7,1,.9],[1,.97,.96,1,.9,1],[.65,1,.35,1,.1,1],[.04,1,0,.97,0,.9],[.01,.7,.08,.42,.18,.13]]}
};

/* 3. SURFACE ANATOMY in the same unit box (polylines) */
const ANATOMY = {
  central: {mesialLineAngle:[[.20,.18],[.15,.5],[.14,.9]], distalLineAngle:[[.82,.2],[.85,.55],[.83,.9]], developmentalGrooves:[[[.36,.45],[.35,.93]],[[.65,.45],[.66,.93]]], cervicalThird:.33, incisalThird:.67},
  lateral: {mesialLineAngle:[[.22,.2],[.17,.5],[.17,.88]], distalLineAngle:[[.80,.22],[.82,.55],[.78,.86]], developmentalGrooves:[[[.37,.5],[.36,.9]],[[.64,.5],[.65,.9]]], cervicalThird:.33, incisalThird:.67},
  canine:  {mesialLineAngle:[[.22,.2],[.14,.55],[.13,.84]], distalLineAngle:[[.78,.2],[.84,.5],[.80,.8]], labialRidge:[[.54,.05],[.50,.5],[.48,.98]], cervicalThird:.33, incisalThird:.67},
  premolar:{labialRidge:[[.52,.05],[.47,.5],[.47,.95]]},
  molar:   {buccalGroove:[[.47,.45],[.47,.88]]},
  lowerIncisor:{}
};

/* 4. ESTHETIC RULES. min/max = acceptable band, ideal = default target */
const RULES = {
  centralWH:      {min:.75, ideal:.80, max:.85},   // width / length of central
  RED:            {min:.62, ideal:.70, max:.80},   // Ward: recurring esthetic dental proportion
  lateralStep:    {min:.5,  ideal:.75, max:1.0},   // lateral incisal edge above central, mm
  lateralGingiva: {min:0,   ideal:.5,  max:1.0},   // lateral zenith coronal to central-canine line, mm
  smileArc:       {min:0,   ideal:.5,  max:2.0},   // canine edge rise above central, mm
  zenithDistal:   {central:1.0, lateral:.4, canine:0, premolar:0}, // Chu 2009, mm distal of midline
  papilla:        {min:.35, ideal:.40, max:.45},   // papilla height / central crown length
  connector:      [.50,.40,.30],                   // 50-40-30: 11-21, 11-12, 12-13 (of central length)
  gingivalDisplay:{max:3},                         // mm visible above the zeniths
  midlineShift:   {max:2},                         // mm from facial midline
  midlineCant:    {max:2},                         // degrees from facial vertical
  occlusalCant:   {max:2}                          // degrees from interpupillary line
};
const STYLES = { ovoid:{cervical:1, corner:0}, square:{cervical:1.12, corner:-.5}, triangular:{cervical:.86, corner:-.2} };

/* 5. EYES: calibration and facial reference lines from clicked landmarks (photo pixels) */
function calibrate(p1, p2, knownMm) { return Math.hypot(p2.x-p1.x, p2.y-p1.y) / knownMm; } // px per mm
function facialFrame({pupilR, pupilL, glabella, philtrum}) {
  const deg = r => r*180/Math.PI;
  const interpupillaryDeg = deg(Math.atan2(pupilL.y-pupilR.y, pupilL.x-pupilR.x));
  const midlineDeg = deg(Math.atan2(glabella.x-philtrum.x, philtrum.y-glabella.y));
  return {interpupillaryDeg, midlineDeg, midlineX: philtrum.x};
}

/* 6. HANDS: build the design */
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const DEFAULTS = {centralWidth:8.6, wh:RULES.centralWH.ideal, red:RULES.RED.ideal, style:'ovoid',
  smileArc:RULES.smileArc.ideal, lateralStep:RULES.lateralStep.ideal, lateralGingiva:RULES.lateralGingiva.ideal,
  cant:0, midlineShift:0, teethPerSide:5};

function outline(tooth, style) {
  const f = FORMS[tooth.form], st = STYLES[style];
  const s = f.seg.map(a => a.slice());
  const zx = clamp(.5 + (RULES.zenithDistal[tooth.form] || 0) / tooth.width, .35, .66);
  s[0][4] = zx; s[0][2] = zx - .13; s[1][0] = zx + .16;
  const widen = (x,y) => y < .5 ? clamp(.5 + (x-.5)*(1 + (st.cervical-1)*(1-2*y)), 0, 1) : x;
  const start = [widen(f.start[0], f.start[1]), f.start[1]];
  s.forEach(a => { for (let i=0;i<6;i+=2) a[i] = widen(a[i], a[i+1]); });
  return {start, seg:s, zenithX:zx};
}

function design(input = {}) {
  const p = Object.assign({}, DEFAULTS, input);
  const L = p.centralWidth / p.wh;
  const ratio = [1, p.red, p.red**2*1.12, p.red**3*1.35, p.red**4*1.5];  // apparent widths
  const widths = ratio.slice(0, p.teethPerSide).map(r => r*p.centralWidth);
  const canineMid = widths[0] + widths[1] + widths[2]/2;
  const teeth = [];
  for (const side of [-1, 1]) {            // -1 = patient's right (quadrant 1), +1 = quadrant 2
    let x = 0;
    widths.forEach((w, i) => {
      const fdi = (side < 0 ? 10 : 20) + i + 1, ref = TEETH[fdi], mid = x + w/2;
      const rise = p.smileArc * (i === 0 ? 0 : (mid/canineMid)**2) + [0, p.lateralStep, 0, .8, 1.4][i];
      const zenithY = -L + [0, p.lateralGingiva, 0, 1.0, 1.6][i];
      const edgeY = -rise, length = edgeY - zenithY;
      const t = {fdi, name:ref.name, form:ref.form, side, width:w, length, anatomicWidth:ref.md, tip:ref.tip, torque:ref.torque, x, edgeY, zenithY};
      const o = outline(t, p.style);
      // place unit box in mm, apply crown tip (gingival end leans distal), mirror, cant, midline
      const shear = Math.tan(t.tip*Math.PI/180);   // gingival end distal, incisal edge stays put
      const cc = Math.cos(p.cant*Math.PI/180), cs = Math.sin(p.cant*Math.PI/180);
      const place = (u,v) => {
        const dx = (u-.5)*w, dy = (v-1)*length;
        const X = side*(x + w/2 + dx - dy*shear), Y = edgeY + dy;
        return [X*cc - Y*cs + p.midlineShift, X*cs + Y*cc];
      };
      const sp = place(...o.start);
      t.path = 'M' + sp.join(' ') + o.seg.map(a => ' C' + [0,2,4].map(k => place(a[k],a[k+1]).join(' ')).join(' ')).join('') + ' Z';
      t.zenith = place(o.zenithX, 0);
      t.incisalCenter = place(.5, 1);
      t.anatomy = {};
      for (const [key, val] of Object.entries(ANATOMY[ref.form])) {
        if (!Array.isArray(val)) continue;
        const lines = Array.isArray(val[0][0]) ? val : [val];
        t.anatomy[key] = lines.map(l => l.map(q => place(...q)));
      }
      if (i < 3) t.mesialConnectorMm = RULES.connector[i] * L;
      teeth.push(t); x += w;
    });
  }
  return {params:p, centralLength:L, papillaMm:RULES.papilla.ideal*L, teeth};
}

/* 7. EYES AGAIN: criticise a design like a dentist would.
      face = {midlineShift, midlineDeg, interpupillaryDeg, gingivalDisplay, lipArcMm} (all optional) */
function evaluate(d, face = {}) {
  const out = [], p = d.params;
  const band = (label, v, r, unit='') => { if (v < r.min-1e-9 || v > r.max+1e-9) out.push({rule:label, value:+v.toFixed(2), allowed:`${r.min} to ${r.max}${unit}`}); };
  const max = (label, v, m, unit) => { if (v !== undefined && Math.abs(v) > m) out.push({rule:label, value:+v.toFixed(2), allowed:`within ${m}${unit}`}); };
  band('central width/length', p.wh, RULES.centralWH);
  band('RED proportion', p.red, RULES.RED);
  band('lateral incisal step', p.lateralStep, RULES.lateralStep, ' mm');
  band('lateral gingival level', p.lateralGingiva, RULES.lateralGingiva, ' mm');
  band('smile arc', p.smileArc, RULES.smileArc, ' mm');
  max('midline shift', face.midlineShift ?? p.midlineShift, RULES.midlineShift.max, ' mm');
  if (face.midlineDeg !== undefined) max('midline cant', p.cant - face.midlineDeg, RULES.midlineCant.max, ' deg');
  if (face.interpupillaryDeg !== undefined) max('occlusal cant', p.cant - face.interpupillaryDeg, RULES.occlusalCant.max, ' deg');
  if (face.gingivalDisplay > RULES.gingivalDisplay.max) out.push({rule:'gingival display', value:face.gingivalDisplay, allowed:'up to 3 mm'});
  if (face.lipArcMm !== undefined && Math.abs(p.smileArc-face.lipArcMm) > .75) out.push({rule:'smile arc vs lower lip', value:p.smileArc, allowed:`${face.lipArcMm} +/- 0.75 mm`});
  return out;
}

/* design from the face, clamped into the acceptable bands */
function autoDesign(input = {}, face = {}) {
  const p = Object.assign({}, DEFAULTS, input);
  for (const [k, r] of [['wh',RULES.centralWH],['red',RULES.RED],['lateralStep',RULES.lateralStep],['lateralGingiva',RULES.lateralGingiva],['smileArc',RULES.smileArc]]) p[k] = clamp(p[k], r.min, r.max);
  if (face.lipArcMm !== undefined) p.smileArc = clamp(face.lipArcMm, RULES.smileArc.min, RULES.smileArc.max);
  if (face.interpupillaryDeg !== undefined) p.cant = face.interpupillaryDeg;
  p.midlineShift = clamp(p.midlineShift, -RULES.midlineShift.max, RULES.midlineShift.max);
  const d = design(p); d.findings = evaluate(d, face); return d;
}

/* 8. drawing: design lines as SVG. Pass pxPerMm and the pixel position of the midline/incisal edge to overlay a photo */
function toSVG(d, {pxPerMm = 20, originX = 400, originY = 300, width = 800, height = 380, guides = true} = {}) {
  const sw = 1.4/pxPerMm, line = pts => `<polyline points="${pts.map(q=>q.join(',')).join(' ')}"/>`;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><g transform="translate(${originX} ${originY}) scale(${pxPerMm})" fill="none" stroke-width="${sw}">`;
  for (const t of d.teeth) {
    s += `<path d="${t.path}" stroke="#111"/><g stroke="#888" stroke-dasharray="${3*sw}">` + Object.values(t.anatomy).flat().map(line).join('') + '</g>';
    s += `<circle cx="${t.zenith[0]}" cy="${t.zenith[1]}" r="${2*sw}" fill="#c00"/>`;
  }
  if (guides) {
    const m = d.params.midlineShift, byX = d.teeth.slice().sort((a,b)=>a.zenith[0]-b.zenith[0]);
    s += `<line x1="${m}" y1="${-d.centralLength-3}" x2="${m}" y2="3" stroke="#06c"/>`;
    s += `<g stroke="#c00">${line(byX.map(t=>t.zenith))}</g><g stroke="#090">${line(byX.map(t=>t.incisalCenter))}</g>`;
  }
  return s + '</g></svg>';
}

const API = {TEETH, FORMS, ANATOMY, RULES, STYLES, calibrate, facialFrame, design, evaluate, autoDesign, toSVG};
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.DentistRules = API;
})(this);
