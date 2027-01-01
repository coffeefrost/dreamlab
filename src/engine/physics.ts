import type { GameRules, ProjectileState, Vec3, WorldEntityInstance } from '../shared/types';

export const ARENA_RADIUS = 58;

export interface InputControls {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jumpOrBrake: boolean;
  boost: boolean;
}

export interface CollisionEvent {
  entityA: string;
  entityB: string | 'ground';
  impactSpeed: number;
  point: Vec3;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes exact ground or ramp height at world coordinates (x, z).
 * Allows cars, rovers, players, and knocked props to drive up ramps and launch smoothly!
 */
export function getSurfaceHeightAt(
  x: number,
  z: number,
  entities: WorldEntityInstance[],
  ignoreId?: string
): { height: number; slopePitch: number; onRamp: boolean } {
  let height = 0;
  let slopePitch = 0;
  let onRamp = false;

  // Gentle outer terrain rise outside the main concrete proving slab
  const distSq = x * x + z * z;
  const padRadius = 46;
  if (distSq > padRadius * padRadius) {
    const d = Math.sqrt(distSq) - padRadius;
    const ridge = Math.min(d * 0.14, 9);
    const wave = Math.sin(x * 0.09) * Math.cos(z * 0.09) * 0.8 * Math.min(d / 10, 1);
    height = ridge + Math.max(0, wave);
  }

  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    if (e.instanceId === ignoreId || !e.blueprint.isRamp) continue;
    const dx = x - e.position[0];
    const dz = z - e.position[2];
    const ry = e.rotation[1];
    const cos = Math.cos(-ry);
    const sin = Math.sin(-ry);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const hx = e.blueprint.physics.halfExtents[0] * e.scale;
    const hz = e.blueprint.physics.halfExtents[2] * e.scale;
    const rampH = e.blueprint.physics.halfExtents[1] * 2 * e.scale;

    if (Math.abs(lx) <= hx && Math.abs(lz) <= hz) {
      // Slope ascends along -Z (standard forward) from +hz (ground) to -hz (peak)
      const t = clamp((hz - lz) / (hz * 2), 0, 1);
      const h = e.position[1] + t * rampH;
      if (h > height) {
        height = h;
        slopePitch = Math.atan2(rampH, hz * 2);
        onRamp = true;
      }
    }
  }

  return { height, slopePitch, onRamp };
}

/**
 * Steps a single drivable vehicle with realistic throttle, drag, steering, handbrake drift,
 * turbo boost, ramp jump launch, and suspension tilt.
 */
export function stepVehiclePhysics(
  entity: WorldEntityInstance,
  input: InputControls,
  dt: number,
  rules: GameRules,
  entities: WorldEntityInstance[]
): CollisionEvent[] {
  const events: CollisionEvent[] = [];
  const p = entity.physics;
  const bp = entity.blueprint.physics;

  const forwardX = -Math.sin(entity.rotation[1]);
  const forwardZ = -Math.cos(entity.rotation[1]);
  const rightX = Math.cos(entity.rotation[1]);
  const rightZ = -Math.sin(entity.rotation[1]);

  let fwdSpeed = p.vx * forwardX + p.vz * forwardZ;
  let latSpeed = p.vx * rightX + p.vz * rightZ;

  const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const boostActive = input.boost && throttle > 0 && p.boost > 2;

  if (boostActive) {
    p.boost = Math.max(0, p.boost - dt * 32);
  } else {
    p.boost = Math.min(100, p.boost + dt * 16);
  }

  const maxSpd = bp.maxSpeed * (boostActive ? 1.58 : 1.0);
  const accel = maxSpd * 2.45 * (boostActive ? 1.55 : 1.0);

  if (throttle !== 0) {
    const accelMul = throttle > 0 ? 1 : 0.72;
    fwdSpeed += throttle * accel * accelMul * dt;
  } else {
    const coastDrag = Math.pow(rules.friction * 0.955, dt * 60);
    fwdSpeed *= coastDrag;
    if (Math.abs(fwdSpeed) < 0.08) fwdSpeed = 0;
  }

  fwdSpeed = clamp(fwdSpeed, -maxSpd * 0.48, maxSpd);

  // Snappy steering response with quick self-centering
  const targetSteer = steerInput * 0.58;
  p.steerAngle = lerp(p.steerAngle, targetSteer, Math.min(1, dt * 13));

  // Handbrake drift reduces lateral grip dramatically for clean powerslides
  p.drifting = input.jumpOrBrake && Math.abs(fwdSpeed) > 4.5;
  const grip = p.drifting ? 1.9 : p.grounded ? 12.5 : 0.75;
  latSpeed *= Math.exp(-grip * dt);

  if (p.drifting) {
    fwdSpeed *= Math.exp(-0.72 * dt);
    latSpeed += steerInput * -Math.min(6, Math.abs(fwdSpeed) * 0.25) * dt * 2.6;
  } else if (input.jumpOrBrake && p.grounded && Math.abs(fwdSpeed) <= 4.5) {
    fwdSpeed *= Math.exp(-9 * dt);
  }

  // Turn rate scales with speed and kicks out dynamically when drifting
  const speedRatio = clamp(Math.abs(fwdSpeed) / 3.5, 0, 1);
  const dirSign = fwdSpeed >= -0.2 ? 1 : -1;
  const yawRate = steerInput * bp.turnRate * speedRatio * dirSign * (p.drifting ? 1.52 : 1.08);
  p.yawRate = yawRate;

  if (p.grounded) {
    entity.rotation[1] += yawRate * dt;
  }

  const newFwdX = -Math.sin(entity.rotation[1]);
  const newFwdZ = -Math.cos(entity.rotation[1]);
  const newRightX = Math.cos(entity.rotation[1]);
  const newRightZ = -Math.sin(entity.rotation[1]);

  p.vx = newFwdX * fwdSpeed + newRightX * latSpeed;
  p.vz = newFwdZ * fwdSpeed + newRightZ * latSpeed;
  p.speed = Math.hypot(p.vx, p.vz);
  const wheelPart = entity.blueprint.parts.find(
    (bpPart) => bpPart.shape === 'wheel_spoke' || bpPart.shape === 'tire' || bpPart.role === 'wheel' || bpPart.role === 'steer_wheel'
  );
  const wheelR = wheelPart ? Math.max(0.25, wheelPart.dims[0] * entity.scale) : 0.42;
  p.wheelAngle += (fwdSpeed / wheelR) * dt;

  // Pronounced dynamic suspension squat, dive & cornering body roll
  const targetPitch = throttle * (boostActive ? -0.09 : -0.048) + (p.drifting ? 0.04 : 0);
  const targetRoll = steerInput * clamp(fwdSpeed / maxSpd, -1, 1) * (p.drifting ? -0.14 : -0.105);
  p.pitchTilt = lerp(p.pitchTilt, targetPitch, Math.min(1, dt * 10));
  p.rollTilt = lerp(p.rollTilt, targetRoll, Math.min(1, dt * 10));

  // Gravity & vertical integration
  p.vy -= rules.gravity * dt;
  entity.position[0] += p.vx * dt;
  entity.position[1] += p.vy * dt;
  entity.position[2] += p.vz * dt;

  const surface = getSurfaceHeightAt(entity.position[0], entity.position[2], entities, entity.instanceId);
  if (entity.position[1] <= surface.height) {
    if (!p.grounded && p.vy < -5) {
      events.push({
        entityA: entity.instanceId,
        entityB: 'ground',
        impactSpeed: Math.abs(p.vy),
        point: [...entity.position] as Vec3,
      });
    }
    entity.position[1] = surface.height;
    // Launch up ramp!
    if (surface.onRamp && fwdSpeed > 6 && p.vy < Math.sin(surface.slopePitch) * fwdSpeed) {
      p.vy = Math.sin(surface.slopePitch) * fwdSpeed * 0.85;
    } else if (p.vy < -4) {
      p.vy = -p.vy * bp.restitution * rules.bounceGlobal * 0.45;
    } else {
      p.vy = 0;
    }
    p.grounded = true;
    entity.rotation[0] = lerp(entity.rotation[0], surface.onRamp ? surface.slopePitch * 0.7 : p.pitchTilt, Math.min(1, dt * 10));
    entity.rotation[2] = lerp(entity.rotation[2], p.rollTilt, Math.min(1, dt * 10));
  } else {
    p.grounded = false;
    entity.rotation[0] = lerp(entity.rotation[0], clamp(p.vy * 0.025, -0.35, 0.35), Math.min(1, dt * 4));
  }

  // Soft perimeter containment
  const dist = Math.hypot(entity.position[0], entity.position[2]);
  if (dist > ARENA_RADIUS - 2) {
    const nx = entity.position[0] / dist;
    const nz = entity.position[2] / dist;
    entity.position[0] = nx * (ARENA_RADIUS - 2);
    entity.position[2] = nz * (ARENA_RADIUS - 2);
    const dot = p.vx * nx + p.vz * nz;
    if (dot > 0) {
      p.vx -= 1.5 * dot * nx;
      p.vz -= 1.5 * dot * nz;
      events.push({
        entityA: entity.instanceId,
        entityB: 'ground',
        impactSpeed: Math.abs(dot),
        point: [...entity.position] as Vec3,
      });
    }
  }

  return events;
}

/**
 * Steps rigid-body physics for non-driven dynamic entities and resolves pairwise collisions.
 */
export function stepWorldPhysics(
  entities: WorldEntityInstance[],
  rules: GameRules,
  dt: number,
  drivenEntityId: string | null,
  drivenInput: InputControls
): CollisionEvent[] {
  const simDt = Math.min(dt, 0.05) * rules.timeScale;
  const events: CollisionEvent[] = [];

  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    if (e.state.koTimer > 0) {
      e.state.koTimer = Math.max(0, e.state.koTimer - dt);
      e.rotation[2] += dt * 1.4;
      e.position[1] = Math.max(-0.5, e.position[1] - dt * 0.3);
      continue;
    }

    if (e.instanceId === drivenEntityId && e.blueprint.physics.isDrivable) {
      events.push(...stepVehiclePhysics(e, drivenInput, simDt, rules, entities));
      continue;
    }

    if (e.blueprint.physics.isStatic) {
      e.physics.vx = 0;
      e.physics.vy = 0;
      e.physics.vz = 0;
      e.physics.speed = 0;
      e.physics.grounded = true;
      continue;
    }

    const p = e.physics;
    const bp = e.blueprint.physics;

    // Gravity
    p.vy -= rules.gravity * simDt;

    e.position[0] += p.vx * simDt;
    e.position[1] += p.vy * simDt;
    e.position[2] += p.vz * simDt;

    const surface = getSurfaceHeightAt(e.position[0], e.position[2], entities, e.instanceId);
    if (e.position[1] <= surface.height) {
      const impact = Math.abs(p.vy);
      if (!p.grounded && impact > 3.5) {
        events.push({
          entityA: e.instanceId,
          entityB: 'ground',
          impactSpeed: impact,
          point: [...e.position] as Vec3,
        });
      }
      e.position[1] = surface.height;
      const bounce = bp.restitution * rules.bounceGlobal;
      if (p.vy < -2.2 && bounce > 0.08) {
        p.vy = -p.vy * bounce;
      } else {
        p.vy = 0;
      }
      p.grounded = true;
      const drag = Math.exp(-(1 - rules.friction * 0.5 + bp.friction * 4) * simDt);
      p.vx *= drag;
      p.vz *= drag;
      if (Math.abs(p.vx) < 0.04) p.vx = 0;
      if (Math.abs(p.vz) < 0.04) p.vz = 0;
    } else {
      p.grounded = false;
      const airDrag = Math.exp(-0.25 * simDt);
      p.vx *= airDrag;
      p.vz *= airDrag;
    }

    p.speed = Math.hypot(p.vx, p.vz);
    if (bp.isDrivable && p.speed > 0.2) {
      p.wheelAngle += (p.speed / 0.42) * simDt;
    }

    // Perimeter containment
    const dist = Math.hypot(e.position[0], e.position[2]);
    if (dist > ARENA_RADIUS - 2) {
      const nx = e.position[0] / dist;
      const nz = e.position[2] / dist;
      e.position[0] = nx * (ARENA_RADIUS - 2);
      e.position[2] = nz * (ARENA_RADIUS - 2);
      const dot = p.vx * nx + p.vz * nz;
      if (dot > 0) {
        p.vx -= 1.4 * dot * nx;
        p.vz -= 1.4 * dot * nz;
      }
    }

    // Void safety respawn
    if (rules.respawnOnVoid && e.position[1] < -12) {
      e.position[0] = 0;
      e.position[1] = 6;
      e.position[2] = 0;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
    }
  }

  // Pairwise sphere-distance collision & impulse resolution
  if (rules.collisionsEnabled) {
    for (let i = 0; i < entities.length; i++) {
      const a = entities[i];
      if (a.blueprint.isRamp || a.state.koTimer > 0) continue;
      const ra = a.blueprint.physics.radius * a.scale;

      for (let j = i + 1; j < entities.length; j++) {
        const b = entities[j];
        if (b.blueprint.isRamp || b.state.koTimer > 0) continue;
        if (a.blueprint.physics.isStatic && b.blueprint.physics.isStatic) continue;

        const rb = b.blueprint.physics.radius * b.scale;
        const dx = b.position[0] - a.position[0];
        const dy = (b.position[1] + a.blueprint.physics.halfExtents[1] * a.scale * 0.5) -
          (a.position[1] + b.blueprint.physics.halfExtents[1] * b.scale * 0.5);
        const dz = b.position[2] - a.position[2];
        const minDist = (ra + rb) * 0.78;
        const distSq = dx * dx + dz * dz;

        if (distSq < minDist * minDist && Math.abs(dy) < Math.max(ra, rb) * 1.4) {
          const dist = Math.max(0.001, Math.sqrt(distSq));
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;

          const invMa = a.blueprint.physics.isStatic ? 0 : 1 / Math.max(1, a.blueprint.physics.mass);
          const invMb = b.blueprint.physics.isStatic ? 0 : 1 / Math.max(1, b.blueprint.physics.mass);
          const invSum = invMa + invMb;
          if (invSum <= 0) continue;

          a.position[0] -= nx * overlap * (invMa / invSum);
          a.position[2] -= nz * overlap * (invMa / invSum);
          b.position[0] += nx * overlap * (invMb / invSum);
          b.position[2] += nz * overlap * (invMb / invSum);

          const rvx = b.physics.vx - a.physics.vx;
          const rvz = b.physics.vz - a.physics.vz;
          const velAlongNormal = rvx * nx + rvz * nz;

          if (velAlongNormal < 0) {
            const eRest = Math.min(a.blueprint.physics.restitution, b.blueprint.physics.restitution) * 0.8 + 0.15;
            const jImpulse = (-(1 + eRest) * velAlongNormal) / invSum;
            const ix = jImpulse * nx;
            const iz = jImpulse * nz;

            if (!a.blueprint.physics.isStatic) {
              a.physics.vx -= ix * invMa;
              a.physics.vz -= iz * invMa;
            }
            if (!b.blueprint.physics.isStatic) {
              b.physics.vx += ix * invMb;
              b.physics.vz += iz * invMb;
            }

            if (Math.abs(velAlongNormal) > 2.0) {
              events.push({
                entityA: a.instanceId,
                entityB: b.instanceId,
                impactSpeed: Math.abs(velAlongNormal),
                point: [
                  (a.position[0] + b.position[0]) * 0.5,
                  (a.position[1] + b.position[1]) * 0.5 + 1.2,
                  (a.position[2] + b.position[2]) * 0.5,
                ],
              });
            }
          }
        }
      }
    }
  }

  return events;
}

/**
 * Advances active plasma projectiles and returns hit reports against entities.
 */
export function stepProjectiles(
  projectiles: ProjectileState[],
  entities: WorldEntityInstance[],
  dt: number
): Array<{ projectileId: string; hitEntityId: string; point: Vec3; damage: number; killed: boolean }> {
  const hits: Array<{ projectileId: string; hitEntityId: string; point: Vec3; damage: number; killed: boolean }> = [];

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const proj = projectiles[i];
    proj.life -= dt;
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.z += proj.vz * dt;

    if (proj.life <= 0 || proj.y <= 0) {
      projectiles.splice(i, 1);
      continue;
    }

    let hitSomething = false;
    for (let j = 0; j < entities.length; j++) {
      const ent = entities[j];
      if (ent.instanceId === proj.ownerId || ent.state.koTimer > 0) continue;
      if (ent.blueprint.isRamp) continue;

      const r = ent.blueprint.physics.radius * ent.scale * 0.95;
      const cy = ent.position[1] + ent.blueprint.physics.halfExtents[1] * ent.scale;
      const dx = proj.x - ent.position[0];
      const dy = proj.y - cy;
      const dz = proj.z - ent.position[2];

      if (dx * dx + dy * dy + dz * dz <= r * r * 1.15) {
        ent.state.hp = Math.max(0, ent.state.hp - proj.damage);
        const killed = ent.state.hp <= 0 && ent.state.maxHp > 0;
        if (killed) {
          ent.state.koTimer = 1.6;
          ent.state.active = false;
          ent.state.statusLabel = 'Destroyed';
        }
        // Physical knockback impulse
        if (!ent.blueprint.physics.isStatic) {
          const speed = Math.max(1, Math.hypot(proj.vx, proj.vz));
          const kb = 180 / Math.max(15, ent.blueprint.physics.mass);
          ent.physics.vx += (proj.vx / speed) * kb;
          ent.physics.vz += (proj.vz / speed) * kb;
          ent.physics.vy += kb * 0.35;
        }
        hits.push({
          projectileId: proj.id,
          hitEntityId: ent.instanceId,
          point: [proj.x, proj.y, proj.z],
          damage: proj.damage,
          killed,
        });
        hitSomething = true;
        break;
      }
    }

    if (hitSomething) {
      projectiles.splice(i, 1);
    }
  }

  return hits;
}
