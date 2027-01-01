import assert from 'node:assert/strict';
import {compileGraph,LIMITS} from './field-graph.mjs';
import {cases,verify} from './geometry-oracle.mjs';
import {extract,inspect} from './field-mesh.core.mjs';
let checks=0;
const near=(got,want)=>{checks++;assert.ok(Math.abs(got-want)<1e-6,JSON.stringify({got,want}));};
const result=verify(d=>compileGraph(d).field);assert.equal(result.passed,true,JSON.stringify(result));checks+=result.checks;
console.log('oracle',result);
const c=[0,0,0],S=(r=1,center=c)=>({kind:'sphere',center,r});
const fixtures=[
 [{kind:'box',center:c,halfExtents:[1,2,3]},[[c,-1],[[1,2,3],0],[[2,2,3],1],[[2,3,3],Math.sqrt(2)]]],
 [{kind:'capsule',center:c,axis:'z',radius:.5,halfSegment:1},[[c,-.5],[[0,0,1.5],0],[[.5,0,1],0],[[0,0,2],.5]]],
 [{kind:'torus',center:c,axis:'z',majorRadius:1,minorRadius:.3},[[c,.7],[[1,0,0],-.3],[[1.3,0,0],0],[[1,0,.3],0]]],
 [{kind:'union',left:S(1,[-.75,0,0]),right:S(1,[.75,0,0])},[[c,-.25],[[1.75,0,0],0]]],
 [{kind:'intersection',left:S(1,[-.75,0,0]),right:S(1,[.75,0,0])},[[c,-.25],[[1.75,0,0],1.5]]]
];
for(const [d,points] of fixtures){const {field}=compileGraph(d);for(const [p,w] of points)near(field(p),w);}
const original=S();const compiled=compileGraph(original);original.r=8;original.center=[9,9,9];near(compiled.field(c),-1);
const cyc={kind:'union',right:S()};cyc.left=cyc;
const p=S();const alias={kind:'union',left:p,right:p};
const tr=(child,scale=1,translate=[0,0,0])=>({kind:'transform',translate,rotateZ:0,scale,child});
let deep=S();for(let i=0;i<12;i++)deep=tr(deep);
const tree=n=>n===0?S():{kind:'union',left:tree(n-1),right:tree(n-1)};
const bad=[
 ['null',null],['unknown',{kind:'eval',code:'1'}],['extra',{...S(),script:'1'}],['missing',{kind:'sphere',center:c}],['nan',S(NaN)],['inf',S(Infinity)],['dimensions',S(0)],['too small',S(1e-9)],['huge',S(11)],['string',S('1')],['short vector',S(1,[0,0])],['huge vector',S(1,[21,0,0])],['cycle',cyc],['alias',alias],['depth',deep],['node cap',tree(7)],['world bounds',tr(S(2),1,[19,0,0])],['scale',tr(S(),0)],['nested scale',tr(tr(S(),.05),.05)],['scaled feature',tr(S(.0002),.05)],['axis',{kind:'cappedCylinder',center:c,axis:'x',radius:1,halfHeight:1}],['torus hole',{kind:'torus',center:c,axis:'z',majorRadius:1,minorRadius:1}],['zero blend',{kind:'smoothUnion',left:S(),right:S(),k:0}]
];
for(const [name,d] of bad){checks++;assert.throws(()=>compileGraph(d),undefined,name);}
for(const p of [[],[0,0,21],[NaN,0,0],['0',0,0]]){checks++;assert.throws(()=>compiled.field(p));}
const mBounds={min:[-3.91,-3.83,-3.77],max:[3.86,3.92,3.97],n:32};
for(const id of ['shell','offset-shell','bore','smooth']){
 const d=cases.find(x=>x.id===id).desc,{field,bounds,nodes}=compileGraph(d);
 const mesh=extract(field,mBounds),stats=inspect(mesh);
 for(const k of ['boundary','nonmanifold','winding','badLinks','degenerate','unused'])assert.equal(stats[k],0,id);
 assert.equal(stats.connected.length,id.includes('shell')?2:1);
 assert.deepEqual(stats.connected.map(x=>x.euler).sort(),id.includes('shell')?[2,2]:id==='bore'?[0]:[2]);
 for(let i=0;i<mesh.positions.length;i+=3)for(let j=0;j<3;j++){const q=mesh.positions[i+j];assert.ok(q>=bounds.min[j]-1e-5&&q<=bounds.max[j]+1e-5);}
 console.log('mesh integration',id,JSON.stringify({nodes,faces:stats.faces,components:stats.connected.length,euler:stats.connected.map(x=>x.euler),ms:+mesh.ms.toFixed(2)}));
 checks++;
}
console.log('PASS',checks,'checks/groups; limits',JSON.stringify(LIMITS));

