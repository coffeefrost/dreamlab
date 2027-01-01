import {readFileSync,writeFileSync} from 'node:fs';
import {compileGraph} from './field-graph-v2.mjs';
import {extract} from './field-mesh.core.mjs';
import assert from 'node:assert/strict';
const r=JSON.parse(readFileSync('withheld-object-receipt.json')),p=JSON.parse(readFileSync('withheld-object-plans.json'));
const field=compileGraph(p.cactus).field,mesh=extract(field,r.cases.cactus.mesh.bounds),P=mesh.positions,I=mesh.indices;
function rayParity(x,y,dir){
 const zs=[];
 for(let i=0;i<I.length;i+=3){
  const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3,ax=P[a],ay=P[a+1],bx=P[b]-ax,by=P[b+1]-ay,cx=P[c]-ax,cy=P[c+1]-ay,det=bx*cy-by*cx;
  if(Math.abs(det)<1e-12)continue;
  const dx=x-ax,dy=y-ay,u=(dx*cy-dy*cx)/det,v=(bx*dy-by*dx)/det;
  if(u<-1e-8||v<-1e-8||u+v>1+1e-8)continue;
  const z=P[a+2]+u*(P[b+2]-P[a+2])+v*(P[c+2]-P[a+2]);if(dir*z>0)zs.push(dir*z);
 }
 zs.sort((a,b)=>a-b);const crossings=zs.filter((z,i)=>i===0||z-zs[i-1]>1e-6);
 return {inside:crossings.length%2===1,crossings};
}
const discrepancies=[];
for(const x of [-.75,-.65,-.55,-.45,-.4])for(const y of [.81,.82,.83,.84,.85,.86,.87]){
 const v=field([x,y,0]),pos=rayParity(x,y,1),neg=rayParity(x,y,-1);
 if(v>1e-5&&pos.inside&&neg.inside)discrepancies.push({point:[x,y,0],field:v,positiveRay:pos,negativeRay:neg});
}
assert.equal(discrepancies.length,16);
const perturbations=[];
for(const dx of [-.00001,0,.00001])for(const dy of [-.00001,0,.00001]){
 const x=-.75+dx,y=.82+dy,v=field([x,y,0]),pos=rayParity(x,y,1),neg=rayParity(x,y,-1);
 assert.ok(v>.019&&pos.inside&&neg.inside);perturbations.push({point:[x,y,0],field:v,positiveRay:pos,negativeRay:neg});
}
const result={classification:'independent finite diagnostic: positive analytic field but mesh inside by bidirectional projected ray parity',frozenMeshBounds:r.cases.cactus.mesh.bounds,discrepancies,perturbations};
writeFileSync('withheld-visual-gap-diagnostic.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log('bidirectional mismatch points',discrepancies.length,'stable perturbations',perturbations.length);

