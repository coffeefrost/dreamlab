// Trace consistency only. Evidence is a caller-supplied label, never verified
// provenance or a measured renderer/GPU latency claim. Frame visiblePixels must
// represent the target object, excluding background, in the claimed observation.
// "complete" is terminal for a revision; firstVisibleMs remains null if no
// qualifying frame was logged before completion/cancellation.
export function summarize({schema, evidence, events}) {
  if(schema!==1||!["synthetic","cpu-raster","gpu-readback"].includes(evidence)||!Array.isArray(events)) throw Error("header");
  const out=[],terminated=new Set(); let active=null,last=-1,seq=-1,rev=-1;
  const int=x=>Number.isSafeInteger(x)&&x>=0;
  for(const e of events) {
    if(!int(e.seq)||e.seq!==seq+1||!Number.isFinite(e.ms)||e.ms<0||e.ms<last||!int(e.rev)) throw Error("order");
    seq=e.seq;last=e.ms;
    if(e.type==="begin") {
      if(active||e.rev<=rev) throw Error("overlapping/stale begin");
      rev=e.rev; active={rev,t0:e.ms,mesh:null,firstMeshMs:null,firstVisibleMs:null,completionMs:null,finalTriangles:null,status:"running",discarded:0};out.push(active);continue;
    }
    if(e.type==="discard") {
      if(!active||e.rev>=active.rev||!terminated.has(e.rev)) throw Error("not known stale");
      active.discarded++;continue;
    }
    if(!active||e.rev!==active.rev) throw Error("stale/unowned");
    const elapsed=e.ms-active.t0;
    if(e.type==="mesh") {
      if(!int(e.triangles)||!int(e.stage)||(active.mesh&&e.stage<=active.mesh.stage)) throw Error("mesh stage");
      active.mesh={stage:e.stage,triangles:e.triangles};
      if(e.triangles>0&&active.firstMeshMs===null)active.firstMeshMs=elapsed;
    } else if(e.type==="frame") {
      if(!active.mesh||e.stage!==active.mesh.stage||e.triangles!==active.mesh.triangles||!int(e.visiblePixels)||(e.visiblePixels>0&&e.triangles===0)) throw Error("frame mismatch");
      if(e.visiblePixels>0&&active.firstVisibleMs===null)active.firstVisibleMs=elapsed;
    } else if(e.type==="complete") {
      if(!active.mesh||!int(e.triangles)||e.triangles===0||e.triangles!==active.mesh.triangles||e.stage!==active.mesh.stage) throw Error("completion mismatch");
      active.completionMs=elapsed;active.finalTriangles=e.triangles;active.status="completed";terminated.add(active.rev);active=null;
    } else if(e.type==="cancel") {
      active.status="cancelled";terminated.add(active.rev);active=null;
    } else throw Error("event type");
  }
  return {schema,evidence,revisions:out.map(({mesh,t0,...r})=>r)};
}
