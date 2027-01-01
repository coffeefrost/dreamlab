import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {compileGraph as v2} from './field-graph-v2.mjs';
import {compileGraph as v3} from './field-graph-v3-scalar.mjs';
import {extract as dense,inspect} from './field-mesh.core.mjs';
import {extract as alloc} from './field-mesh-dense-alloc.core.mjs';
const read=p=>readFileSync(p),json=p=>JSON.parse(read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const files={v2:'field-graph-v2.mjs',v3:'field-graph-v3-scalar.mjs',dense:'field-mesh.core.mjs',alloc:'field-mesh-dense-alloc.core.mjs',plans:'withheld-object-plans.json'};
const hashes={v2:'3c31aa8486e96d935f42f269db12e697f0c064e2a20582b5733c92cbf7367c10',v3:'af25d913edc4a2267bc718f543dc98b1e9bf6e33a79e8549ef6dab098275b74e',dense:'677fcdcb016b8db503b88a31707592817dcb15b31fcb2cecd0ff601b149264cf',alloc:'06fcd7b02327172076189c1f620c034d394f6b810ba8b07ced44aae50b68c84f',plans:'147e8ddad272dc77fdb12d606adb3c9ac3230c89aecc40c58ae7a57244d59639'};
for(const k in files)assert.equal(hash(read(files[k])),hashes[k],k);
const rec=json('withheld-object-receipt.json'),plans=json(files.plans);
const cases=[{id:'sphere32',graph:{kind:'sphere',center:[0,0,0],r:1},bounds:{min:[-1.91,-1.83,-1.77],max:[1.86,1.92,1.97],n:32}},...['stool','ladder','cactus'].map(id=>({id:id+'32',graph:plans[id],bounds:rec.cases[id].mesh.bounds}))];
const k=Number(process.argv[2]);assert.ok(Number.isInteger(k)&&k>=0&&k<cases.length);
const {id,graph,bounds}=cases[k],labels=['A','B','C','D'],combos={A:[v2,dense],B:[v3,dense],C:[v2,alloc],D:[v3,alloc]};
const result={classification:'observed CPU compile+extract timings on fixed finite fixtures; exact output parity only; no universal speed/causal/memory/renderer claims',id,bounds,node:process.version,sourceHashes:hashes,protocol:'one warm cycle (k+3)%4, five measured cycles start=(k+j)%4, cyclic ABCD, identical counted callback wrappers, inspect/array equality outside timer; joint peak process RSS',combinations:{A:'v2+dense',B:'v3scalar+dense',C:'v2+dense-alloc',D:'v3scalar+dense-alloc'},cycles:[]};
function run(label){
 const [compile,extract]=combos[label];let calls=0;
 const t=performance.now(),field=compile(graph).field,mesh=extract(p=>{calls++;return field(p)},bounds),elapsedMs=performance.now()-t;
 assert.equal(calls,35937);assert.equal(mesh.samples,calls);
 return {mesh,elapsedMs,extractMs:mesh.ms,fieldCalls:calls};
}
function cycle(start){
 const order=labels.slice(start).concat(labels.slice(0,start)),r={};
 for(const label of order)r[label]=run(label);
 const a=r.A.mesh,stats=inspect(a);
 for(const label of labels.slice(1)){
  const m=r[label].mesh;assert.deepEqual(m.positions,a.positions,label+' positions');assert.deepEqual(m.indices,a.indices,label+' indices');assert.deepEqual(inspect(m),stats,label+' topology');
 }
 if(id!=='sphere32')assert.deepEqual(stats,rec.cases[id.slice(0,-2)].mesh.stats);
 const output={order,times:{},relativePct:{},positionsHash:hash(Buffer.from(a.positions.buffer)),indicesHash:hash(Buffer.from(a.indices.buffer)),bytes:a.positions.byteLength+a.indices.byteLength,topologyEqual:true,euler:stats.connected.map(c=>c.euler)};
 for(const label of labels){const {mesh,...times}=r[label];output.times[label]=times;output.relativePct[label]=100*(times.elapsedMs-r.A.elapsedMs)/r.A.elapsedMs}
 return output;
}
function stats(a){const s=[...a].sort((x,y)=>x-y);return {min:s[0],p50:s[Math.floor(s.length/2)],max:s.at(-1)}}
const t0=performance.now();result.rssBefore=process.memoryUsage().rss;
try{
 result.warmup=cycle((k+3)%4);
 for(let j=0;j<5;j++)result.cycles.push(cycle((k+j)%4));
 result.summary=Object.fromEntries(labels.map(label=>[label,{elapsedMs:stats(result.cycles.map(c=>c.times[label].elapsedMs)),extractMs:stats(result.cycles.map(c=>c.times[label].extractMs)),pairedRelativePct:stats(result.cycles.map(c=>c.relativePct[label])),faster:result.cycles.filter(c=>c.relativePct[label]<0).length,equal:result.cycles.filter(c=>c.relativePct[label]===0).length,slower:result.cycles.filter(c=>c.relativePct[label]>0).length,fieldCalls:result.cycles[0].times[label].fieldCalls}]));
 result.pass=true;
}catch(e){result.pass=false;result.error=String(e.message).slice(0,500);}
result.totalMs=performance.now()-t0;result.rssAfter=process.memoryUsage().rss;result.peakRssKiB=process.resourceUsage().maxRSS;
writeFileSync('field-mesh-factorial-timing-'+id+'.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({id,pass:result.pass,error:result.error,raw:result.cycles.map(c=>({order:c.order,ms:labels.map(l=>c.times[l].elapsedMs)})),summary:result.summary,totalMs:result.totalMs,peakRssKiB:result.peakRssKiB}));
if(!result.pass)process.exitCode=1;
