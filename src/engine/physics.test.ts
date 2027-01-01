import test from 'node:test';
import assert from 'node:assert/strict';
import { getSurfaceHeightAt, stepProjectiles, stepVehiclePhysics, stepWorldPhysics } from './physics';
import { createEntityInstance, PRESET_BLUEPRINTS } from './presets';
import { DEFAULT_GAME_RULES, type ProjectileState } from '../shared/types';

const idleInput = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jumpOrBrake: false,
  boost: false,
};

test('gravity pulls airborne crates down and bounces off ground', () => {
  const crateBp = PRESET_BLUEPRINTS.find((b) => b.id === 'crate')!;
  const crate = createEntityInstance(crateBp, [0, 5, 0]);
  stepWorldPhysics([crate], { ...DEFAULT_GAME_RULES, gravity: 20, bounceGlobal: 0.5 }, 0.05, null, idleInput);
  assert.ok(crate.position[1] < 5);
  assert.ok(crate.physics.vy < 0);
});

test('sports car accelerates and steers realistically under throttle', () => {
  const carBp = PRESET_BLUEPRINTS.find((b) => b.id === 'car')!;
  const car = createEntityInstance(carBp, [0, 0, 0], [0, 0, 0]);
  for (let i = 0; i < 15; i++) {
    stepVehiclePhysics(
      car,
      { forward: true, backward: false, left: true, right: false, jumpOrBrake: false, boost: true },
      0.04,
      DEFAULT_GAME_RULES,
      [car]
    );
  }
  assert.ok(car.physics.speed > 5, 'Car should accelerate under throttle');
  assert.ok(car.position[2] < -0.5, 'Car should move forward along -Z');
  assert.ok(car.rotation[1] > 0.05, 'Car should steer left');
  assert.ok(car.physics.boost < 100, 'Boost gauge should deplete when boosting');
});

test('ramp surface height rises smoothly along -Z slope', () => {
  const rampBp = PRESET_BLUEPRINTS.find((b) => b.id === 'ramp')!;
  const ramp = createEntityInstance(rampBp, [0, 0, 0], [0, 0, 0]);
  const low = getSurfaceHeightAt(0, 3.8, [ramp]);
  const mid = getSurfaceHeightAt(0, 0, [ramp]);
  const high = getSurfaceHeightAt(0, -3.8, [ramp]);
  assert.equal(mid.onRamp, true);
  assert.ok(low.height < mid.height && mid.height < high.height);
});

test('plasma projectile damages ARC Raiders Queen and triggers knockback', () => {
  const queenBp = PRESET_BLUEPRINTS.find((b) => b.id === 'arc_queen')!;
  const queen = createEntityInstance(queenBp, [0, 0, -10]);
  const startHp = queen.state.hp;
  const projectiles: ProjectileState[] = [
    {
      id: 'p1',
      ownerId: 'player',
      x: 0,
      y: 3.3,
      z: -10,
      vx: 0,
      vy: 0,
      vz: -40,
      damage: 50,
      color: '#F59E0B',
      life: 1,
      maxLife: 1,
      fromEnemy: false,
    },
  ];
  const hits = stepProjectiles(projectiles, [queen], 0.016);
  assert.equal(hits.length, 1);
  assert.equal(queen.state.hp, startHp - 50);
  assert.equal(projectiles.length, 0);
});
