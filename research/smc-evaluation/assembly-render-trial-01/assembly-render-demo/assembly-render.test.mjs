import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createAssemblyRenderBridge} from './assembly-render.core.mjs';
import {inspect} from '../field-mesh.core.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex'),read=p=>readFileSync(new URL(p,import.meta.url));
const sources={controller:['../assembly-joint-controller.mjs','ded2f07885954eada36b4ff5b8f3a7e67b8f6593ae4c3a4630c75db704a516f7'],validator:['../assembly-validator.mjs','be19f42a9b09f77189d13e5ef31a68e25332e1d3ce843736f10c2079ea43dadc'],anchor:['../assembly-anchor-oracle.mjs','90f07e2d5d9b81bdca33fa242b1b83ddfd50bc0d9c66c7b37e0a9b6156961302'],scalar:['../field-graph-v3-scalar.mjs','af25d913edc4a2267bc718f543dc98b1e9bf6e33a79e8549ef6dab098275b74e'],alloc:['../field-mesh-dense-alloc.core.mjs','06fcd7b02327172076189c1f620c034d394f6b810ba8b07ced44aae50b68c84f']};
for(const [path,h] of Object.values(sources))assert.equal(hash(read(path)),h,path);
const I=[0,0,0,1];
const p=(id,parent,shape,dims,position)=>({id,parent,shape,dims,pose:{position,rotation:[...I]}});
const hinge={schema:1,parts:[p('base',null,'box',[1.6,1,1],[1,2,3]),p('lid','base','box',[1.4,.2,.8],[0,.6,0]),p('ball',null,'sphere',[.8,.8,.8],[-2,0,0]),p('post',null,'cylinder',[.5,1.6,.5],[3,0,0])],joints:[{id:'hinge',type:'revolute',a:'base',b:'lid',anchorA:[0,.5,.4],anchorB:[0,-.1,.4],axis:[1,0,0],limits:[0,Math.PI/2]}]};
const slide={schema:1,parts:[p('base',null,'box',[1.6,1,1],[2,-1,3]),p('tray','base','box',[1,1,.8],[0,1,0]),p('capsule',null,'capsule',[.6,1.5,.6],[-3,1,0])],joints:[{id:'slide',type:'prismatic',a:'base',b:'tray',anchorA:[0,.5,0],anchorB:[0,-.5,0],axis:[1,0,0],limits:[-.3,.4]}]};
const meshHash=p=>({id:p.id,stage:p.stage,positions:hash(Buffer.from(p.localPositions.buffer)),indices:hash(Buffer.from(p.indices.buffer))});
const unique=(s,id)=>s.parts.find(p=>p.id===id);
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify([a,b]));
function verts(p,fn){let count=0;for(let i=0;i<p.localPositions.length;i+=3){const want=fn(...p.localPositions.subarray(i,i+3));for(let d=0;d<3;d++){near(p.worldPositions[i+d],Math.fround(want[d]));count++;}}return count}
function localBounds(p){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<p.localPositions.length;i+=3)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],p.localPositions[i+j]);hi[j]=Math.max(hi[j],p.localPositions[i+j]);}return {lo,hi,extent:hi.map((v,i)=>v-lo[i])}}
function localChecks(s){return s.parts.map(p=>{const stats=inspect({positions:p.localPositions,indices:p.indices});for(const k of ['boundary','nonmanifold','winding','badLinks','degenerate','unused'])assert.equal(stats[k],0,p.id+' '+k);return {id:p.id,stage:p.stage,hashes:meshHash(p),bounds:localBounds(p),faces:stats.faces,euler:stats.connected.map(c=>c.euler)}})}
test('validated generic part buffers, hinge and slide transform without remeshing', {timeout:60000},()=>{
 const report={classification:'offline finite local/CPU world-position geometry; no dynamics, collision or render proof',sourceHashes:Object.fromEntries(Object.entries(sources).map(([k,[,h]])=>[k,h])),bridgeSha256:hash(read('./assembly-render.core.mjs')),cases:[],coordinateChecks:0,controls:[]};
 for(const [id,g,moving,target,invalid] of [['hinge',hinge,'lid',Math.PI/2,Math.PI],['slide',slide,'tray',.4,.41]]){
  const init=createAssemblyRenderBridge(g,id);assert.equal(init.ok,true,JSON.stringify(init));const bridge=init.bridge;
  const stages=[];
  for(const n of [16,32]){
   const zero=bridge.setValue(0,n);assert.equal(zero.ok,true);assert.equal(zero.meshBuilds,g.parts.length*2);
   const wanted=localChecks(zero);
   const moved=bridge.setValue(target,n);assert.equal(moved.ok,true);assert.equal(moved.meshBuilds,zero.meshBuilds);assert.equal(moved.localBytes,zero.localBytes);assert.equal(moved.localTriangles,zero.localTriangles);
   assert.deepEqual(moved.parts.map(meshHash),zero.parts.map(meshHash));
   assert.equal(moved.physicalFeasibility,'not-evaluated');assert.ok(moved.jointReceipt.residualM<1e-6);
   for(const before of zero.parts)if(before.id!==moving)assert.deepEqual(unique(moved,before.id),before);
   const mp=unique(moved,moving);
   if(id==='hinge'){
    const expected=[1,2.9,3.5];mp.pose.position.forEach((v,i)=>near(v,expected[i]));
    report.coordinateChecks+=verts(mp,(x,y,z)=>[1+x,2.9-z,3.5+y]);
   }else{
    const expected=[2.4,0,3];mp.pose.position.forEach((v,i)=>near(v,expected[i]));
    report.coordinateChecks+=verts(mp,(x,y,z)=>[2.4+x,y,3+z]);
   }
   assert.notDeepEqual(mp.worldPositions,unique(zero,moving).worldPositions);
   assert.deepEqual(bridge.setValue(target,n),moved);
   assert.equal(bridge.setValue(invalid,n).code,'LIMIT');assert.deepEqual(bridge.snapshot(n),moved);
   assert.equal(bridge.setValue(NaN,n).code,'REQUEST');assert.deepEqual(bridge.snapshot(n),moved);
   assert.equal(bridge.setValue(0,64).code,'STAGE');assert.deepEqual(bridge.snapshot(n),moved);
   const exposed=bridge.snapshot(n);exposed.parts[0].localPositions[0]=99;exposed.parts[0].indices[0]=9999;exposed.parts[0].worldPositions[0]=999;assert.deepEqual(bridge.snapshot(n),moved);
   assert.deepEqual(bridge.setValue(0,n),zero);
   stages.push({n,parts:wanted,meshBuilds:zero.meshBuilds,localBytes:zero.localBytes,target,worldPose:mp.pose,worldPositionsSha256:hash(Buffer.from(mp.worldPositions.buffer))});
  }
  const axial=unique(bridge.snapshot(32),id==='hinge'?'post':'capsule'),ext=localBounds(axial).extent;
  assert.ok(ext[1]>2*ext[0]&&ext[1]>2*ext[2],id+' Y-axis');
  near(ext[1],id==='hinge'?1.6:1.5,.06);near(ext[0],id==='hinge'?.5:.6,.06);near(ext[2],id==='hinge'?.5:.6,.06);
  report.cases.push({id,stages,axialExtent:ext});console.log(id,'stable mesh hashes, exact unrelated buffers, numeric world coordinates',stages.map(s=>s.parts.map(p=>[p.id,p.faces])));
 }
 const tooMany=structuredClone(hinge);for(let j=0;j<5;j++)tooMany.parts.push(p('extra'+j,null,'sphere',[1,1,1],[j,0,0]));assert.equal(createAssemblyRenderBridge(tooMany,'hinge').code,'PART_CAP');report.controls.push('part_cap');
 const tiny=structuredClone(hinge);tiny.parts[2].dims=[1e-5,1e-5,1e-5];assert.equal(createAssemblyRenderBridge(tiny,'hinge').code,'LOCAL_MESH');report.controls.push('tiny_unsupported_extent');
 const wrong=structuredClone(hinge);wrong.parts[2].dims=[1,2,1];assert.equal(createAssemblyRenderBridge(wrong,'hinge').code,'SCHEMA');report.controls.push('schema_invalid_shape_extent');
 report.pass=true;report.peakRssKiB=process.resourceUsage().maxRSS;
 writeFileSync(new URL('./assembly-render-receipt.json',import.meta.url),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log('world coordinate assertions',report.coordinateChecks,'additional controls',report.controls);
});
