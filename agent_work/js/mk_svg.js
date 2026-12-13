const fs=require('fs');
const R=require('./dentist_rules-323c68ac.js');
const d=R.autoDesign({centralWidth:8.8,wh:0.80,red:0.70,style:'ovoid',
  smileArc:0.5,lateralStep:0.75,lateralGingiva:0.5,cant:0,midlineShift:0,teethPerSide:5});
const PX=15.9, OX=648, OY=476, W=1280, H=1069;
let s=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/><g transform="translate(${OX} ${OY}) scale(${PX})">`;
for(const t of d.teeth) s+=`<path d="${t.path}" fill="#fff"/>`;
s+='</g></svg>';
fs.writeFileSync('design_fill.svg',s);
// boundaries in mm, for the horizontal remap
const side=d.teeth.filter(t=>t.side>0).sort((a,b)=>a.x-b.x);
console.log(JSON.stringify({L:d.centralLength,findings:d.findings,
  bounds:side.map(t=>({fdi:t.fdi,x0:t.x,x1:t.x+t.width,w:t.width,len:+t.length.toFixed(2)}))},null,1));
