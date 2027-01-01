// Isolated sparse brick experiment for validated field-graph-v2 only.
// The compiled primitive / CSG / rigid-uniform transform field is theoretically
// 1-Lipschitz in exact arithmetic. Numeric margin is conservative heuristic,
// not a formal floating-point enclosure proof or arbitrary-callback guarantee.
import {compileGraph} from './field-graph-v2.mjs';
// Field is negative inside; finite regular-grid samples, linear interpolation.
const MAX_N=64, MAX_VERT=100000, MAX_TRI=200000;
const TETS=[[0,1,3,7],[0,3,2,7],[0,2,6,7],[0,6,4,7],[0,4,5,7],[0,5,1,7]];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const avg=ps=>[0,1,2].map(i=>ps.reduce((s,p)=>s+p[i],0)/ps.length);
export function extractSparse(graph,{min,max,n}){
 if(!Number.isInteger(n)||n<2||n>MAX_N)throw Error('FIELD_OR_RESOLUTION');
 const field=compileGraph(graph).field;
 if(![min,max].every(a=>Array.isArray(a)&&a.length===3&&Array.from(a).every(v=>Number.isFinite(v)&&Math.abs(v)<=20))||min.some((v,i)=>max[i]-v<1e-4))throw Error('BOUNDS');
 const t0=performance.now(),m=n+1,c=m*m*m,values=new Float64Array(c);values.fill(NaN);
 let evaluations=0;
 const idx=(i,j,k)=>i+m*(j+m*k);
 const step=max.map((x,i)=>(x-min[i])/n);
 const xyz=id=>[min[0]+(id%m)*step[0],min[1]+(Math.floor(id/m)%m)*step[1],min[2]+Math.floor(id/(m*m))*step[2]];
 const get=(id)=>{
  if(!Number.isNaN(values[id]))return values[id];
  const f=field(xyz(id));evaluations++;
  if(!Number.isFinite(f)||Math.abs(f)>1e20)throw Error('FIELD_VALUE');
  if(f===0)throw Error('GRID_ZERO');
  const x=id%m,y=Math.floor(id/m)%m,z=Math.floor(id/(m*m));
  if((x===0||y===0||z===0||x===n||y===n||z===n)&&f<0)throw Error('BOUNDARY_INSIDE');
  values[id]=f;return f;
 };
 // Preserve every original boundary-grid check, even for pruned bricks.
 for(let z=0;z<m;z++)for(let y=0;y<m;y++)for(let x=0;x<m;x++){
  if(x===0||y===0||z===0||x===n||y===n||z===n)get(idx(x,y,z));
 }
 const BRICK=4,bn=Math.ceil(n/BRICK),active=new Uint8Array(bn**3);
 const brickId=(x,y,z)=>x+bn*(y+bn*z);
 let prunedCells=0,activeCells=0,prunedBricks=0;
 for(let bz=0;bz<bn;bz++)for(let by=0;by<bn;by++)for(let bx=0;bx<bn;bx++){
  const lo=[bx,by,bz].map(i=>i*BRICK),hi=lo.map(i=>Math.min(n,i+BRICK));
  const ci=lo.map((v,j)=>Math.floor((v+hi[j])/2)),id=idx(...ci),f=get(id);
  const p=xyz(id),a=xyz(idx(...lo)),b=xyz(idx(...hi));
  // Max Euclidean distance to a corner; center is an actual original lattice
  // vertex, including partial bricks. Margin is in world field units.
  const radius=Math.hypot(...p.map((v,j)=>Math.max(Math.abs(v-a[j]),Math.abs(v-b[j]))));
  const margin=1e-5+1e-6*Math.max(1,Math.abs(f),radius);
  const count=hi.reduce((q,v,j)=>q*(v-lo[j]),1);
  if(Math.abs(f)>radius+margin){prunedBricks++;prunedCells+=count;}
  else {active[brickId(bx,by,bz)]=1;activeCells+=count;}
 }
 const positions=[],indices=[],cache=new Map();
 function edge(a,b){
  if(a>b)[a,b]=[b,a];
  const key=a*c+b;
  if(cache.has(key))return cache.get(key);
  if((values[a]<0)===(values[b]<0))throw Error('NON_CROSSING');
  const p=xyz(a),q=xyz(b),t=values[a]/(values[a]-values[b]);
  const v=p.map((x,i)=>Math.fround(x+t*(q[i]-x)));
  if(positions.length/3>=MAX_VERT)throw Error('VERTEX_CAP');
  const id=positions.length/3; positions.push(...v); cache.set(key,id); return id;
 }
 const point=i=>positions.slice(3*i,3*i+3);
 function tri(a,b,c,dir){
  const norm=cross(sub(point(b),point(a)),sub(point(c),point(a)));
  const s=dot(norm,dir);
  if(!Number.isFinite(s)||s===0||new Set([a,b,c]).size!==3)throw Error('DEGENERATE');
  if(indices.length/3>=MAX_TRI)throw Error('TRIANGLE_CAP');
  if(s>0)indices.push(a,b,c);else indices.push(a,c,b);
 }
 for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  if(!active[brickId(Math.floor(x/BRICK),Math.floor(y/BRICK),Math.floor(z/BRICK))])continue;
  const cube=Array.from({length:8},(_,b)=>idx(x+(b&1),y+((b>>1)&1),z+((b>>2)&1)));
  for(const id of cube)get(id);
  for(const tet of TETS){
   const neg=[],pos=[];
   for(const b of tet){const i=cube[b];(values[i]<0?neg:pos).push(i);}
   if(!neg.length||!pos.length)continue;
   const dir=sub(avg(pos.map(xyz)),avg(neg.map(xyz)));
   if(neg.length===1){const a=neg[0],v=pos.map(b=>edge(a,b));tri(...v,dir);}
   else if(pos.length===1){const a=pos[0],v=neg.map(b=>edge(a,b));tri(...v,dir);}
   else{
    const [a,b]=neg,[c,d]=pos;
    const u=edge(a,c),v=edge(a,d),w=edge(b,d),s=edge(b,c);
    tri(u,v,w,dir);tri(u,w,s,dir);
   }
  }
 }
 if(!indices.length)throw Error('EMPTY_SURFACE');
 return {positions:new Float32Array(positions),indices:new Uint32Array(indices),samples:c,evaluations,activeCells,prunedCells,prunedBricks,ms:performance.now()-t0};
}
// Indexed edge-incidence, orientation, vertex-link connectivity and Euler by component.
// This is not a geometric self-intersection or approximation-completeness proof.
export function inspect(mesh){
 const {positions:p,indices:ix}=mesh,V=p.length/3,F=ix.length/3;
 if(!Number.isInteger(V)||!Number.isInteger(F)||!V||!F||!p.every(Number.isFinite)||!ix.every(i=>Number.isInteger(i)&&i>=0&&i<V))throw Error('BAD_BUFFER');
 const pt=i=>[p[3*i],p[3*i+1],p[3*i+2]],edges=new Map(),links=Array.from({length:V},()=>new Map()),parent=Array.from({length:V},(_,i)=>i),used=new Set();
 function find(x){while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x];}return x;}
 function join(a,b){parent[find(a)]=find(b);}
 function link(v,a,b){const m=links[v];if(!m.has(a))m.set(a,new Set());if(!m.has(b))m.set(b,new Set());m.get(a).add(b);m.get(b).add(a);}
 let degenerate=0,volume=0;
 for(let i=0;i<ix.length;i+=3){
  const [a,b,c]=ix.subarray(i,i+3),A=pt(a),B=pt(b),C=pt(c);
  if(new Set([a,b,c]).size!==3||Math.hypot(...cross(sub(B,A),sub(C,A)))===0)degenerate++;
  volume+=dot(A,cross(B,C))/6;
  for(const [u,v] of [[a,b],[b,c],[c,a]]){
   const lo=Math.min(u,v),hi=Math.max(u,v),key=lo*V+hi;
   const rec=edges.get(key)||{u:lo,count:0,net:0};rec.count++;rec.net+=u<v?1:-1;edges.set(key,rec);
   used.add(u);used.add(v);join(u,v);
  }
  link(a,b,c);link(b,c,a);link(c,a,b);
 }
 let boundary=0,nonmanifold=0,winding=0,badLinks=0;
 const components=new Map();
 const comp=v=>{const id=find(v);if(!components.has(id))components.set(id,{v:0,e:0,f:0,volume:0});return components.get(id);};
 for(const v of used){
  comp(v).v++;
  const m=links[v],seen=new Set(),q=[m.keys().next().value];
  while(q.length){const u=q.pop();if(seen.has(u))continue;seen.add(u);for(const w of m.get(u))q.push(w);}
  if(seen.size!==m.size||[...m.values()].some(s=>s.size!==2))badLinks++;
 }
 for(const e of edges.values()){comp(e.u).e++;if(e.count===1)boundary++;else if(e.count!==2)nonmanifold++;if(e.count===2&&e.net!==0)winding++;}
 for(let i=0;i<ix.length;i+=3){const [a,b,c]=ix.subarray(i,i+3),co=comp(a);co.f++;co.volume+=dot(pt(a),cross(pt(b),pt(c)))/6;}
 const connected=[...components.values()].map(x=>({...x,euler:x.v-x.e+x.f}));
 return {vertices:V,faces:F,edges:edges.size,boundary,nonmanifold,winding,badLinks,degenerate,unused:V-used.size,volume,connected};
}

