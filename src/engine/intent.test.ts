import assert from 'node:assert/strict';
import test from 'node:test';
import {compileScene, auditScene} from './intent.ts';

test('Counts, scoped finishes, lighting and positions survive a second independent audit',()=>{
  const prompt='Two blue cars left of a red dragon at sunset';
  const {items,rules,audit}=compileScene(prompt);
  assert.equal(items.length,3);
  assert.equal(rules.dayTime,18);
  assert.ok(audit.complete,JSON.stringify(audit.checks.filter(c=>c.status!=='matched')));
  assert.deepEqual(auditScene(prompt,items,{rules}),audit);
  const [a,b,c]=items;
  assert.ok(a.position[0]<b.position[0] && b.position[0]<c.position[0]);
  assert.notEqual(a.blueprint,b.blueprint);
  a.blueprint.materialPalette[0].color='#FF0000';
  assert.notEqual(a.blueprint.materialPalette[0].color,b.blueprint.materialPalette[0].color);
  c.position=[...a.position];
  const review=auditScene(prompt,items);
  for (const kind of ['color','relation','coherence','environment']) {
    assert.ok(review.checks.some(c=>c.kind===kind && c.status!=='matched'),kind);
  }
});

test('The rescue VTOL needs both rotors and its actual cockpit glass',()=>{
  const prompt='Weathered orange rescue VTOL with twin ducted rotors, a glass cockpit and landing gear';
  const {items,audit}=compileScene(prompt);
  assert.ok(audit.complete);
  const bp=items[0].blueprint;
  bp.parts=bp.parts.filter(p=>p.id!=='rotor_l');
  bp.materialPalette[3].textureType='rubber';
  const review=auditScene(prompt,items);
  for (const w of ['glass','twin']) assert.ok(review.checks.some(c=>c.phrase===w && c.status==='missing'));
});

test('Color requests apply to real wheel materials without painting the whole model',()=>{
  const {items:[hero],audit}=compileScene('blue car with four red wheels');
  assert.ok(audit.complete);
  const {parts,materialPalette:palette}=hero.blueprint;
  const wheels=parts.filter(p=>p.role==='wheel'||p.role==='steer_wheel');
  assert.equal(wheels.length,4);
  for (const part of wheels) assert.notEqual(palette[part.materialIndex].color,palette[0].color);
  assert.ok(!auditScene('blue car with six red wheels',[hero]).complete);
  assert.ok(!auditScene('blue car with four green wheels',[hero]).complete);
  assert.ok(!auditScene('blue dragon',[hero]).complete);
});

test('Edits preserve the original and avoid shared palette bleed or template replacement',()=>{
  const target=compileScene('red dragon').items[0].blueprint;
  const before=structuredClone(target);
  const result=compileScene('make the wings gold',{target});
  assert.deepEqual(target,before);
  assert.ok(result.audit.complete);
  const bp=result.items[0].blueprint;
  assert.equal(bp.materialPalette[0].color,target.materialPalette[0].color);
  assert.ok(bp.parts.some(p=>p.role==='wing_l' && bp.materialPalette[p.materialIndex].textureType==='gold'));
  assert.equal(compileScene('turn invisible',{target}).items.length,0);
});

test('Unrecognized words, capacity limits and structural failures stay visible',()=>{
  const missing=compileScene('transdimensional blorptopus');
  assert.equal(missing.items.length,0);
  assert.ok(!missing.audit.complete);
  const {items,audit}=compileScene('10000 iridescent cars',{maxEntities:2});
  assert.equal(items.length,2);
  for (const phrase of ['10000','iridescent']) assert.ok(audit.checks.some(c=>c.phrase===phrase && c.status!=='matched'));
  const [hero]=items;
  hero.blueprint.parts[0].parentId='missing';
  assert.ok(!auditScene('car',[hero]).complete);
  assert.equal(compileScene('car',{maxEntities:0}).items.length,0);
});

test('Scene layout respects existing instances, depth and persistent elevation',()=>{
  const first=compileScene('a car');
  const next=compileScene('a car behind a tank',{obstacles:first.items});
  assert.notDeepEqual(next.items[0].position,first.items[0].position);
  assert.ok(next.items[0].position[2]<next.items[1].position[2]);
  const above=compileScene('dragon above castle');
  assert.ok(above.items[0].position[1]>above.items[1].position[1]);
  assert.ok(above.items[0].blueprint.physics.isStatic);
  assert.ok(above.audit.complete);
});
