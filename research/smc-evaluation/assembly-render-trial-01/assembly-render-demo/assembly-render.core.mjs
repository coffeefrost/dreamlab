import {validateAssembly} from '../assembly-validator.mjs';
import {createJointController} from '../assembly-joint-controller.mjs';
import {inspectAnchors} from '../assembly-anchor-oracle.mjs';
import {compileGraph} from '../field-graph-v3-scalar.mjs';
import {extract} from '../field-mesh-dense-alloc.core.mjs';
// Separate bounded assembly -> local mesh -> world vertex bridge. No dynamics.
const PART_CAP=8,TOTAL_BYTES_CAP=8*1024*1024,TOTAL_TRI_CAP=400000,STAGES=[16,32];
const reject=(code,detail)=>({ok:false,code,...(detail?{detail}:{})});
function descriptor(p){
 const [x,y,z]=p.dims,center=[0,0,0];
 if(p.shape==='box')return {kind:'box',center,halfExtents:[x/2,y/2,z/2]};
 if(p.shape==='sphere')return {kind:'sphere',center,r:x/2};
 // Assembly extents are full local X,Y,Z extents, cylinder/capsule axis Y.
 // Field shapes use Z. Rotate -90 degrees about X to map +Z to +Y.
 const child=p.shape==='cylinder'?{kind:'cappedCylinder',center,axis:'z',radius:x/2,halfHeight:y/2}
 :{kind:'capsule',center,axis:'z',radius:x/2,halfSegment:(y-x)/2};
 return {kind:'transformQuat',translate:[0,0,0],rotation:[-Math.SQRT1_2,0,0,Math.SQRT1_2],scale:1,child};
}
function transform(local,pose){
 const [x,y,z,w]=pose.rotation,[tx,ty,tz]=pose.position;
 const a=1-2*(y*y+z*z),b=2*(x*y-z*w),c=2*(x*z+y*w),
 d=2*(x*y+z*w),e=1-2*(x*x+z*z),f=2*(y*z-x*w),
 g=2*(x*z-y*w),h=2*(y*z+x*w),i=1-2*(x*x+y*y);
 const out=new Float32Array(local.length);
 for(let j=0;j<local.length;j+=3){const X=local[j],Y=local[j+1],Z=local[j+2];out[j]=a*X+b*Y+c*Z+tx;out[j+1]=d*X+e*Y+f*Z+ty;out[j+2]=g*X+h*Y+i*Z+tz;}
 return out;
}
export function createAssemblyRenderBridge(zeroReferenceGraph,jointId){
 const schema=validateAssembly(zeroReferenceGraph);if(!schema.ok)return reject('SCHEMA',schema);
 if(zeroReferenceGraph.parts.length>PART_CAP)return reject('PART_CAP');
 const init=createJointController(zeroReferenceGraph,jointId);if(!init.ok)return init;
 const controller=init.controller,zero=controller.snapshot(),cache=new Map();
 let meshBuilds=0,localBytes=0,localTriangles=0;
 try{
  for(const p of zero.graph.parts){
   const {field,bounds}=compileGraph(descriptor(p)),size=Math.max(...p.dims);
   // Fixed asymmetric padding avoids common symmetry/grid-zero cases, not
   // universal guarantee. Tiny assembly extents below graph limits reject.
   const min=bounds.min.map((v,j)=>v-size*[.073,.081,.089][j]),max=bounds.max.map((v,j)=>v+size*[.077,.087,.097][j]);
   const stages=new Map();
   for(const n of STAGES){
    const mesh=extract(field,{min,max,n});meshBuilds++;
    localBytes+=mesh.positions.byteLength+mesh.indices.byteLength;localTriangles+=mesh.indices.length/3;
    if(localBytes>TOTAL_BYTES_CAP||localTriangles>TOTAL_TRI_CAP)throw Error('TOTAL_MESH_CAP');
    stages.set(n,{positions:mesh.positions,indices:mesh.indices});
   }
   cache.set(p.id,stages);
  }
 }catch(e){return reject('LOCAL_MESH',String(e.message));}
 function snapshot(n=32){
  if(!STAGES.includes(n))return reject('STAGE');
  const s=controller.snapshot(),a=inspectAnchors(s.graph);
  if(a.status!=='anchor-inspection')return reject('WORLD_POSE',a);
  const parts=a.worldPoses.map(p=>{
   const mesh=cache.get(p.id).get(n),pose={position:[...p.position],rotation:[...p.rotation]};
   return {id:p.id,stage:n,pose,localPositions:mesh.positions.slice(),indices:mesh.indices.slice(),worldPositions:transform(mesh.positions,pose)};
  });
  return {ok:true,value:s.value,jointReceipt:s.receipt,parts,meshBuilds,localBytes,localTriangles,physicalFeasibility:'not-evaluated'};
 }
 function setValue(value,n=32){
  if(!STAGES.includes(n))return reject('STAGE');
  const r=controller.setValue(value);if(!r.ok)return r;
  return snapshot(n);
 }
 return {ok:true,bridge:Object.freeze({snapshot,setValue})};
}
