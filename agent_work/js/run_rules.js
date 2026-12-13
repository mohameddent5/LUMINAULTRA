const R = require('./dentist_rules-323c68ac.js');
const d = R.autoDesign({centralWidth:8.8, wh:0.80, red:0.70, style:'ovoid',
                        smileArc:0.5, lateralStep:0.75, lateralGingiva:0.5,
                        cant:0, midlineShift:0, teethPerSide:5});
const out = {centralLength:d.centralLength, papillaMm:d.papillaMm, findings:d.findings, teeth:[]};
for (const t of d.teeth) {
  out.teeth.push({fdi:t.fdi, form:t.form, side:t.side, width:+t.width.toFixed(3),
    length:+t.length.toFixed(3), x:+t.x.toFixed(3),
    edgeY:+t.edgeY.toFixed(3), zenithY:+t.zenithY.toFixed(3),
    zenith:t.zenith.map(v=>+v.toFixed(3)), incisalCenter:t.incisalCenter.map(v=>+v.toFixed(3)),
    path:t.path});
}
console.log(JSON.stringify(out, null, 1));
