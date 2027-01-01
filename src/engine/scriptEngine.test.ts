import test from 'node:test';
import assert from 'node:assert/strict';
import { runForgeScript } from './scriptEngine';

const baseCtx = {
  time: 1.5,
  dt: 0.05,
  pos: [0, 0, 0] as [number, number, number],
  rot: [0, 0, 0] as [number, number, number],
  vel: [0, 0, 0] as [number, number, number],
  speed: 12,
  hp: 100,
  active: true,
  progress: 0,
  state: {},
  event: 'tick',
};

test('evaluates arithmetic, conditionals, and emits move/rotate commands', () => {
  const code = `
on tick(dt) {
  if active && speed > 5 {
    let dy = sin(0) + 0.25
    move(0, dy, 0)
    rotate(0, dt * 2, 0)
  }
}`;
  const res = runForgeScript(code, { ...baseCtx, state: {} });
  assert.equal(res.error, null);
  assert.equal(res.commands.length, 2);
  assert.deepEqual(res.commands[0], { kind: 'move', dx: 0, dy: 0.25, dz: 0 });
  assert.deepEqual(res.commands[1], { kind: 'rotate', rx: 0, ry: 0.1, rz: 0 });
});

test('handles interact event with spark, tone, and log', () => {
  const code = `
on interact {
  spawnSpark(8)
  playTone(440, 0.2)
  log("Cycle started")
}`;
  const res = runForgeScript(code, { ...baseCtx, event: 'interact', state: {} });
  assert.equal(res.error, null);
  assert.deepEqual(res.logs, ['Cycle started']);
  assert.equal(res.commands.length, 3);
});

test('returns clean syntax error on malformed script without crashing', () => {
  const res = runForgeScript('on tick { let x = ( }', { ...baseCtx, state: {} });
  assert.ok(res.error !== null);
});
