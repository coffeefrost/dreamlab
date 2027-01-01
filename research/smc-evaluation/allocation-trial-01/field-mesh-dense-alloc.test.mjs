import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {extract as base,inspect as baseInspect} from './field-mesh.core.mjs';
import {extract as candidate,inspect as candidateInspect} from './field-mesh-dense-alloc.core.mjs';
import {compileGraph} from './field-graph-v2.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),read=p=>readFileSync(p),json=p=>JSON.parse(read(p));
const rec=json('withheld-object-receipt.json'),plans=json('withheld-object-plans.json');
assert.equal(hash(read('field-mesh.core.mjs')),rec.meshSha256);
assert.equal(hash(read('field-graph-v2.mjs')),rec.fieldGraphSha256);
assert.equal(hash(read('withheld-object-plans.json')),rec.inputSha256);
const ab={min:[-1.91,-1.83,-1.77],max:[1.86,1.92,1.97]},norm=p=>Math.hypot(...p);
const fields={sphere:p=>norm(p)-1,shell:p=>Math.max(norm(p)-1.4,.8-norm(p)),bore:p=>Math.max(norm(p)-1.4,.5-Math.hypot(p[0],p[1]))};
const cases=[...Object.entries(fields).flatMap(([id,f])=>[16,32].map(n=>({id,f,bounds:{...ab,n}}))),...Object.entries(plans).map(([id,graph])=>({id,f:compileGraph(graph).field,bounds:rec.cases[id].mesh.bounds}))];
const out={classification:'ordinary exact dense allocation parity only; single timings not fair performance evidence',sourceHashes:{baseline:rec.meshSha256,candidate:hash(read('field-mesh-dense-alloc.core.mjs')),graph:rec.fieldGraphSha256,plans:rec.inputSha256},cases:[],errors:[]};
function execute(fn,f,bounds){
 let count=0;const calls=new Float64Array((bounds.n+1)**3*4);
 const mesh=fn(p=>{const result=f(p);calls.set([p[0],p[1],p[2],result],count*4);count++;return result},bounds);
 assert.equal(count,mesh.samples);return {mesh,calls,count};
}
for(const [index,{id,f,bounds}] of cases.entries()){
 const pair={};
 for(const [kind,fn] of (index%2?[['candidate',candidate],['baseline',base]]:[['baseline',base],['candidate',candidate]]))pair[kind]=execute(fn,f,bounds);
 const a=pair.baseline,b=pair.candidate;
 assert.deepEqual(a.calls,b.calls,id+' field calls exact');
 assert.deepEqual(a.mesh.positions,b.mesh.positions,id+' positions exact');
 assert.deepEqual(a.mesh.indices,b.mesh.indices,id+' indices exact');
 const stats=baseInspect(a.mesh);assert.deepEqual(stats,candidateInspect(b.mesh));
 if(Object.hasOwn(plans,id))assert.deepEqual(stats,rec.cases[id].mesh.stats);
 out.cases.push({id,n:bounds.n,count:a.count,callHash:hash(Buffer.from(a.calls.buffer)),positionsHash:hash(Buffer.from(a.mesh.positions.buffer)),indicesHash:hash(Buffer.from(a.mesh.indices.buffer)),stats,baselineMs:a.mesh.ms,candidateMs:b.mesh.ms});
 console.log(id,bounds.n,'exact',a.count,stats.faces);
}
const sb={min:[-2,-2,-2],max:[2,2,2],n:4};
const errors=[
 ['resolution',()=>1,{...ab,n:33},'FIELD_OR_RESOLUTION'],
 ['boundary',()=>-1,{...ab,n:16},'BOUNDARY_INSIDE'],
 ['grid zero',()=>0,{...ab,n:16},'GRID_ZERO'],
 ['nonfinite',()=>NaN,{...ab,n:16},'FIELD_VALUE'],
 ['empty',()=>1,{...ab,n:16},'EMPTY_SURFACE'],
 ['bounds',()=>1,{min:[0,0,0],max:[1,1,0],n:16},'BOUNDS'],
 ['combined zero before later boundary',([x,y,z])=>x===-1&&y===-1&&z===-1?0:z===2?-1:1,sb,'GRID_ZERO'],
 ['combined boundary before later zero',([x,y,z])=>z===-2?-1:x===-1&&y===-1&&z===-1?0:1,sb,'BOUNDARY_INSIDE']
];
for(const [id,f,bounds,expected] of errors){
 const attempts=[base,candidate].map(fn=>{let calls=0,error;try{fn(p=>{calls++;return f(p)},bounds)}catch(e){error=e.message}return {calls,error}});
 assert.deepEqual(attempts[0],attempts[1],id);assert.equal(attempts[0].error,expected,id);out.errors.push({id,...attempts[0]});console.log('rejected',id,attempts[0]);
}
out.pass=true;out.peakRssKiB=process.resourceUsage().maxRSS;
writeFileSync('field-mesh-dense-alloc-receipt.json',JSON.stringify(out,null,2)+'\n',{flag:'wx'});
