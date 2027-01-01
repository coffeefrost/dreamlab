import assert from 'node:assert/strict';
import {extract,inspect} from './field-mesh.core.mjs';
const norm=([x,y,z])=>Math.hypot(x,y,z);
const fixtures=[
 ['sphere',p=>norm(p)-1,1,[2],4*Math.PI/3],
 ['shell',p=>Math.max(norm(p)-1.4,.8-norm(p)),2,[2,2],4*Math.PI/3*(1.4**3-.8**3)],
 ['bore',p=>Math.max(norm(p)-1.4,.5-Math.hypot(p[0],p[1])),1,[0],4*Math.PI/3*(1.4**2-.5**2)**1.5]
];
const bounds={min:[-1.91,-1.83,-1.77],max:[1.86,1.92,1.97]};
for(const n of [16,32])for(const [id,field,components,eulers,expected] of fixtures){
 const mesh=extract(field,{...bounds,n}),stats=inspect(mesh);
 for(const key of ['boundary','nonmanifold','winding','badLinks','degenerate','unused'])assert.equal(stats[key],0,id+' '+key);
 assert.equal(stats.connected.length,components);
 assert.deepEqual(stats.connected.map(c=>c.euler).sort(),eulers);
 assert.ok(Math.abs(stats.volume-expected)/expected<(n===16?.13:.04),id+' volume');
 if(id==='shell')assert.ok(stats.connected.some(c=>c.volume<0)&&stats.connected.some(c=>c.volume>0));
 console.log(JSON.stringify({id,n,samples:mesh.samples,ms:+mesh.ms.toFixed(2),bytes:mesh.positions.byteLength+mesh.indices.byteLength,volumeErrorFraction:Math.abs(stats.volume-expected)/expected,...stats}));
}
for(const [id,fn] of [
 ['resolution',()=>extract(()=>1,{...bounds,n:33})],
 ['boundary',()=>extract(()=>-1,{...bounds,n:16})],
 ['grid zero',()=>extract(()=>0,{...bounds,n:16})],
 ['nonfinite',()=>extract(()=>NaN,{...bounds,n:16})],
 ['empty',()=>extract(()=>1,{...bounds,n:16})],
 ['bounds',()=>extract(()=>1,{min:[0,0,0],max:[1,1,0],n:16})]
]){assert.throws(fn);console.log('rejected',id);}
const sample=extract(fixtures[0][1],{...bounds,n:16});
const corrupted={positions:sample.positions,indices:sample.indices.slice(3)};
assert.ok(inspect(corrupted).boundary>0);console.log('detected removed face');
const flipped={positions:sample.positions,indices:sample.indices.slice()};
[flipped.indices[0],flipped.indices[1]]=[flipped.indices[1],flipped.indices[0]];
assert.ok(inspect(flipped).winding>0);console.log('detected flipped face');

