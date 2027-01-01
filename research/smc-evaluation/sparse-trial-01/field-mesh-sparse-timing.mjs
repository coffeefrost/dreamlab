import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {compileGraph} from './field-graph-v2.mjs';
import {extract as dense,inspect} from './field-mesh.core.mjs';
import {extract as denseExpanded} from './field-mesh-resolution-experiment.core.mjs';
import {extractSparse} from './field-mesh-sparse.core.mjs';
const read=p=>readFileSync(p),json=p=>JSON.parse(read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const hashes={dense:'677fcdcb016b8db503b88a31707592817dcb15b31fcb2cecd0ff601b149264cf',expanded:'97c89727f5bd6b5d4642e9b3f3d24761a5808acc08ef525cf05169e381d39025',candidate:'2afada4ac17c8d7e0d495e5bd0c8e5ee2fbf2e28511deeb7cd5a0ab2266634e4',graph:'3c31aa8486e96d935f42f269db12e697f0c064e2a20582b5733c92cbf7367c10',plans:'147e8ddad272dc77fdb12d606adb3c9ac3230c89aecc40c58ae7a57244d59639'};
const files={dense:'field-mesh.core.mjs',expanded:'field-mesh-resolution-experiment.core.mjs',candidate:'field-mesh-sparse.core.mjs',graph:'field-graph-v2.mjs',plans:'withheld-object-plans.json'};
for(const k in files)assert.equal(hash(read(files[k])),hashes[k],k);
const rec=json('withheld-object-receipt.json'),plans=json(files.plans);
const sphere=r=>({kind:'sphere',center:[0,0,0],r});
const ab={min:[-1.91,-1.83,-1.77],max:[1.86,1.92,1.97]};
const cases=[{id:'sphere32',graph:sphere(1),bounds:{...ab,n:32}},{id:'shell16',graph:{kind:'difference',left:sphere(1.4),right:sphere(.8)},bounds:{...ab,n:16}},{id:'stool32',graph:plans.stool,bounds:rec.cases.stool.mesh.bounds},{id:'cactus48',graph:plans.cactus,bounds:{...rec.cases.cactus.mesh.bounds,n:48}}];
const index=Number(process.argv[2]);assert.ok(Number.isInteger(index)&&index>=0&&index<cases.length);
const {id,graph,bounds}=cases[index];
const result={classification:'paired observed CPU timing only; exact frozen finite fixture parity; no certified culling, renderer, platform-independent speed or memory superiority',knownDiagnosticDifference:'Combined-error precedence differs: dense GRID_ZERO vs sparse BOUNDARY_INSIDE; both reject.',id,bounds,sourceHashes:hashes,protocol:'one warm pair, five measured alternating-order pairs; compile+extract enclosed; exact arrays and topology checked outside timer; no forced GC/affinity; joint per-case peak RSS includes both algorithms and checks',node:process.version,pairs:[]};
function run(kind){
 const t=performance.now();
 const mesh=kind==='dense'?(bounds.n>32?denseExpanded:dense)(compileGraph(graph).field,bounds):extractSparse(graph,bounds);
 const elapsedMs=performance.now()-t;
 return {mesh,elapsedMs,extractMs:mesh.ms,fieldEvaluations:mesh.evaluations??mesh.samples};
}
function pair(candidateFirst){
 const a=candidateFirst?'sparse':'dense',b=candidateFirst?'dense':'sparse',runs={};
 runs[a]=run(a);runs[b]=run(b);
 assert.deepEqual(runs.dense.mesh.positions,runs.sparse.mesh.positions);
 assert.deepEqual(runs.dense.mesh.indices,runs.sparse.mesh.indices);
 const stats=inspect(runs.dense.mesh);assert.deepEqual(stats,inspect(runs.sparse.mesh));
 if(id==='stool32')assert.deepEqual(stats,rec.cases.stool.mesh.stats);
 if(id==='cactus48')assert.deepEqual(stats,json('field-mesh-resolution-48-receipt.json').stats);
 const {mesh:dm,...denseTimes}=runs.dense,{mesh:sm,...sparseTimes}=runs.sparse;
 return {order:a+'-first',dense:denseTimes,sparse:sparseTimes,deltaPercent:100*(sparseTimes.elapsedMs-denseTimes.elapsedMs)/denseTimes.elapsedMs,bytes:dm.positions.byteLength+dm.indices.byteLength,positionsSha256:hash(Buffer.from(dm.positions.buffer)),indicesSha256:hash(Buffer.from(dm.indices.buffer)),topologyEqual:true};
}
function summarize(vals){const a=[...vals].sort((x,y)=>x-y);return {min:a[0],p50:a[Math.floor(a.length/2)],max:a.at(-1)}}
const t0=performance.now();result.rssBefore=process.memoryUsage().rss;
try{
 result.warmup=pair(index%2===0);
 for(let i=0;i<5;i++)result.pairs.push(pair((i+index)%2===1));
 result.summary={denseMs:summarize(result.pairs.map(p=>p.dense.elapsedMs)),sparseMs:summarize(result.pairs.map(p=>p.sparse.elapsedMs)),denseExtractMs:summarize(result.pairs.map(p=>p.dense.extractMs)),sparseExtractMs:summarize(result.pairs.map(p=>p.sparse.extractMs)),pairedPercent:summarize(result.pairs.map(p=>p.deltaPercent)),faster:result.pairs.filter(p=>p.deltaPercent<0).length,equal:result.pairs.filter(p=>p.deltaPercent===0).length,slower:result.pairs.filter(p=>p.deltaPercent>0).length,denseFieldEvaluations:result.pairs[0].dense.fieldEvaluations,sparseFieldEvaluations:result.pairs[0].sparse.fieldEvaluations};
 result.pass=true;
}catch(e){result.pass=false;result.error=String(e.message).slice(0,500);}
result.totalMs=performance.now()-t0;result.rssAfter=process.memoryUsage().rss;result.peakRssKiB=process.resourceUsage().maxRSS;
writeFileSync('field-mesh-sparse-timing-'+id+'.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({id,pass:result.pass,error:result.error,pairs:result.pairs.map(p=>[p.order,p.dense.elapsedMs,p.sparse.elapsedMs]),summary:result.summary,totalMs:result.totalMs,peakRssKiB:result.peakRssKiB}));
if(!result.pass)process.exitCode=1;
