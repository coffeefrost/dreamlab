import {validateAssembly} from "./assembly-validator.mjs";
import {projectJoint} from "./assembly-projection.mjs";
const freeze=x=>{if(x!==null&&typeof x==="object"){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
// Input is the caller's explicitly declared zero-reference parsed JSON graph.
// Never derive a new zero reference from a moved snapshot. No dynamics.
export function createJointController(zeroReferenceGraph,jointId){
 const schema=validateAssembly(zeroReferenceGraph);
 if(!schema.ok)return {ok:false,code:"SCHEMA",detail:schema};
 const reference=freeze(structuredClone(zeroReferenceGraph));
 const apply=value=>projectJoint(reference,{schema:1,jointId,reference:"input-zero-pose",value});
 const initial=apply(0);
 if(!initial.ok)return structuredClone(initial);
 let accepted=freeze(initial);
 const snapshot=()=>structuredClone({value:accepted.receipt.value,graph:accepted.graph,receipt:accepted.receipt});
 function setValue(value){
  const projected=apply(value);
  if(!projected.ok)return structuredClone(projected);
  accepted=freeze(projected);
  return {ok:true,...snapshot()};
 }
 return {ok:true,controller:Object.freeze({setValue,snapshot})};
}
