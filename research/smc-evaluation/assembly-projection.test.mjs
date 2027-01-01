import assert from "node:assert/strict";
import {projectJoint} from "./assembly-projection.mjs";
import {inspectAnchors} from "./assembly-anchor-oracle.mjs";
const I=[0,0,0,1],Q=[0,0,Math.SQRT1_2,Math.SQRT1_2];
const p=(id,parent=null,position=[0,0,0],rotation=I)=>({id,parent,shape:"box",dims:[1,1,1],pose:{position,rotation}});
const req=(jointId,value)=>({schema:1,jointId,reference:"input-zero-pose",value});
const near=(a,b)=>a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<1e-12));
const hinge=()=>({schema:1,parts:[p("base",null,[1,2,3],Q),p("lid","base",[0,1,0]),p("other",null,[2,1,0])],
 joints:[{id:"hinge",type:"revolute",a:"base",b:"lid",anchorA:[0,.5,0],anchorB:[0,-.5,0],axis:[1,0,0],limits:[0,Math.PI/2]}]});
function reject(g,r,code){const before=structuredClone(g),rb=structuredClone(r);assert.deepEqual(projectJoint(g,r).code,code);assert.deepEqual(g,before);assert.deepEqual(r,rb);}
let g=hinge(),before=structuredClone(g),out=projectJoint(g,req("hinge",Math.PI/2));
assert.equal(out.ok,true);near(out.graph.parts[1].pose.position,[0,.5,.5]);near(out.graph.parts[1].pose.rotation,[Math.SQRT1_2,0,0,Math.SQRT1_2]);
assert.ok(out.receipt.residualM<1e-12);assert.deepEqual(g,before);assert.deepEqual(out.graph.parts[0],g.parts[0]);assert.deepEqual(out.graph.parts[2],g.parts[2]);
near(inspectAnchors(out.graph).worldPoses[1].position,[.5,2,3.5]);
out=projectJoint(g,req("hinge",0));assert.equal(out.ok,true);near(out.graph.parts[1].pose.position,[0,1,0]);
reject(g,req("hinge",-1e-9),"LIMIT");reject(g,req("hinge",Math.PI/2+1e-9),"LIMIT");
reject(g,req("hinge",NaN),"REQUEST");reject(g,{...req("hinge",0),reference:"current-pose"},"REQUEST");
reject(g,req("other",0),"JOINT_ID");
const fixed=hinge();delete fixed.joints[0].axis;delete fixed.joints[0].limits;fixed.joints[0].type="fixed";
assert.equal(projectJoint(fixed,req("hinge",0)).ok,true);reject(fixed,req("hinge",.01),"LIMIT");
const slide={schema:1,parts:[p("base",null,[1,2,3],Q),p("tray","base",[0,1,0],Q)],joints:[{id:"slide",type:"prismatic",a:"base",b:"tray",anchorA:[0,.5,0],anchorB:[-.5,0,0],axis:[1,0,0],limits:[-.3,.4]}]};
for(const v of [-.3,0,.4]){const r=projectJoint(slide,req("slide",v));assert.equal(r.ok,true);near(r.graph.parts[1].pose.position,[v,1,0]);assert.ok(r.receipt.residualM<1e-12);near(inspectAnchors(r.graph).worldPoses[1].position,[0,2+v,3]);}
reject(slide,req("slide",.400001),"LIMIT");
g=hinge();g.parts[1].pose.position[1]=1.01;reject(g,req("hinge",0),"REFERENCE_ANCHORS");
g=hinge();g.joints[0].limits=[.1,1];reject(g,req("hinge",.2),"REFERENCE_LIMIT");
g=hinge();g.parts.push(p("attached","lid"));reject(g,req("hinge",0),"DIRECT_LEAF_ONLY");
g=hinge();g.parts[1].parent=null;reject(g,req("hinge",0),"DIRECT_LEAF_ONLY");
g=hinge();g.parts[0].parent="lid";reject(g,req("hinge",0),"SCHEMA");
g=hinge();const f=(id,a,b)=>({id,type:"fixed",a,b,anchorA:[0,0,0],anchorB:[0,0,0]});g.joints.push(f("link","lid","other"),f("return","other","base"));reject(g,req("hinge",0),"CLOSED_LOOP");
g=hinge();g.joints.push(f("link","lid","other"));reject(g,req("hinge",0),"SINGLE_JOINT_ONLY");
const far={schema:1,parts:[p("base",null,[97,0,0]),p("tray","base")],joints:[{id:"slide",type:"prismatic",a:"base",b:"tray",anchorA:[0,0,0],anchorB:[0,0,0],axis:[1,0,0],limits:[0,5]}]};
reject(far,req("slide",5),"PROJECTED_SCHEMA");
console.log("21 projection scenario groups passed");
