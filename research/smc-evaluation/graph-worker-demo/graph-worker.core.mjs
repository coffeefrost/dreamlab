import {compileGraph} from '../field-graph-v3-scalar.mjs';
import {extract} from '../field-mesh-dense-alloc.core.mjs';
// Generic data-only graph worker protocol. At most one active revision and two
// requested stages. No provider/model, filesystem, runtime execution, renderer.
const MAX_GRAPH_BYTES=32768;
const own=(o,keys)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function boundsOf(b,graphBounds){
 if(!own(b,['min','max'])||![b.min,b.max].every(a=>Array.isArray(a)&&a.length===3&&Array.from(a).every(v=>finite(v)&&Math.abs(v)<=20))||b.min.some((v,i)=>b.max[i]-v<1e-4))throw Error('BOUNDS');
 if(b.min.some((v,i)=>v>graphBounds.min[i]||b.max[i]<graphBounds.max[i]))throw Error('GRAPH_ENCLOSURE');
 return {min:[...b.min],max:[...b.max]};
}
export function createGraphSession(send){
 let highest=0,active=null;
 const response=(rev,status,extra={})=>send({rev,status,...extra});
 function unavailable(rev){return response(rev,rev<=highest?'stale':'unowned')}
 return function handle(req){
  const rev=req?.rev;
  if(!Number.isSafeInteger(rev)||rev<1)return response(null,'error',{code:'REVISION'});
  if(req.type==='begin'){
   if(!own(req,['type','rev','graphJson','bounds']))return response(rev,'error',{code:'FIELDS'});
   if(rev<=highest)return response(rev,'stale');
   if(active)return response(rev,'busy');
   highest=rev;
   try{
    if(typeof req.graphJson!=='string'||req.graphJson.length>MAX_GRAPH_BYTES||new TextEncoder().encode(req.graphJson).byteLength>MAX_GRAPH_BYTES)throw Error('GRAPH_BYTES');
    const compiled=compileGraph(JSON.parse(req.graphJson)),bounds=boundsOf(req.bounds,compiled.bounds);
    active={rev,field:compiled.field,bounds,next:16};
    return response(rev,'ready',{nodes:compiled.nodes,bounds,stages:[16,32]});
   }catch(e){active=null;return response(rev,'error',{code:e instanceof SyntaxError?'JSON':String(e.message)});}
  }
  if(req.type==='cancel'){
   if(!own(req,['type','rev']))return response(rev,'error',{code:'FIELDS'});
   if(!active||active.rev!==rev)return unavailable(rev);
   active=null;return response(rev,'cancelled');
  }
  if(req.type==='stage'){
   if(!own(req,['type','rev','n']))return response(rev,'error',{code:'FIELDS'});
   if(!active||active.rev!==rev)return unavailable(rev);
   if(req.n!==active.next){active=null;return response(rev,'error',{code:'STAGE_ORDER'});}
   const n=req.n;
   try{
    const mesh=extract(active.field,{...active.bounds,n});
    const packet={rev,status:'mesh',n,terminal:n===32,samples:mesh.samples,extractMs:mesh.ms,positions:mesh.positions,indices:mesh.indices};
    if(n===32)active=null;else active.next=32;
    send(packet,[mesh.positions.buffer,mesh.indices.buffer]);
    return response(rev,'transfer',{n,positionsDetached:mesh.positions.byteLength===0,indicesDetached:mesh.indices.byteLength===0});
   }catch(e){active=null;return response(rev,'error',{code:String(e.message)});}
  }
  return response(rev,'error',{code:'TYPE'});
 };
}
