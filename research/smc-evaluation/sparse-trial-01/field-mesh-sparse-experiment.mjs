import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {compileGraph} from './field-graph-v2.mjs';
import {extract as baseline,inspect} from './field-mesh.core.mjs';
import {extract as expandedBaseline} from './field-mesh-resolution-experiment.core.mjs';
import {extractSparse} from './field-mesh-sparse.core.mjs';
const read=p=>readFileSync(p),json=p=>JSON.parse(read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const rec=json('withheld-object-receipt.json'),plans=json('withheld-object-plans.json');
assert.equal(hash(read('withheld-object-plans.json')),rec.inputSha256);
assert.equal(hash(read('field-graph-v2.mjs')),rec.fieldGraphSha256);
assert.equal(hash(read('field-mesh.core.mjs')),rec.meshSha256);
assert.equal(read('field-mesh-resolution-experiment.core.mjs').toString(),read('field-mesh.core.mjs').toString().replace('const MAX_N=32,','const MAX_N=64,'));
const zero=[0,0,0],sphere=r=>({kind:'sphere',center:zero.slice(),r});
const analytic={
 sphere:sphere(1),
 shell:{kind:'difference',left:sphere(1.4),right:sphere(.8)},
 bore:{kind:'difference',left:sphere(1.4),right:{kind:'cappedCylinder',center:zero.slice(),axis:'z',radius:.5,halfHeight:3}}
};
const analyticBounds={min:[-1.91,-1.83,-1.77],max:[1.86,1.92,1.97]};
const cases=[...Object.keys(analytic).flatMap(id=>[16,32].map(n=>({id,graph:analytic[id],bounds:{...analyticBounds,n}}))),
 ...Object.keys(plans).map(id=>({id,graph:plans[id],bounds:rec.cases[id].mesh.bounds})),
 {id:'cactus',graph:plans.cactus,bounds:{...rec.cases.cactus.mesh.bounds,n:48}}];
const index=Number(process.argv[2]);assert.ok(Number.isSafeInteger(index)&&index>=0&&index<cases.length);
const {id,graph,bounds}=cases[index],n=bounds.n;
const result={classification:'empirical graph-restricted sparse-brick diagnostic; numeric margin heuristic; no arbitrary callback, certification or renderer claims',id,n,bounds,sources:{baseline:rec.meshSha256,expanded:hash(read('field-mesh-resolution-experiment.core.mjs')),candidate:hash(read('field-mesh-sparse.core.mjs')),graph:rec.fieldGraphSha256,input:rec.inputSha256},order:index%2?'candidate-first':'baseline-first'};
const describe=m=>({extractMs:m.ms,meshBytes:m.positions.byteLength+m.indices.byteLength,gridPoints:m.samples,evaluations:m.evaluations??m.samples,activeCells:m.activeCells??n**3,prunedCells:m.prunedCells??0,prunedBricks:m.prunedBricks??0,positionsSha256:hash(Buffer.from(m.positions.buffer)),indicesSha256:hash(Buffer.from(m.indices.buffer)),stats:inspect(m)});
let a,b,counts=0;
const runA=()=>{const f=compileGraph(graph).field;a=(n>32?expandedBaseline:baseline)(p=>{counts++;return f(p)},bounds);assert.equal(counts,a.samples);result.baseline=describe(a)};
const runB=()=>{b=extractSparse(graph,bounds);result.candidate=describe(b)};
const t0=performance.now();result.rssBefore=process.memoryUsage().rss;
try{
 if(index%2){runB();runA()}else{runA();runB()}
 assert.deepEqual(a.positions,b.positions);
 assert.deepEqual(a.indices,b.indices);
 assert.deepEqual(result.baseline.stats,result.candidate.stats);
 if(Object.hasOwn(plans,id)&&n===32)assert.deepEqual(result.baseline.stats,rec.cases[id].mesh.stats);
 if(id==='cactus'&&n===48)assert.deepEqual(result.baseline.stats,json('field-mesh-resolution-48-receipt.json').stats);
 assert.equal(b.prunedCells+b.activeCells,n**3);
 result.pass=true;
 result.fieldEvalReductionPct=100*(a.samples-b.evaluations)/a.samples;
}catch(e){result.pass=false;result.error=String(e.message).slice(0,500);}
result.totalMs=performance.now()-t0;result.rssAfter=process.memoryUsage().rss;result.peakRssKiB=process.resourceUsage().maxRSS;
writeFileSync('field-mesh-sparse-'+id+'-'+n+'-receipt.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({id,n,pass:result.pass,error:result.error,base:result.baseline&&{eval:result.baseline.evaluations,ms:result.baseline.extractMs},candidate:result.candidate&&{eval:result.candidate.evaluations,ms:result.candidate.extractMs,pruned:result.candidate.prunedCells},reduction:result.fieldEvalReductionPct,totalMs:result.totalMs}));
