import assert from "node:assert/strict";
import {createJointController} from "./assembly-joint-controller.mjs";
const I=[0,0,0,1];
const p=(id,parent=null,position=[0,0,0])=>({id,parent,shape:"box",dims:[1,1,1],pose:{position,rotation:[...I]}});
const hinge=()=>({schema:1,parts:[p("base"),p("lid","base",[0,1,0]),p("other",null,[3,0,0])],
 joints:[{id:"hinge",type:"revolute",a:"base",b:"lid",anchorA:[0,.5,0],anchorB:[0,-.5,0],axis:[1,0,0],limits:[0,Math.PI/2]}]});
const make=(g,id)=>{const r=createJointController(g,id);assert.equal(r.ok,true);return r.controller};
const near=(a,b)=>{assert.equal(a.length,b.length);a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<1e-12));};
function unchanged(c,value,code){const prior=c.snapshot(),r=c.setValue(value);assert.equal(r.ok,false);assert.equal(r.code,code);assert.deepEqual(c.snapshot(),prior);}
let g=hinge(),c=make(g,"hinge"),zero=c.snapshot();
assert.equal(zero.value,0);assert.equal(c.setValue(Math.PI/2).ok,true);const moved=c.snapshot();
near(moved.graph.parts[1].pose.position,[0,.5,.5]);assert.ok(moved.receipt.residualM<1e-12);
for(let i=0;i<3;i++){assert.equal(c.setValue(Math.PI/2).ok,true);assert.deepEqual(c.snapshot(),moved);}
unchanged(c,Math.PI,"LIMIT");unchanged(c,NaN,"REQUEST");
assert.equal(c.setValue(0).ok,true);assert.deepEqual(c.snapshot(),zero);
g.parts[0].pose.position[0]=77;g.parts[1].pose.position[1]=7;g.joints[0].limits[1]=0;
assert.equal(c.setValue(Math.PI/2).ok,true);assert.deepEqual(c.snapshot(),moved);
let exposed=c.snapshot();exposed.graph.parts[1].pose.position[0]=400;exposed.receipt.value=-1;exposed.value=-2;
assert.deepEqual(c.snapshot(),moved);
exposed=c.setValue(0);exposed.graph.parts[0].pose.rotation[0]=.9;exposed.receipt.unit="bad";assert.deepEqual(c.snapshot(),zero);
assert.equal(Object.isFrozen(c),true);assert.equal(Object.isFrozen(g),false);
const slide=hinge();slide.joints[0].type="prismatic";slide.joints[0].limits=[-.3,.4];
c=make(slide,"hinge");zero=c.snapshot();for(const v of [.4,-.3,.4]){const r=c.setValue(v);assert.equal(r.ok,true);near(r.graph.parts[1].pose.position,[v,1,0]);assert.ok(r.receipt.residualM<1e-12);}
unchanged(c,.41,"LIMIT");assert.equal(c.setValue(0).ok,true);assert.deepEqual(c.snapshot(),zero);
const fixed=hinge();fixed.joints[0].type="fixed";delete fixed.joints[0].axis;delete fixed.joints[0].limits;c=make(fixed,"hinge");zero=c.snapshot();assert.equal(c.setValue(0).ok,true);assert.deepEqual(c.snapshot(),zero);unchanged(c,.1,"LIMIT");
g=hinge();g.parts[1].pose.position[1]=1.01;assert.equal(createJointController(g,"hinge").code,"REFERENCE_ANCHORS");assert.equal(createJointController(hinge(),"missing").code,"JOINT_ID");
g=hinge();g.parts[0].parent="lid";assert.equal(createJointController(g,"hinge").code,"SCHEMA");
console.log("controller absolute/idempotent, rollback, reference/snapshot isolation, slide/fixed and invalid initialization PASS");
