import assert from "node:assert/strict";
import {fixture,camera} from "./demo-fixtures.mjs";
import {createAssemblyRenderBridge} from "../assembly-render-demo/assembly-render.core.mjs";
for(const mode of ["hinge","tray"]){
 const f=fixture(mode),init=createAssemblyRenderBridge(f.graph,f.jointId);assert.equal(init.ok,true);
 const b=init.bridge,z=b.snapshot(16),r=b.setValue(f.toJoint(f.max),16);assert.equal(r.ok,true);
 assert.notDeepEqual(z.parts[1].worldPositions,r.parts[1].worldPositions);assert.deepEqual(z.parts[0].worldPositions,r.parts[0].worldPositions);
 assert.deepEqual(z.parts[1].localPositions,r.parts[1].localPositions);assert.deepEqual(z.parts[1].indices,r.parts[1].indices);
 assert.deepEqual(b.setValue(0,16),z);
}
for(const [yaw,pitch,aspect] of [[0,0,1],[.8,.4,1.5],[-2,2,.5]]){
 const c=camera(yaw,pitch,aspect),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
 for(const a of [c.right,c.up,c.view])assert.ok(Math.abs(dot(a,a)-1)<1e-12);
 for(const [a,b] of [[c.right,c.up],[c.right,c.view],[c.up,c.view]])assert.ok(Math.abs(dot(a,b))<1e-12);
 assert.ok(Math.abs(c.halfWidth/c.halfHeight-aspect)<1e-12);
}
assert.throws(()=>camera(0,0,0));assert.throws(()=>fixture("unknown"));
console.log("CPU demo fixtures/controls and orbit basis PASS; no browser or rendering claim");
