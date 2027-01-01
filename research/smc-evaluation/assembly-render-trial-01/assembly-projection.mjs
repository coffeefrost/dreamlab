import {validateAssembly} from "./assembly-validator.mjs";
import {inspectAnchors} from "./assembly-anchor-oracle.mjs";
const TOL=1e-6;
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const scale=(a,s)=>a.map(x=>x*s);
const norm=a=>scale(a,1/Math.hypot(...a));
const mul=(a,b)=>[
 a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
 a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
 a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
 a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]
];
const rotate=(q,v)=>mul(mul(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]).slice(0,3);
const reject=(code,detail)=>({ok:false,code,...(detail?{detail}:{})});
// Explicit reference: graph supplies the zero-coordinate child pose, not its
// current moved pose. Single joint only; B must be a leaf directly parented
// by A. All other world poses remain unchanged. No dynamics or collision.
export function projectJoint(graph,request){
 const schema=validateAssembly(graph);
 if(!schema.ok)return reject("SCHEMA",schema);
 if(request===null||typeof request!=="object"||Object.getPrototypeOf(request)!==Object.prototype||
   Object.keys(request).length!==4||!["schema","jointId","reference","value"].every(k=>Object.hasOwn(request,k))||
   request.schema!==1||request.reference!=="input-zero-pose"||typeof request.jointId!=="string"||
   typeof request.value!=="number"||!Number.isFinite(request.value))return reject("REQUEST");
 const initial=inspectAnchors(graph,TOL);
 if(initial.topology==="closed-loop-unverified")return reject("CLOSED_LOOP");
 if(graph.joints.length!==1)return reject("SINGLE_JOINT_ONLY");
 const j=graph.joints[0];
 if(request.jointId!==j.id)return reject("JOINT_ID");
 const child=graph.parts.find(p=>p.id===j.b),value=request.value;
 if(child.parent!==j.a||graph.parts.some(p=>p.parent===j.b))return reject("DIRECT_LEAF_ONLY");
 if(!initial.joints[0].coincident)return reject("REFERENCE_ANCHORS");
 if(j.type==="fixed"){
  if(value!==0)return reject("LIMIT");
 }else{
  if(j.limits[0]>0||j.limits[1]<0)return reject("REFERENCE_LIMIT");
  if(value<j.limits[0]||value>j.limits[1])return reject("LIMIT");
 }
 const q0=norm(child.pose.rotation),axis=j.type==="fixed"?null:norm(j.axis);
 const q=j.type==="revolute"?norm(mul([...scale(axis,Math.sin(value/2)),Math.cos(value/2)],q0)):q0;
 const target=j.type==="prismatic"?add(j.anchorA,scale(axis,value)):j.anchorA;
 const position=sub(target,rotate(q,j.anchorB));
 const projected=structuredClone(graph);
 projected.parts.find(p=>p.id===j.b).pose={position,rotation:q};
 const validated=validateAssembly(projected);
 if(!validated.ok)return reject("PROJECTED_SCHEMA",validated);
 const check=inspectAnchors(projected,TOL),joint=check.joints[0];
 const desired=j.type==="prismatic"?scale(joint.axisWorld,value):[0,0,0];
 const residualM=Math.hypot(...sub(sub(joint.anchorB,joint.anchorA),desired));
 if(residualM>TOL)return reject("ANCHOR_RESIDUAL");
 return {ok:true,graph:projected,receipt:{jointId:j.id,jointType:j.type,reference:request.reference,
  value,unit:j.type==="revolute"?"radians":j.type==="prismatic"?"metres":"none",
  toleranceM:TOL,residualM,anchorDistanceM:joint.distanceM,physicalFeasibility:"not-evaluated"}};
}
