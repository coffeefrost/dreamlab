import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthoritativeRoom } from './roomSimulation.ts';
import { createDefaultShowcaseEntities, createEntityInstance, PRESET_BLUEPRINTS } from '../engine/presets.ts';

const cratePreset = PRESET_BLUEPRINTS.find((p) => p.id === 'crate')!;

test('idempotent spawn deduplicates matching instanceId', () => {
  const room = new AuthoritativeRoom('test-spawn', createDefaultShowcaseEntities());
  const initialCount = room.entities.size;
  const crate = createEntityInstance(cratePreset, [2, 3, 2], [0, 0, 0], 'p1');
  const r1 = room.spawnEntity(crate, 'p1');
  const r2 = room.spawnEntity(crate, 'p1');
  assert.equal(r1.ok, true);
  assert.equal(r1.duplicate, undefined);
  assert.equal(r2.ok, true);
  assert.equal(r2.duplicate, true);
  assert.equal(room.entities.size, initialCount + 1);
});

test('exclusive vehicle claim lease denies second driver and releases on disconnect', () => {
  const room = new AuthoritativeRoom('test-claims', createDefaultShowcaseEntities());
  room.addPeer('p1', 'Alice', '#3B82F6');
  room.addPeer('p2', 'Bob', '#F59E0B');

  const car = Array.from(room.entities.values()).find((e) => e.blueprint.physics.isDrivable)!;
  assert.ok(car);

  const c1 = room.claimEntity(car.instanceId, 'p1', 'drive');
  assert.equal(c1.ok, true);
  assert.equal(car.driverId, 'p1');

  const c2 = room.claimEntity(car.instanceId, 'p2', 'drive');
  assert.equal(c2.ok, false);
  assert.match(c2.error ?? '', /Alice/);

  const released = room.removePeer('p1');
  assert.equal(released.length, 1);
  assert.equal(released[0].instanceId, car.instanceId);
  assert.equal(car.driverId, null);

  const c3 = room.claimEntity(car.instanceId, 'p2', 'drive');
  assert.equal(c3.ok, true);
});

test('authoritative server steps driven vehicle physics and emits delta snapshots', () => {
  const room = new AuthoritativeRoom('test-phys', createDefaultShowcaseEntities());
  room.addPeer('p1', 'Driver', '#10B981');
  const car = Array.from(room.entities.values()).find((e) => e.blueprint.physics.isDrivable)!;
  const startX = car.position[0];
  const startZ = car.position[2];

  assert.equal(room.claimEntity(car.instanceId, 'p1', 'drive').ok, true);
  room.buildSnapshot(true); // prime baseline snapshot

  const now = Date.now();
  room.setVehicleInput(car.instanceId, 'p1', {
    forward: true,
    backward: false,
    left: false,
    right: false,
    jumpOrBrake: false,
    boost: true,
    seq: 1,
  }, now);

  for (let i = 0; i < 15; i++) {
    room.step(0.033, now + i * 33);
  }
  const snap = room.buildSnapshot(false);
  const movedCar = snap.entities.find((e) => e.id === car.instanceId);
  assert.ok(movedCar, 'driven car must appear in delta snapshot');
  const dist = Math.hypot(movedCar.p[0] - startX, movedCar.p[2] - startZ);
  assert.ok(dist > 1.5, `expected car to move significantly, moved ${dist.toFixed(2)}m`);
  assert.ok(Math.hypot(movedCar.v[0], movedCar.v[2]) > 5);
});

test('authoritative projectile hits ARC Raiders Queen and decrements HP', () => {
  const room = new AuthoritativeRoom('test-proj', createDefaultShowcaseEntities());
  const queen = Array.from(room.entities.values()).find((e) => e.blueprint.category === 'creature')!;
  assert.ok(queen);
  const beforeHp = queen.state.hp;

  room.fireProjectile(
    'p1',
    [queen.position[0], queen.position[1] + 2.5, queen.position[2] + 8],
    [0, 0, -40],
    55,
    '#F59E0B'
  );

  let hitCount = 0;
  for (let i = 0; i < 20; i++) {
    const res = room.step(0.033);
    hitCount += res.projectileHits.length;
  }
  assert.equal(hitCount, 1);
  assert.equal(queen.state.hp, beforeHp - 55);
});
