import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {compileGraph} from './field-graph-v2.mjs';
import {extract,inspect} from './field-mesh-resolution-experiment.core.mjs';
const read=p=>readFileSync(p),json=p=>JSON.parse(read(p)),hash=b=>createHash('sha256').update(b).digest('hex');
const receipt=json('withheld-object-receipt.json'),plans=json('withheld-object-plans.json');
assert.equal(hash(read('withheld-object-plans.json')),receipt.inputSha256);
assert.equal(hash(read('field-graph-v2.mjs')),receipt.fieldGraphSha256);
assert.equal(hash(read('field-mesh.core.mjs')),receipt.meshSha256);
assert.equal(read('field-mesh-resolution-experiment.core.mjs').toString(),read('field-mesh.core.mjs').toString().replace('const MAX_N=32,','const MAX_N=64,'));
const n=Number(process.argv[2]);assert.ok([48,64].includes(n));
const b=receipt.cases.cactus.mesh.bounds,bounds={...b,n},f=compileGraph(plans.cactus).field;
const frozen=receipt.cases.cactus.mesh;
const points=[[-.75,.82,0],[-.65,.83,0]];
// Independent Moller–Trumbore ray/triangle intersection, deduplicate hits at
// shared triangulation edges. Two opposing rays prevent single-ray inference.
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function parity(mesh,p,dir){
 const P=mesh.positions,I=mesh.indices,D=[0,0,dir],hits=[];
 const v=i=>Array.from(P.subarray(i*3,i*3+3));
 for(let i=0;i<I.length;i+=3){
  const a=v(I[i]),e1=sub(v(I[i+1]),a),e2=sub(v(I[i+2]),a),h=cross(D,e2),det=dot(e1,h);
  if(Math.abs(det)<1e-12)continue;
  const s=sub(p,a),u=dot(s,h)/det;if(u<-1e-8||u>1+1e-8)continue;
  const q=cross(s,e1),w=dot(D,q)/det;if(w<-1e-8||u+w>1+1e-8)continue;
  const t=dot(e2,q)/det;if(t>0)hits.push(t);
 }
 hits.sort((a,b)=>a-b);const crossings=hits.filter((t,i)=>i===0||t-hits[i-1]>1e-6);
 return {inside:crossings.length%2===1,crossings};
}
const result={classification:'fixed cactus resolution diagnostic only; CPU mesh, no renderer or product claim',n,bounds,sourceHashes:{baseline:receipt.meshSha256,candidate:hash(read('field-mesh-resolution-experiment.core.mjs')),graph:receipt.fieldGraphSha256,plans:receipt.inputSha256,receipt:hash(read('withheld-object-receipt.json'))},baseline:{mesh:frozen.stats,samples:frozen.samples,recordedMeshMs:frozen.ms??null},rssBefore:process.memoryUsage().rss};
const t0=performance.now();
try{
 const mesh=extract(f,bounds);
 result.extractMs=mesh.ms;result.meshBytes=mesh.positions.byteLength+mesh.indices.byteLength;result.samples=mesh.samples;
 result.stats=inspect(mesh);result.gaps=points.map(point=>({point,field:f(point),positiveRay:parity(mesh,point,1),negativeRay:parity(mesh,point,-1)}));
 result.pass=['boundary','nonmanifold','winding','badLinks','degenerate','unused'].every(k=>result.stats[k]===0)&&result.stats.connected.length===1&&result.stats.connected[0].euler===2&&result.gaps.every(x=>x.field>0&&!x.positiveRay.inside&&!x.negativeRay.inside);
}catch(e){result.pass=false;result.error=String(e.message)}
result.totalMs=performance.now()-t0;result.rssAfter=process.memoryUsage().rss;result.peakRssKiB=process.resourceUsage().maxRSS;
writeFileSync('field-mesh-resolution-'+n+'-receipt.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(result));
