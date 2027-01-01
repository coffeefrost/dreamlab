import {validateAssembly} from "./assembly-validator.mjs";
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const mul=(a,b)=>[
 a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
 a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
 a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
 a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]
];
const norm=a=>{const n=Math.hypot(...a);return a.map(x=>x/n)};
const rotate=(q,v)=>mul(mul(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3);
// Geometric oracle at supplied poses only. Not a dynamics/constraint solver.
export function inspectAnchors(graph,toleranceM=1e-6){
 if(!Number.isFinite(toleranceM)||toleranceM<=0)throw new RangeError("toleranceM must be positive finite");
 const validation=validateAssembly(graph);
 if(!validation.ok)return {status:"invalid-schema",validation};
 const parts=new Map(graph.parts.map(p=>[p.id,p]));
 const poses=new Map();
 function world(id){
  if(poses.has(id))return poses.get(id);
  const p=parts.get(id),q=norm(p.pose.rotation);
  const w=p.parent===null?{position:[...p.pose.position],rotation:q}:(()=>{
   const parent=world(p.parent);
   return {position:add(parent.position,rotate(parent.rotation,p.pose.position)),rotation:norm(mul(parent.rotation,q))};
  })();
  poses.set(id,w);return w;
 }
 const leader=new Map(graph.parts.map(p=>[p.id,p.id]));
 function find(id){while(leader.get(id)!==id)id=leader.get(id);return id;}
 const cycleClosingJoints=[],joints=[];
 for(const j of graph.joints){
  const a=world(j.a),b=world(j.b);
  const anchorA=add(a.position,rotate(a.rotation,j.anchorA));
  const anchorB=add(b.position,rotate(b.rotation,j.anchorB));
  const delta=sub(anchorB,anchorA),distanceM=Math.hypot(...delta);
  const u=find(j.a),v=find(j.b);
  if(u===v)cycleClosingJoints.push(j.id);else leader.set(v,u);
  const result={id:j.id,type:j.type,anchorA,anchorB,distanceM,coincident:distanceM<=toleranceM};
  if(j.type!=="fixed")result.axisWorld=norm(rotate(a.rotation,norm(j.axis)));
  if(j.type==="prismatic"){
   result.axialOffsetM=dot(delta,result.axisWorld);
   result.transverseDistanceM=Math.hypot(...sub(delta,result.axisWorld.map(x=>x*result.axialOffsetM)));
   result.transverselyAligned=result.transverseDistanceM<=toleranceM;
  }
  joints.push(result);
 }
 const mismatchIds=joints.filter(j=>!j.coincident).map(j=>j.id);
 return {status:"anchor-inspection",toleranceM,anchorStatus:joints.length===0?"no-joints":mismatchIds.length?"noncoincident":"coincident",topology:cycleClosingJoints.length?"closed-loop-unverified":"acyclic-joint-graph",cycleClosingJoints,mismatchIds,worldPoses:graph.parts.map(p=>({id:p.id,...world(p.id)})),joints,physicalFeasibility:"not-evaluated"};
}
