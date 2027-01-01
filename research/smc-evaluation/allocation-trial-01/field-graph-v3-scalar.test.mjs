import assert from 'node:assert/strict';
import {compileGraph as compileV1} from './field-graph.mjs';
import {compileGraph,LIMITS} from './field-graph-v3-scalar.mjs';
import {cases,verify} from './geometry-oracle.mjs';
import {extract,inspect} from './field-mesh.core.mjs';
let checks=0;
const near=(g,w,t=1e-8)=>{checks++;assert.ok(Math.abs(g-w)<=t,JSON.stringify({g,w,t}));};
const vecNear=(a,b,t=1e-8)=>a.forEach((v,i)=>near(v,b[i],t));
let v1=verify(d=>compileGraph(d).field);assert.equal(v1.passed,true,JSON.stringify(v1));checks+=v1.checks;
for(const fixture of cases){
 const a=compileV1(fixture.desc),b=compileGraph(fixture.desc);
 checks++;assert.deepEqual(a.bounds,b.bounds);
 for(const [p] of fixture.samples){checks++;assert.equal(a.field(p),b.field(p));}
}
const B={kind:'box',center:[1,2,3],halfExtents:[.6,.4,.25]};
const s=Math.SQRT1_2;
const groups=[
 ['X90',[s,0,0,s],([x,y,z])=>[x,-z,y],[.6,.25,.4]],
 ['Y90',[0,s,0,s],([x,y,z])=>[z,y,-x],[.25,.4,.6]],
 ['Y90_after_X90',[.5,.5,-.5,.5],([x,y,z])=>[y,-z,-x],[.4,.25,.6]],
 ['axis111_120',[.5,.5,.5,.5],([x,y,z])=>[z,x,y],[.25,.6,.4]],
 ['obliqueZ45',[0,0,Math.sin(Math.PI/8),Math.cos(Math.PI/8)],([x,y,z])=>[s*(x-y),s*(x+y),z],[s*(.6+.4),s*(.6+.4),.25]]
];
const translate=[-.2,.3,.7],scale=1.5;
const trans=(q,child=B)=>({kind:'transformQuat',translate,rotation:q,scale,child});
for(const [id,q,map,half] of groups){
 const d=trans(q),{field,bounds,nodes}=compileGraph(d),negative=compileGraph(trans(q.map(x=>-x))).field;
 const world=p=>map(p).map((x,i)=>x*scale+translate[i]);
 const center=world(B.center);
 const expectedMin=center.map((x,i)=>x-half[i]*scale),expectedMax=center.map((x,i)=>x+half[i]*scale);
 vecNear(bounds.min,expectedMin);vecNear(bounds.max,expectedMax);
 for(const [delta,value] of [[[0,0,0],-.25],[[.6,0,0],0],[[0,.4,0],0],[[0,0,.25],0],[[.8,0,0],.2],[[0,.7,0],.3],[[0,0,.75],.5],[[.8,.7,.75],Math.hypot(.2,.3,.5)]]){
  const p=world(B.center.map((x,i)=>x+delta[i]));near(field(p),value*scale);near(negative(p),field(p));
 }
 for(let i=0;i<8;i++){const p=world(B.center.map((x,j)=>x+((i>>j)&1?1:-1)*B.halfExtents[j]));near(field(p),0);assert.ok(p.every((x,j)=>x>=bounds.min[j]&&x<=bounds.max[j]));checks++;}
 const mesh=extract(field,{min:bounds.min.map(x=>x-.417),max:bounds.max.map(x=>x+.383),n:32}),stats=inspect(mesh);
 for(const key of ['boundary','nonmanifold','winding','badLinks','degenerate','unused'])assert.equal(stats[key],0,id+' '+key);
 assert.equal(stats.connected.length,1);assert.equal(stats.connected[0].euler,2);
 const expectedVolume=8*.6*.4*.25*scale**3,err=Math.abs(stats.volume-expectedVolume)/expectedVolume;
 assert.ok(err<.04,id+' volume');
 console.log('mesh',id,JSON.stringify({nodes,faces:stats.faces,volumeError:err,ms:+mesh.ms.toFixed(2),bounds}));checks++;
}
const bad=[
 ['not unit',trans([0,0,0,.1])],['zero',trans([0,0,0,0])],['length',trans([0,0,1])],['Infinity',trans([0,0,0,Infinity])],['NaN',trans([0,NaN,0,1])],['string',trans([0,0,'0',1])],['unknown key',{...trans([0,0,0,1]),rotateZ:0}],['world bound',{...trans([s,0,0,s]),translate:[19,0,0]}],['scale',{...trans([0,0,0,1]),scale:0}]
];
for(const [id,d] of bad){checks++;assert.throws(()=>compileGraph(d),undefined,id);}
// The parameter floor is not a guarantee of minimum resulting solid thickness or grid resolvability.
const shell={kind:'difference',left:{kind:'sphere',center:[0,0,0],r:1},right:{kind:'sphere',center:[0,0,0],r:.99999}};
const f=compileGraph(shell).field;near(f([.999995,0,0]),-.000005);
checks++;assert.throws(()=>extract(f,{min:[-1.91,-1.83,-1.77],max:[1.86,1.92,1.97],n:16}),/EMPTY_SURFACE/);
console.log('thin result deliberately unresolved at n16; accepted parameters do not prove sampled surface');
console.log('PASS',checks,'checks/groups');

import {compileGraph as compileV2} from './field-graph-v2.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
const frozen=JSON.parse(readFileSync(new URL('./withheld-object-receipt.json',import.meta.url),'utf8'));
const raw=readFileSync(new URL('./withheld-object-plans.json',import.meta.url));
assert.equal(hash(raw),frozen.inputSha256);
assert.equal(hash(readFileSync(new URL('./field-graph-v2.mjs',import.meta.url))),frozen.fieldGraphSha256);
assert.equal(hash(readFileSync(new URL('./field-mesh.core.mjs',import.meta.url))),frozen.meshSha256);
const plans=JSON.parse(raw);
const zero=[0,0,0],S=(r,center=zero)=>({kind:'sphere',center,r});
const extra=[
 {kind:'box',center:[.2,-.3,.4],halfExtents:[.9,1.1,.6]},
 {kind:'cappedCylinder',center:[-.2,.3,.4],axis:'z',radius:.65,halfHeight:1.1},
 {kind:'capsule',center:[.2,.3,-.4],axis:'z',radius:.4,halfSegment:1.1},
 {kind:'torus',center:[-.2,.3,.4],axis:'z',majorRadius:1.1,minorRadius:.35},
 {kind:'union',left:S(1,[-.75,0,0]),right:S(1,[.75,0,0])},
 {kind:'intersection',left:S(1,[-.75,0,0]),right:S(1,[.75,0,0])},
 ...groups.map(g=>trans(g[1])),
 {kind:'transformQuat',translate:[-1,1,-1],rotation:[.5,.5,.5,.5],scale:2,child:{kind:'transform',translate:[.1,-.2,.3],rotateZ:-.7,scale:.2,child:{kind:'smoothUnion',k:.3,left:S(.6,[-.2,0,0]),right:S(.6,[.2,0,0])}}},
 shell
];
const descriptors=[...cases.map(c=>c.desc),...extra,...Object.values(plans)];
// Frozen, deterministic lattice includes signed zero and large accepted query coordinates.
const axis=[-20,-3,-1.7,-.3,-0,0,.4,1.1,2.7,4.2,20];let exact=0;
for(const d of descriptors){
 const a=compileV2(d),b=compileGraph(d);
 assert.deepEqual(a.bounds,b.bounds);assert.equal(a.nodes,b.nodes);
 for(const x of axis)for(const y of axis)for(const z of axis){
  const p=[x,y,z];assert.ok(Object.is(a.field(p),b.field(p)),JSON.stringify({p,old:a.field(p),new:b.field(p)}));exact++;
 }
}
console.log('EXACT lattice',exact,'values across',descriptors.length,'graphs');
for(const [id,d] of Object.entries(plans)){
 const m0=extract(compileV2(d).field,frozen.cases[id].mesh.bounds),m1=extract(compileGraph(d).field,frozen.cases[id].mesh.bounds);
 assert.deepEqual(inspect(m0),frozen.cases[id].mesh.stats);
 assert.deepEqual(inspect(m1),frozen.cases[id].mesh.stats);
 assert.deepEqual(m1.positions,m0.positions);assert.deepEqual(m1.indices,m0.indices);
 console.log('EXACT frozen mesh',id,JSON.stringify({vertices:m1.positions.length/3,faces:m1.indices.length/3,bytes:m1.positions.byteLength+m1.indices.byteLength,oldMs:+m0.ms.toFixed(2),candidateMs:+m1.ms.toFixed(2),positionHash:hash(Buffer.from(m1.positions.buffer)),indexHash:hash(Buffer.from(m1.indices.buffer)),euler:inspect(m1).connected.map(c=>c.euler)}));
}
console.log('PASS exact parity, no timing conclusion from single run');

