import assert from 'node:assert/strict';
import {verify} from './geometry-oracle.mjs';
const sub=(p,q)=>p.map((x,i)=>x-q[i]);
function makeRef(d, fault='none'){
 switch(d.kind){
 case 'sphere':return p=>Math.hypot(...sub(p,d.center))-d.r;
 case 'cappedCylinder':return p=>{const [x,y,z]=sub(p,d.center);const a=Math.hypot(x,y)-d.radius,b=Math.abs(z)-d.halfHeight;return Math.hypot(Math.max(a,0),Math.max(b,0))+Math.min(Math.max(a,b),0);};
 case 'difference':{const a=makeRef(d.left,fault),b=makeRef(d.right,fault);return fault==='bore'&&d.right.kind==='cappedCylinder'?p=>Math.min(a(p),b(p)):p=>Math.max(a(p),-b(p));}
 case 'smoothUnion':{const a=makeRef(d.left,fault),b=makeRef(d.right,fault);return p=>{const l=a(p),r=b(p);if(fault==='smooth')return Math.min(l,r);const t=Math.min(1,Math.max(0,.5+.5*(r-l)/d.k));return r+(l-r)*t-d.k*t*(1-t);};}
 case 'transform':{const f=makeRef(d.child,fault),cs=Math.cos(d.rotateZ),sn=Math.sin(d.rotateZ);return p=>{const [x,y,z]=sub(p,d.translate).map(q=>q/d.scale);return d.scale*f([cs*x+sn*y,-sn*x+cs*y,z]);};}
 default:throw new Error('unknown fixture');
 }
}
const good=verify(d=>makeRef(d));
assert.equal(good.passed,true,JSON.stringify(good));
assert.equal(good.checks,35);
console.log('PASS reference',JSON.stringify(good));
for(const fault of ['bore','smooth']){
 const bad=verify(d=>makeRef(d,fault));
 assert.equal(bad.passed,false);
 assert.ok(bad.errors.some(x=>x.id.startsWith(fault)));
 console.log('PASS mutation detected',fault,bad.errors.length,JSON.stringify(bad.errors));
}

