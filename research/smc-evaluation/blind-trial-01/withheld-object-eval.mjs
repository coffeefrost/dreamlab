import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {compileGraph} from './field-graph-v2.mjs';
import {extract,inspect} from './field-mesh.core.mjs';

const M=.035,STEP=.08,TOL=.2;
const pairs=[-1,1], corners=pairs.flatMap(x=>pairs.map(z=>[x,z]));
const F={
 stool:{
  inside:[[0,1.7,0],[1.3,1.7,.8],...corners.flatMap(([x,z])=>[.35,1.4].map(y=>[1.1*x,y,.65*z]))],
  outside:[[0,.7,0],[0,1.2,0],[0,.7,.65],[1.1,.7,0],[0,2.1,0],[1.5,.3,.65]],
  paths:corners.map(([x,z])=>[[1.1*x,.35,.65*z],[1.1*x,1.7,.65*z]]),
  min:[-1.5,0,-1],max:[1.5,1.85,1]},
 ladder:{
  inside:[...corners.flatMap(([x,z])=>[[.7,.77],[1.4,.54],[2.1,.30]].map(([y,w])=>[.85*x,y,z*w])),[0,.7,-.77],[0,1.4,-.54],[0,2.1,-.30],[0,2.55,0]],
  outside:[[0,.35,0],[0,1.05,-.65],[0,1.75,-.42],[0,1.4,0],[0,1.4,.54],[0,3,0]],
  paths:[...[[.7,-.77],[1.4,-.54],[2.1,-.30]].map(([y,z])=>[[-.85,y,z],[.85,y,z]]),
    ...corners.map(([x,z])=>[[.85*x,.7,z*.77],[.85*x,1.4,z*.54],[.85*x,2.1,z*.30],[.85*x,2.55,z*.10]]),
    [[-.85,2.55,0],[.85,2.55,0]],
    ...pairs.map(x=>[[.85*x,2.55,-.10],[.85*x,2.55,.10]])],
  min:[-1,0,-1.15],max:[1,2.7,1.15]},
 cactus:{
  inside:[[0,.25,0],[.65,.4,0],[0,.65,0],[0,1.5,0],[0,2.3,0],[.70,1.4,0],[.75,1.85,0],[.75,2.05,0],[-.70,1.05,0],[-.75,1.45,0],[-.75,1.7,0]],
  outside:[[.49,1.85,0],[-.49,1.55,0],[0,3,0],[1.2,1.7,0],[0,1.6,.7],[.95,.35,0]],
  paths:[[[0,.25,0],[0,2.3,0]],[[0,1.4,0],[.75,1.4,0],[.75,2.05,0]],[[0,1.05,0],[-.75,1.05,0],[-.75,1.7,0]]],
  min:[-.925,0,-.9],max:[.925,2.6,.9]}
};
const hash=b=>createHash('sha256').update(b).digest('hex');
const fileURL=new URL(import.meta.url);
const buf=readFileSync(process.argv[2]??(()=>{throw Error('Usage: node withheld-object-eval.mjs candidates.json')})());
const data=JSON.parse(buf);
const keys=Object.keys(F);
if(!data||Array.isArray(data)||typeof data!=='object'||Object.keys(data).sort().join(',')!==keys.slice().sort().join(','))throw Error('Expected object with exactly stool, ladder, cactus graph keys');
function samples(path){
 const out=[];
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],n=Math.ceil(Math.hypot(...b.map((v,j)=>v-a[j]))/STEP);
  for(let k=i===1?0:1;k<=n;k++)out.push(a.map((v,j)=>v+(b[j]-v)*k/n));
 }
 return out;
}
function checks(items,fn){return items.map((point,i)=>{const value=fn.field(point);return {i,point,value,pass:fn.ok(value)};});}
const all=x=>x.every(v=>v.pass);
const cases={};
for(const id of keys){
 const spec=F[id],r={graphValidated:false,pass:false,signMargin:M,pathStepMax:STEP,boundsTolerance:TOL};
 cases[id]=r;
 let g;
 try{g=compileGraph(data[id]);r.graphValidated=true;r.nodes=g.nodes;
  function depth(n){return 1+Math.max(0,...['left','right','child'].filter(k=>Object.hasOwn(n,k)).map(k=>depth(n[k])));}
  r.depth=depth(data[id]);
  r.schemaPass=r.nodes<=128&&r.depth<=12;
 }catch(e){r.graphError=String(e.message??e);continue;}
 const {field,bounds}=g;
 r.inside=checks(spec.inside,{field,ok:v=>v<=-M});
 r.outside=checks(spec.outside,{field,ok:v=>v>=M});
 r.signsPass=all(r.inside)&&all(r.outside);
 r.paths=spec.paths.map((points,i)=>{const tested=checks(samples(points),{field,ok:v=>v<0});return {i,points,samples:tested,pass:all(tested)};});
 r.pathsPass=all(r.paths);
 const boundsChecks=[];
 for(const side of ['min','max'])for(let i=0;i<3;i++){
  const expected=spec[side][i],actual=bounds[side][i],tol=side==='min'&&i===1?.15:TOL;
  boundsChecks.push({side,axis:'xyz'[i],expected,actual,tolerance:tol,pass:Math.abs(actual-expected)<=tol});
 }
 r.bounds={classification:'conservative graph AABB, may overestimate actual occupied shape',actual:bounds,checks:boundsChecks,pass:all(boundsChecks)};
 const meshBounds={min:bounds.min.map((v,i)=>v-[.137,.173,.191][i]),max:bounds.max.map((v,i)=>v+[.149,.181,.211][i]),n:32};
 r.mesh={bounds:meshBounds,pass:false};
 try{
  const mesh=extract(field,meshBounds),stats=inspect(mesh);
  r.mesh={...r.mesh,samples:mesh.samples,ms:mesh.ms,bytes:mesh.positions.byteLength+mesh.indices.byteLength,stats,connectedCount:stats.connected.length,pass:stats.vertices>0&&stats.faces>0&&stats.connected.length===1&&['boundary','nonmanifold','winding','badLinks','degenerate','unused'].every(k=>stats[k]===0)};
 }catch(e){r.mesh.error=String(e.message??e);}
 r.counts={inside:[r.inside.filter(x=>x.pass).length,r.inside.length],outside:[r.outside.filter(x=>x.pass).length,r.outside.length],attachmentPaths:[r.paths.filter(x=>x.pass).length,r.paths.length],attachmentSamples:[r.paths.flatMap(x=>x.samples).filter(x=>x.pass).length,r.paths.flatMap(x=>x.samples).length],bounds:[boundsChecks.filter(x=>x.pass).length,boundsChecks.length]};
 r.pass=r.schemaPass&&r.signsPass&&r.pathsPass&&r.bounds.pass&&r.mesh.pass;
}
console.log(JSON.stringify({classification:'withheld prompt geometry diagnostic; finite sampled evidence only; no physical, full geometric completeness or self-intersection claims',inputSha256:hash(buf),evaluatorSha256:hash(readFileSync(fileURL)),fieldGraphSha256:hash(readFileSync(new URL('./field-graph-v2.mjs',fileURL))),meshSha256:hash(readFileSync(new URL('./field-mesh.core.mjs',fileURL))),cases,passed:keys.filter(k=>cases[k].pass).length,total:keys.length},null,2));
