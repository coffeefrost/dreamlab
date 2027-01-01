import test from 'node:test';
import assert from 'node:assert/strict';
import {compileScene} from './intent.ts';
import {makeWorldBox} from '../shared/spatialSolver.ts';

test('mount hardware derives from different support dimensions and survives a repaint',()=>{
  for (const subject of ['bed','chair','table','sofa']){
    const {items}=compileScene(subject+' with four wheels and two flags and a rocket engine strapped to the back');
    assert.equal(items.length,1);
    const b=items[0].blueprint;
    assert.equal(b.parts.filter(p=>p.id.startsWith('flag_')).length,2);
    assert.equal(b.parts.filter(p=>p.role?.includes('wheel')).length,4);
    assert.ok(b.physics.isDrivable && !b.physics.isStatic);
    assert.ok(b.parts.find(p=>p.id==='jet_bell_0')!.position[2]>0);
    assert.equal(new Set(b.parts.map(p=>p.id)).size,b.parts.length);
    const repainted=compileScene('make it purple',{target:b}).items[0].blueprint;
    assert.deepEqual(repainted.parts.map(p=>p.position),b.parts.map(p=>p.position));
  }
});
test('riding preserves carrier articulation and places the rider on its saddle',()=>{
  const {items,audit}=compileScene("a building with arms and it has eyes at the top and it's riding a bike and playing a trumpet");
  assert.equal(items.length,1);
  const b=items[0].blueprint;
  const find=(id:string)=>b.parts.find(p=>p.id===id)!;
  const box=(id:string)=>makeWorldBox(find(id),find(id).position);
  assert.ok(Math.abs(box('podium').minY-box('ride_seat').maxY)<.04);
  assert.ok(find('eye_l').position[1]>find('band_1').position[1]);
  assert.ok(find('joint_2r') && find('trumpet_bell') && find('ride_wheel_f'));
  assert.ok(b.physics.isDrivable);
  assert.ok(audit.checks.find(c=>c.phrase==='playing')?.status!=='matched');
});
