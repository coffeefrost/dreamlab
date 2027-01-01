import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {compileGraph} from '../field-graph-v2.mjs';
import {extract,inspect} from '../field-mesh.core.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url)),json=p=>JSON.parse(read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const files={v2:'../field-graph-v2.mjs',scalar:'../field-graph-v3-scalar.mjs',dense:'../field-mesh.core.mjs',alloc:'../field-mesh-dense-alloc.core.mjs',plans:'../withheld-object-plans.json'};
const hashes={v2:'3c31aa8486e96d935f42f269db12e697f0c064e2a20582b5733c92cbf7367c10',scalar:'af25d913edc4a2267bc718f543dc98b1e9bf6e33a79e8549ef6dab098275b74e',dense:'677fcdcb016b8db503b88a31707592817dcb15b31fcb2cecd0ff601b149264cf',alloc:'06fcd7b02327172076189c1f620c034d394f6b810ba8b07ced44aae50b68c84f',plans:'147e8ddad272dc77fdb12d606adb3c9ac3230c89aecc40c58ae7a57244d59639'};
for(const k in files)assert.equal(hash(read(files[k])),hashes[k]);
const plans=json(files.plans),frozen=json('../withheld-object-receipt.json'),independent=json('./independent-graph.json');
const cases=[...Object.entries(plans).map(([id,graph])=>({id,graph,bounds:{min:frozen.cases[id].mesh.bounds.min,max:frozen.cases[id].mesh.bounds.max}})),{id:'unseen-data',graph:independent,bounds:{min:[-2.19,-1.17,-1.15],max:[1.62,1.25,1.19]}}];
test('actual generic graph worker: two stages, exact transfer parity, lifecycle', {timeout:60000},async()=>{
 const worker=new Worker(new URL('./graph-worker.node.mjs',import.meta.url),{resourceLimits:{maxOldGenerationSizeMb:192,maxYoungGenerationSizeMb:32,stackSizeMb:4}});
 const queue=[],waiters=[];
 worker.on('message',packet=>{const w=waiters.shift();if(w)w.resolve(packet);else queue.push(packet)});
 worker.on('error',e=>{while(waiters.length)waiters.shift().reject(e)});
 const next=()=>queue.length?Promise.resolve(queue.shift()):new Promise((resolve,reject)=>waiters.push({resolve,reject}));
 const request=async msg=>{worker.postMessage(msg);const r=await next();assert.equal(r.rev,msg.rev);return r};
 const begin=(rev,graph,bounds)=>request({type:'begin',rev,graphJson:JSON.stringify(graph),bounds});
 const result={classification:'actual offline Node worker transfers and baseline byte parity; not browser rendering, provider output or physics',sourceHashes:hashes,workerCoreSha256:hash(read('./graph-worker.core.mjs')),nodeAdapterSha256:hash(read('./graph-worker.node.mjs')),independentGraphSha256:hash(read('./independent-graph.json')),stages:[],checks:[]};
 let rev=0;
 try{
  for(const {id,graph,bounds} of cases){
   rev++;
   const ready=await begin(rev,graph,bounds);assert.equal(ready.status,'ready',id);assert.deepEqual(ready.bounds,bounds);assert.deepEqual(ready.stages,[16,32]);
   for(const n of [16,32]){
    const packet=await request({type:'stage',rev,n});assert.equal(packet.status,'mesh',JSON.stringify(packet));assert.equal(packet.n,n);assert.equal(packet.terminal,n===32);
    assert.ok(packet.positions instanceof Float32Array&&packet.indices instanceof Uint32Array);
    const ack=await next();assert.deepEqual(ack,{rev,status:'transfer',n,positionsDetached:true,indicesDetached:true});
    const baseline=extract(compileGraph(graph).field,{...bounds,n});
    assert.equal(packet.samples,baseline.samples);assert.deepEqual(packet.positions,baseline.positions);assert.deepEqual(packet.indices,baseline.indices);
    const stats=inspect(packet);assert.deepEqual(stats,inspect(baseline));
    if(n===32&&Object.hasOwn(plans,id))assert.deepEqual(stats,frozen.cases[id].mesh.stats);
    result.stages.push({id,rev,n,graphSha256:hash(Buffer.from(JSON.stringify(graph))),bounds,samples:packet.samples,workerExtractMs:packet.extractMs,baselineExtractMs:baseline.ms,bytes:packet.positions.byteLength+packet.indices.byteLength,positionsSha256:hash(Buffer.from(packet.positions.buffer)),indicesSha256:hash(Buffer.from(packet.indices.buffer)),detachment:ack,stats});
    console.log(id,n,stats.faces,'exact transfer');
   }
  }
  const c=cases[0],r=++rev;
  assert.equal((await begin(r,c.graph,c.bounds)).status,'ready');
  assert.equal((await begin(r+1,c.graph,c.bounds)).status,'busy');result.checks.push('busy_new_revision');
  const coarse=await request({type:'stage',rev:r,n:16});assert.equal(coarse.status,'mesh');assert.equal((await next()).status,'transfer');
  assert.equal((await request({type:'cancel',rev:r})).status,'cancelled');result.checks.push('cancel_between_stages');
  assert.equal((await request({type:'stage',rev:r,n:32})).status,'stale');result.checks.push('stale_stage_after_cancel');
  assert.equal((await request({type:'stage',rev:r+1,n:16})).status,'unowned');result.checks.push('future_unowned');
  rev++;
  assert.equal((await begin(rev,c.graph,c.bounds)).status,'ready');
  assert.deepEqual(await request({type:'stage',rev,n:32}),{rev,status:'error',code:'STAGE_ORDER'});result.checks.push('wrong_order_terminal');
  assert.equal((await request({type:'stage',rev,n:16})).status,'stale');
  rev++;
  assert.deepEqual(await request({type:'begin',rev,graphJson:'{',bounds:c.bounds}),{rev,status:'error',code:'JSON'});result.checks.push('malformed_json');
  rev++;
  assert.deepEqual(await request({type:'begin',rev,graphJson:' '.repeat(32769),bounds:c.bounds}),{rev,status:'error',code:'GRAPH_BYTES'});result.checks.push('bounded_json');
  rev++;
  assert.deepEqual(await begin(rev,{kind:'sphere',center:[0,0,0],r:-1},c.bounds),{rev,status:'error',code:'NUMBER'});result.checks.push('invalid_graph');
  rev++;
  assert.deepEqual(await begin(rev,c.graph,{min:[-.1,-.1,-.1],max:[.1,.1,.1]}),{rev,status:'error',code:'GRAPH_ENCLOSURE'});result.checks.push('clipping_bounds');
  rev++;
  assert.equal((await begin(rev,c.graph,c.bounds)).status,'ready');assert.equal((await request({type:'cancel',rev})).status,'cancelled');result.checks.push('recovery_after_errors');
  result.pass=true;result.peakProcessRssKiB=process.resourceUsage().maxRSS;
  writeFileSync(new URL('./graph-worker-receipt.json',import.meta.url),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log('lifecycle checks',result.checks);
 }finally{await worker.terminate()}
});
