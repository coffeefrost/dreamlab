import assert from 'node:assert/strict';
import test from 'node:test';
import { compileInstantBlueprint } from './instantForge.ts';

test('compileInstantBlueprint compiles 18+ diverse prompts in under 20ms each', () => {
  const prompts = [
    'crimson stealth fighter jet',
    'crimson formula 1 car',
    'ice crystal dragon',
    'gaming pc setup',
    'medieval sword',
    'electric guitar',
    'pirate ship',
    'cat',
    'yellow excavator',
    'great white shark',
    'heavy mining tank',
    'cyberpunk plasma motorcycle',
    'industrial robot arm',
    'ancient golden castle',
    'alien quantum reactor',
    'giant emerald spider mech',
    'armored tank with wings and cannons',
    'something completely unheard of xyzzy',
  ];

  // Warm up V8 JIT once
  compileInstantBlueprint('warmup car');

  for (const prompt of prompts) {
    const t0 = performance.now();
    const bp = compileInstantBlueprint(prompt);
    const ms = performance.now() - t0;

    assert.ok(ms < 20, `Expected <20ms for "${prompt}", got ${ms.toFixed(2)}ms`);
    assert.ok(bp.parts.length >= 8, `Expected rich geometry (>=8 parts) for "${prompt}", got ${bp.parts.length}`);
    assert.ok(bp.materialPalette.length >= 5, `Expected varied PBR palette for "${prompt}"`);
    assert.ok(bp.maxHp >= 60, `Expected valid maxHp for "${prompt}"`);

    const ids = new Set(bp.parts.map((p) => p.id));
    for (const part of bp.parts) {
      assert.ok(part.materialIndex >= 0 && part.materialIndex < bp.materialPalette.length, `Invalid materialIndex on ${part.id}`);
      if (part.parentId) {
        assert.ok(ids.has(part.parentId), `Missing parentId "${part.parentId}" on ${part.id}`);
      }
      for (const d of part.dims) {
        assert.ok(Number.isFinite(d) && d > 0, `Invalid dim ${d} on ${part.id}`);
      }
    }
  }
});

test('compileInstantBlueprint produces sculpted recognizable geometries and hybrid attachments', () => {
  const jet = compileInstantBlueprint('crimson stealth fighter jet');
  assert.equal(jet.category, 'vehicle');
  assert.equal(jet.physics.isDrivable, true);
  assert.ok(jet.parts.some((p) => p.shape === 'wing_swept'));
  assert.ok(jet.parts.some((p) => p.shape === 'hull_smooth'));
  assert.equal(jet.materialPalette[0].color.toUpperCase(), '#A81F26');

  const f1 = compileInstantBlueprint('crimson formula 1 car');
  assert.equal(f1.category, 'vehicle');
  assert.equal(f1.physics.isDrivable, true);
  assert.ok(f1.parts.some((p) => p.shape === 'wheel_spoke'));
  assert.ok(f1.parts.some((p) => p.shape === 'wing_airfoil' || p.shape === 'wing_swept'));

  const dragon = compileInstantBlueprint('giant ice crystal dragon');
  assert.equal(dragon.category, 'creature');
  assert.ok(dragon.scale > 1.25, 'Expected giant scale modifier');
  assert.ok(dragon.parts.some((p) => p.shape === 'crystal_shard' || p.shape === 'wing_swept'));
  assert.equal(dragon.materialPalette[0].color.toUpperCase(), '#8BC0DE');

  const hybrid = compileInstantBlueprint('armored tank with wings and cannons');
  assert.equal(hybrid.category, 'vehicle');
  assert.ok(hybrid.parts.some((p) => p.shape === 'wing_swept'), 'Expected wing attachment on hybrid tank');
  assert.ok(hybrid.parts.some((p) => p.role === 'barrel_pitch' || p.id.includes('cannon')), 'Expected cannon parts on hybrid tank');

  const ship = compileInstantBlueprint('pirate ship');
  assert.ok(ship.parts.some((p) => p.shape === 'hull_smooth'));

  const pc = compileInstantBlueprint('gaming pc setup');
  assert.ok(pc.parts.length >= 10);

  const turret = compileInstantBlueprint('plasma railgun turret');
  assert.equal(turret.category, 'weapon');
  assert.equal(turret.physics.isStatic, true);
  assert.ok(turret.parts.some((p) => p.role === 'turret_yaw'));
});
