// V3-scalar candidate: data-only closed-form field graph with explicit transformQuat. The public contract is parsed JSON values,
// not live arbitrary JS objects/proxies; no eval, scripting, dynamic imports or I/O.
export const LIMITS=Object.freeze({nodes:128,depth:12,coordinate:20,minFeature:1e-4,maxFeature:10,scaleMin:.05,scaleMax:10,accScaleMin:.01,accScaleMax:20,maxBlend:2});
const L=LIMITS,finite=x=>typeof x==='number'&&Number.isFinite(x);
const fail=(s)=>{throw Error(s)};
const sub=(p,q)=>p.map((x,i)=>x-q[i]);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function keys(x,k){
 if(x===null||typeof x!=='object'||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==k.length||!k.every(a=>Object.hasOwn(x,a)))fail('FIELDS');
}
function num(x,min,max){if(!finite(x)||x<min||x>max)fail('NUMBER');return x;}
function vec(x,min,max){if(!Array.isArray(x)||x.length!==3||!Array.from(x).every(v=>finite(v)&&v>=min&&v<=max))fail('VECTOR');return [...x];}
const center=x=>vec(x,-L.coordinate,L.coordinate);
function quaternion(q){
 if(!Array.isArray(q)||q.length!==4||!Array.from(q).every(v=>finite(v)&&Math.abs(v)<=1))fail('QUATERNION');
 const n=Math.hypot(...q);
 if(Math.abs(n-1)>1e-6)fail('QUATERNION_NORM');
 return q.map(v=>v/n); // canonical numerical unit length, input tolerance is explicit
}
function matrix([x,y,z,w]){
 return [[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
         [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
         [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];
}
const rowDot=(r,p)=>r[0]*p[0]+r[1]*p[1]+r[2]*p[2];
const minV=(a,b)=>a.map((x,i)=>Math.min(x,b[i]));
const maxV=(a,b)=>a.map((x,i)=>Math.max(x,b[i]));
function validate(root){
 let count=0;
 const seen=new WeakSet();
 function rec(d,depth,scale){
  if(d===null||typeof d!=='object'||Array.isArray(d))fail('NODE');
  if(seen.has(d))fail('CYCLE_OR_ALIAS');
  seen.add(d);
  if(++count>L.nodes||depth>L.depth)fail('BUDGET');
  const feature=x=>num(x,Math.max(L.minFeature,L.minFeature/scale),L.maxFeature);
  const k=d.kind;
  switch(k){
   case 'sphere':keys(d,['kind','center','r']);return {kind:k,center:center(d.center),r:feature(d.r)};
   case 'cappedCylinder':keys(d,['kind','center','axis','radius','halfHeight']);if(d.axis!=='z')fail('AXIS');return {kind:k,center:center(d.center),axis:'z',radius:feature(d.radius),halfHeight:feature(d.halfHeight)};
   case 'box':keys(d,['kind','center','halfExtents']);return {kind:k,center:center(d.center),halfExtents:vec(d.halfExtents,Math.max(L.minFeature,L.minFeature/scale),L.maxFeature)};
   case 'capsule':keys(d,['kind','center','axis','radius','halfSegment']);if(d.axis!=='z')fail('AXIS');return {kind:k,center:center(d.center),axis:'z',radius:feature(d.radius),halfSegment:num(d.halfSegment,0,L.maxFeature)};
   case 'torus':{keys(d,['kind','center','axis','majorRadius','minorRadius']);if(d.axis!=='z')fail('AXIS');const R=feature(d.majorRadius),r=feature(d.minorRadius);if(R-r<L.minFeature/scale)fail('TORUS_HOLE');return {kind:k,center:center(d.center),axis:'z',majorRadius:R,minorRadius:r};}
   case 'difference':case 'union':case 'intersection':case 'smoothUnion':{
    keys(d,k==='smoothUnion'?['kind','left','right','k']:['kind','left','right']);
    const out={kind:k,left:rec(d.left,depth+1,scale),right:rec(d.right,depth+1,scale)};
    if(k==='smoothUnion')out.k=num(d.k,Math.max(L.minFeature,L.minFeature/scale),L.maxBlend);
    return out;
   }
   case 'transform':{
    keys(d,['kind','translate','rotateZ','scale','child']);
    const s=num(d.scale,L.scaleMin,L.scaleMax),combined=scale*s;
    if(combined<L.accScaleMin||combined>L.accScaleMax)fail('ACC_SCALE');
    return {kind:k,translate:center(d.translate),rotateZ:num(d.rotateZ,-2*Math.PI,2*Math.PI),scale:s,child:rec(d.child,depth+1,combined)};
   }
   case 'transformQuat':{
    keys(d,['kind','translate','rotation','scale','child']);
    const s=num(d.scale,L.scaleMin,L.scaleMax),combined=scale*s;
    if(combined<L.accScaleMin||combined>L.accScaleMax)fail('ACC_SCALE');
    return {kind:k,translate:center(d.translate),rotation:quaternion(d.rotation),scale:s,child:rec(d.child,depth+1,combined)};
   }
   default:fail('KIND');
  }
 }
 return {tree:rec(root,1,1),count};
}
// Conservative enclosure of f(p)<=t, t>=0, for this specific grammar.
// For smooth min, min(a,b)<=t+k/4; recursively propagate positive threshold.
function enclosure(d,t){
 const around=e=>({min:d.center.map((x,i)=>x-e[i]-t),max:d.center.map((x,i)=>x+e[i]+t)});
 switch(d.kind){
  case 'sphere':return around([d.r,d.r,d.r]);
  case 'cappedCylinder':return around([d.radius,d.radius,d.halfHeight]);
  case 'box':return around(d.halfExtents);
  case 'capsule':return around([d.radius,d.radius,d.radius+d.halfSegment]);
  case 'torus':return around([d.majorRadius+d.minorRadius,d.majorRadius+d.minorRadius,d.minorRadius]);
  case 'difference':return enclosure(d.left,t);
  case 'intersection':case 'union':case 'smoothUnion':{
   const q=t+(d.kind==='smoothUnion'?d.k/4:0),a=enclosure(d.left,q),b=enclosure(d.right,q);
   // union enclosure is conservative even for intersection; avoids empty-box special cases.
   return {min:minV(a.min,b.min),max:maxV(a.max,b.max)};
  }
  case 'transformQuat':{
   const b=enclosure(d.child,t/d.scale),R=matrix(d.rotation),points=[];
   for(let i=0;i<8;i++){
    const p=[0,1,2].map(j=>(i&(1<<j)?b.max[j]:b.min[j])*d.scale);
    points.push(R.map((r,j)=>rowDot(r,p)+d.translate[j]));
   }
   // Pad numerical corner computation; does not prove interval-rounding certification.
   const pad=64*Number.EPSILON*Math.max(1,...points.flat().map(Math.abs),...b.min.map(Math.abs),...b.max.map(Math.abs));
   return {min:[0,1,2].map(j=>Math.min(...points.map(p=>p[j]))-pad),max:[0,1,2].map(j=>Math.max(...points.map(p=>p[j]))+pad)};
  }
  case 'transform':{
   const b=enclosure(d.child,t/d.scale),co=Math.cos(d.rotateZ),si=Math.sin(d.rotateZ),p=[];
   for(let i=0;i<8;i++){
    const [x,y,z]=[0,1,2].map(j=>(i&(1<<j)?b.max[j]:b.min[j])*d.scale);
    p.push([co*x-si*y+d.translate[0],si*x+co*y+d.translate[1],z+d.translate[2]]);
   }
   return {min:[0,1,2].map(j=>Math.min(...p.map(v=>v[j]))),max:[0,1,2].map(j=>Math.max(...p.map(v=>v[j])))};
  }
 }
}
function build(d){
 // Each closure is constructed once after validation; hot evaluation takes scalars only.
 switch(d.kind){
  case 'sphere':{
   const [cx,cy,cz]=d.center,r=d.r;
   return (x,y,z)=>Math.hypot(x-cx,y-cy,z-cz)-r;
  }
  case 'cappedCylinder':{
   const [cx,cy,cz]=d.center,r=d.radius,h=d.halfHeight;
   return (x,y,z)=>{const a=Math.hypot(x-cx,y-cy)-r,b=Math.abs(z-cz)-h;return Math.hypot(Math.max(a,0),Math.max(b,0))+Math.min(Math.max(a,b),0);};
  }
  case 'box':{
   const [cx,cy,cz]=d.center,[hx,hy,hz]=d.halfExtents;
   return (x,y,z)=>{const a=Math.abs(x-cx)-hx,b=Math.abs(y-cy)-hy,c=Math.abs(z-cz)-hz;return Math.hypot(Math.max(a,0),Math.max(b,0),Math.max(c,0))+Math.min(Math.max(a,b,c),0);};
  }
  case 'capsule':{
   const [cx,cy,cz]=d.center,r=d.radius,h=d.halfSegment;
   return (x,y,z)=>{const q=z-cz;return Math.hypot(x-cx,y-cy,q-clamp(q,-h,h))-r;};
  }
  case 'torus':{
   const [cx,cy,cz]=d.center,R=d.majorRadius,r=d.minorRadius;
   return (x,y,z)=>Math.hypot(Math.hypot(x-cx,y-cy)-R,z-cz)-r;
  }
  case 'difference':case 'union':case 'intersection':case 'smoothUnion':{
   const a=build(d.left),b=build(d.right);
   if(d.kind==='difference')return (x,y,z)=>Math.max(a(x,y,z),-b(x,y,z));
   if(d.kind==='union')return (x,y,z)=>Math.min(a(x,y,z),b(x,y,z));
   if(d.kind==='intersection')return (x,y,z)=>Math.max(a(x,y,z),b(x,y,z));
   const k=d.k;
   return (x,y,z)=>{const u=a(x,y,z),v=b(x,y,z),h=Math.max(k-Math.abs(u-v),0);return Math.min(u,v)-h*h/(4*k);};
  }
  case 'transformQuat':{
   const f=build(d.child),R=matrix(d.rotation),s=d.scale,[tx,ty,tz]=d.translate;
   // R^T matrix coefficients; preserve v2 rowDot left-to-right arithmetic.
   const [[r00,r01,r02],[r10,r11,r12],[r20,r21,r22]]=R;
   return (x,y,z)=>{const a=x-tx,b=y-ty,c=z-tz;
    return s*f((r00*a+r10*b+r20*c)/s,(r01*a+r11*b+r21*c)/s,(r02*a+r12*b+r22*c)/s);};
  }
  case 'transform':{
   const f=build(d.child),co=Math.cos(d.rotateZ),si=Math.sin(d.rotateZ),s=d.scale,[tx,ty,tz]=d.translate;
   return (x,y,z)=>{const a=x-tx,b=y-ty,c=z-tz;return s*f((co*a+si*b)/s,(-si*a+co*b)/s,c/s);};
  }
 }
}
export function compileGraph(data){
 const {tree,count}=validate(data),bounds=enclosure(tree,0);
 if(![...bounds.min,...bounds.max].every(v=>finite(v)&&Math.abs(v)<=L.coordinate))fail('WORLD_BOUNDS');
 const fn=build(tree);
 // Public queries accept only bounded finite coordinate triples.
 const field=p=>{if(!Array.isArray(p)||p.length!==3)fail('QUERY');const x=p[0],y=p[1],z=p[2];if(!finite(x)||!finite(y)||!finite(z)||Math.abs(x)>L.coordinate||Math.abs(y)>L.coordinate||Math.abs(z)>L.coordinate)fail('QUERY');const v=fn(x,y,z);if(!finite(v))fail('FIELD_VALUE');return v;};
 return {field,bounds,nodes:count};
}

