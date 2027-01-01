// Proposed interchange v1. Input: bounded parsed JSON ONLY.
// Full local extents (m), parent-local position, quaternion xyzw;
// joint anchors in part-local coordinates, axis in part A; limits radians/metres.
const MAX_PARTS=128, MAX_JOINTS=192, POSITION=100, DIMENSION=20, MIN_DIMENSION=1e-5, MAX_DEPTH=32;
const ID=/^[a-z][a-z0-9_-]{0,47}$/;
const plain=x=>x!==null && typeof x==="object" && Object.getPrototypeOf(x)===Object.prototype;
const object=(x,keys)=>plain(x) && Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const finite=x=>typeof x==="number" && Number.isFinite(x);
const vec=(x,n,limit)=>Array.isArray(x)&&x.length===n&&Array.from(x).every(v=>finite(v)&&Math.abs(v)<=limit);
const unit=(x,n)=>vec(x,n,1)&&Math.abs(Math.hypot(...x)-1)<=1e-6;
const validId=x=>typeof x==="string"&&ID.test(x);
export function validateAssembly(g) {
 const bad=(path,code)=>({ok:false,path,code});
 if(!object(g,["schema","parts","joints"])||g.schema!==1)return bad("$","SCHEMA");
 if(!Array.isArray(g.parts)||g.parts.length<1||g.parts.length>MAX_PARTS)return bad("parts","COUNT");
 if(!Array.isArray(g.joints)||g.joints.length>MAX_JOINTS)return bad("joints","COUNT");
 const ids=new Set(), parts=new Map();
 for(let i=0;i<g.parts.length;i++){
  const p=g.parts[i], at="parts["+i+"]";
  if(!object(p,["id","parent","shape","dims","pose"]))return bad(at,"FIELDS");
  if(!validId(p.id)||ids.has(p.id))return bad(at+".id","ID");
  if(p.parent!==null&&!validId(p.parent))return bad(at+".parent","ID");
  if(!["box","sphere","cylinder","capsule"].includes(p.shape))return bad(at+".shape","SHAPE");
  if(!vec(p.dims,3,DIMENSION)||p.dims.some(x=>x<MIN_DIMENSION))return bad(at+".dims","DIMENSIONS");
  const [x,y,z]=p.dims;
  if((p.shape==="sphere"&&(x!==y||y!==z))||
     (["cylinder","capsule"].includes(p.shape)&&x!==z)||
     (p.shape==="capsule"&&y<x))return bad(at+".dims","SHAPE_DIMENSIONS");
  if(!object(p.pose,["position","rotation"])||!vec(p.pose.position,3,POSITION)||
      !unit(p.pose.rotation,4))return bad(at+".pose","POSE");
  ids.add(p.id);parts.set(p.id,p);
 }
 for(const [id,p] of parts){
  if(p.parent!==null&&!parts.has(p.parent))return bad("parts."+id+".parent","DANGLING");
  const visited=new Set();let q=p,depth=0,bound=Math.hypot(...p.dims)/2;
  while(q){
   if(visited.has(q.id))return bad("parts."+id+".parent","CYCLE");
   visited.add(q.id);
   if(++depth>MAX_DEPTH)return bad("parts."+id+".parent","DEPTH");
   bound+=Math.hypot(...q.pose.position);
   if(bound>POSITION)return bad("parts."+id+".pose","WORLD_BOUNDS");
   if(q.parent===null)break;
   q=parts.get(q.parent);
   if(!q)return bad("parts."+id+".parent","DANGLING");
  }
 }
 const pairs=new Set();
 for(let i=0;i<g.joints.length;i++){
  const j=g.joints[i], at="joints["+i+"]";
  if(!plain(j)||!["fixed","revolute","prismatic"].includes(j.type))return bad(at,"JOINT_TYPE");
  const base=["id","type","a","b","anchorA","anchorB"];
  if(!object(j,j.type==="fixed"?base:[...base,"axis","limits"]))return bad(at,"FIELDS");
  if(!validId(j.id)||ids.has(j.id))return bad(at+".id","ID");
  if(!parts.has(j.a)||!parts.has(j.b)||j.a===j.b)return bad(at,"ENDPOINTS");
  const pair=[j.a,j.b].sort().join(":");
  if(pairs.has(pair))return bad(at,"DUPLICATE_JOINT_PAIR");
  if(!vec(j.anchorA,3,POSITION)||!vec(j.anchorB,3,POSITION))return bad(at,"ANCHORS");
  if(j.type!=="fixed"){
   const limit=j.type==="revolute"?2*Math.PI:POSITION;
   if(!unit(j.axis,3))return bad(at+".axis","AXIS");
   if(!vec(j.limits,2,limit)||j.limits[0]>=j.limits[1])return bad(at+".limits","LIMITS");
  }
  ids.add(j.id);pairs.add(pair);
 }
 return {ok:true,parts:g.parts.length,joints:g.joints.length};
}
