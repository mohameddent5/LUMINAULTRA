import assert from "node:assert/strict";
import { identifyAnterior } from "./toothIdentity";

const make=(cx:number,bw:number)=>({cx,bw,bx:cx-bw/2,by:0,bh:100,incisalDown:true});
const six=[make(255,61),make(364,91),make(462,116),make(573,116),make(663,76),make(726,56)];
const withPremolar=[...six,make(770,56)];
const identity=identifyAnterior(withPremolar);
assert.equal(identity.status,"established");
assert.deepEqual(identity.selected.map(q=>q.tooth.cx),[255,364,462,573,663,726]);
assert.deepEqual(identity.selected.map(q=>q.tooth.bw),[61,91,116,116,76,56]);
assert.deepEqual(identity.selected.map(q=>q.fdi),[13,12,11,21,22,23]);
assert.deepEqual(identity.excluded.map(q=>q.cx),[770]);
assert.equal(Math.abs(identity.selected[0].tooth.bw-identity.selected[5].tooth.bw)/Math.max(identity.selected[0].tooth.bw,identity.selected[5].tooth.bw)<0.1,true);
const oneSidedPremolar=[make(225,61),...six.slice(1),make(770,56)];
const oneSided=identifyAnterior(oneSidedPremolar);
assert.equal(oneSided.status,"established");
assert.deepEqual(oneSided.selected.map(q=>q.tooth.cx),[225,364,462,573,663,726]);
assert.deepEqual(oneSided.excluded.map(q=>q.cx),[770]);
const untraceableCanine=identifyAnterior(six,{canineTracesUsable:false});
assert.equal(untraceableCanine.status,"unconfirmed");
assert.equal(untraceableCanine.selected.every(q=>q.fdi===null),true);
const impossible=identifyAnterior([make(10,40),make(50,40),make(100,40),make(150,40),make(200,40),make(250,40)]);
assert.equal(impossible.status,"failed");
const ambiguous=identifyAnterior([...six,make(770,56),make(800,91),make(850,116),make(900,116),make(950,91),make(1000,56)]);
assert.equal(ambiguous.status,"failed");
// A canine wider than its lateral is normal anatomy, not a bad mask: the domain guide gives the
// canine 7.0-8.0 mm against a lateral of 6.0-7.0 mm. This row is the owner's photograph 00560a02:
// seven detections, the six anteriors in order plus one premolar, with the UR canine (37) wider
// than the UR lateral (31) and the UL canine (28) equal to the UL lateral (28). The two-deep
// width ordering refused it; the anterior six are correct.
const canineNotNarrowest=[make(100,37),make(200,31),make(300,39),make(400,38),make(500,28),make(600,28),make(700,19)];
const canineWider=identifyAnterior(canineNotNarrowest);
assert.equal(canineWider.status,"established");
assert.deepEqual(canineWider.selected.map(q=>q.tooth.bw),[37,31,39,38,28,28]);
assert.deepEqual(canineWider.selected.map(q=>q.fdi),[13,12,11,21,22,23]);
assert.deepEqual(canineWider.excluded.map(q=>q.bw),[19]);
console.log("identity width-signature fixtures passed");
