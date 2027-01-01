import test from 'node:test';
import assert from 'node:assert/strict';
import {
  packEntityState,
  reconcileEntityPose,
  sanitizeRulesPatch,
  sanitizeRoomId,
  sanitizeSpawnEntity,
  shortestAngleDelta,
} from './netProtocol.ts';
import { createEntityInstance, PRESET_BLUEPRINTS } from './presets.ts';

const getPreset = (id: string) => PRESET_BLUEPRINTS.find((p) => p.id === id)!;

test('sanitizeRoomId enforces lowercase slug and safe fallback', () => {
  assert.equal(sanitizeRoomId('My Room!! 42'), 'myroom42');
  assert.equal(sanitizeRoomId(''), 'lobby');
  assert.equal(sanitizeRoomId(12345), 'lobby');
});

test('sanitizeRulesPatch clamps invalid gravity, bounce, and ignores bad enums', () => {
  const out = sanitizeRulesPatch({
    gravity: 999,
    bounceGlobal: -5,
    weather: 'tornado' as never,
    timeScale: 1.5,
  });
  assert.equal(out.gravity, 50);
  assert.equal(out.bounceGlobal, 0);
  assert.equal(out.weather, undefined);
  assert.equal(out.timeScale, 1.5);
});

test('sanitizeSpawnEntity strips unsafe values and rejects missing blueprints', () => {
  assert.equal(sanitizeSpawnEntity({ instanceId: 'bad' }, 'p1'), null);
  const crate = createEntityInstance(getPreset('crate'), [120, -10, 0], [0, 0, 0], 'client');
  crate.physics.vx = 9999;
  const clean = sanitizeSpawnEntity(crate, 'peer_a');
  assert.ok(clean);
  assert.equal(clean.ownerId, 'peer_a');
  assert.ok(clean.position[0] <= 56);
  assert.ok(clean.position[1] >= -2);
  assert.ok(clean.physics.vx <= 80);
});

test('shortestAngleDelta wraps cleanly across PI boundary', () => {
  const d = shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
  assert.ok(Math.abs(d - 0.2) < 0.001);
});

test('reconcileEntityPose smoothly blends remote entities and snaps large teleports', () => {
  const car = createEntityInstance(getPreset('car'), [0, 0, 0], [0, 0, 0], 'p1');
  const nearTarget = packEntityState({ ...car, position: [1, 0, 0], state: { ...car.state, hp: 180 } }, 2, true);
  const r1 = reconcileEntityPose(car, nearTarget, 0.05, { isLocallyDriven: false, isLocallyDragged: false });
  assert.equal(r1.snapped, false);
  assert.ok(car.position[0] > 0.2 && car.position[0] < 1.0);
  assert.equal(car.state.hp, 180);

  const farTarget = packEntityState({ ...car, position: [20, 0, 0] }, 3, true);
  const r2 = reconcileEntityPose(car, farTarget, 0.05, { isLocallyDriven: false, isLocallyDragged: false });
  assert.equal(r2.snapped, true);
  assert.equal(car.position[0], 20);
});

test('reconcileEntityPose skips position override when locally dragged', () => {
  const crate = createEntityInstance(getPreset('crate'), [4, 1, 2], [0, 0, 0], 'p1');
  const target = packEntityState({ ...crate, position: [12, 5, 9] }, 5, true);
  const res = reconcileEntityPose(crate, target, 0.05, { isLocallyDriven: false, isLocallyDragged: true });
  assert.equal(res.snapped, false);
  assert.deepEqual(crate.position, [4, 1, 2]);
});
