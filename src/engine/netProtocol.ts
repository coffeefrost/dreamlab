import type {
  EntityBlueprint,
  EntityPhysicsState,
  EntityRuntimeState,
  GameRules,
  ReplicatedEntityState,
  Vec3,
  VehicleInputPayload,
  WeatherMode,
  WinConditionMode,
  WorldEntityInstance,
} from '../shared/types.ts';

const VALID_WEATHER: ReadonlySet<WeatherMode> = new Set(['clear', 'dust', 'overcast', 'night']);
const VALID_WIN: ReadonlySet<WinConditionMode> = new Set(['sandbox', 'destroy_boss', 'reach_height', 'score_target']);

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function clampNum(n: number, min: number, max: number, fallback = 0): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function isFiniteVec3(val: unknown): val is Vec3 {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    typeof val[0] === 'number' &&
    typeof val[1] === 'number' &&
    typeof val[2] === 'number' &&
    Number.isFinite(val[0]) &&
    Number.isFinite(val[1]) &&
    Number.isFinite(val[2])
  );
}

export function sanitizeVec3(val: unknown, fallback: Vec3, absLimit = 80, minY = -20, maxY = 80): Vec3 {
  if (!isFiniteVec3(val)) return [...fallback] as Vec3;
  return [
    clampNum(val[0], -absLimit, absLimit, fallback[0]),
    clampNum(val[1], minY, maxY, fallback[1]),
    clampNum(val[2], -absLimit, absLimit, fallback[2]),
  ];
}

export function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'lobby';
  return raw.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'lobby';
}

export function sanitizeVehicleInput(raw: unknown): VehicleInputPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    forward: Boolean(obj.forward),
    backward: Boolean(obj.backward),
    left: Boolean(obj.left),
    right: Boolean(obj.right),
    jumpOrBrake: Boolean(obj.jumpOrBrake),
    boost: Boolean(obj.boost),
    seq: Math.max(0, Math.floor(Number(obj.seq) || 0)),
  };
}

export function sanitizeRulesPatch(patch: unknown): Partial<GameRules> {
  if (!patch || typeof patch !== 'object') return {};
  const p = patch as Record<string, unknown>;
  const out: Partial<GameRules> = {};
  if (typeof p.gravity === 'number') out.gravity = clampNum(p.gravity, 0, 50, 22);
  if (typeof p.timeScale === 'number') out.timeScale = clampNum(p.timeScale, 0.1, 2.5, 1);
  if (typeof p.friction === 'number') out.friction = clampNum(p.friction, 0.1, 0.99, 0.92);
  if (typeof p.bounceGlobal === 'number') out.bounceGlobal = clampNum(p.bounceGlobal, 0, 1.0, 0.35);
  if (typeof p.collisionsEnabled === 'boolean') out.collisionsEnabled = p.collisionsEnabled;
  if (typeof p.dayTime === 'number') out.dayTime = clampNum(p.dayTime, 0, 24, 14.5);
  if (typeof p.weather === 'string' && VALID_WEATHER.has(p.weather as WeatherMode)) {
    out.weather = p.weather as WeatherMode;
  }
  if (typeof p.pvpDamage === 'boolean') out.pvpDamage = p.pvpDamage;
  if (typeof p.respawnOnVoid === 'boolean') out.respawnOnVoid = p.respawnOnVoid;
  if (typeof p.maxEntities === 'number') out.maxEntities = Math.round(clampNum(p.maxEntities, 8, 60, 40));
  if (typeof p.winCondition === 'string' && VALID_WIN.has(p.winCondition as WinConditionMode)) {
    out.winCondition = p.winCondition as WinConditionMode;
  }
  if (typeof p.winTarget === 'number') out.winTarget = Math.round(clampNum(p.winTarget, 10, 5000, 100));
  return out;
}

export function sanitizeSpawnEntity(raw: unknown, ownerId: string): WorldEntityInstance | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<WorldEntityInstance>;
  const instanceId = typeof e.instanceId === 'string'
    ? e.instanceId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
    : '';
  if (!instanceId || !e.blueprint || typeof e.blueprint !== 'object') return null;

  const bp = e.blueprint as EntityBlueprint;
  if (!Array.isArray(bp.parts) || bp.parts.length === 0 || bp.parts.length > 120) return null;
  if (!bp.physics || typeof bp.physics !== 'object') return null;

  const safeBp: EntityBlueprint = {
    ...bp,
    id: String(bp.id || 'custom').slice(0, 48),
    name: String(bp.name || 'Custom Asset').slice(0, 56),
    maxHp: Math.round(clampNum(bp.maxHp, 10, 5000, 150)),
    scale: clampNum(bp.scale, 0.25, 4.0, 1),
    physics: {
      ...bp.physics,
      mass: clampNum(bp.physics.mass, 5, 50000, 200),
      restitution: clampNum(bp.physics.restitution, 0, 1, 0.3),
      friction: clampNum(bp.physics.friction, 0, 1, 0.7),
      radius: clampNum(bp.physics.radius, 0.3, 12, 1.5),
      maxSpeed: clampNum(bp.physics.maxSpeed, 0, 55, 0),
      turnRate: clampNum(bp.physics.turnRate, 0, 5, 0),
      jumpImpulse: clampNum(bp.physics.jumpImpulse, 0, 30, 0),
      halfExtents: sanitizeVec3(bp.physics.halfExtents, [1, 1, 1], 16, 0.2, 16),
      isStatic: Boolean(bp.physics.isStatic),
      isDrivable: Boolean(bp.physics.isDrivable),
      collider: bp.physics.collider === 'sphere' || bp.physics.collider === 'cylinder' ? bp.physics.collider : 'box',
    },
  };

  const pos = sanitizeVec3(e.position, [0, 0, 0], 56, -2, 40);
  const rot = sanitizeVec3(e.rotation, [0, 0, 0], Math.PI * 100, -Math.PI * 100, Math.PI * 100);
  const scale = clampNum(e.scale ?? 1, 0.25, 4.0, 1);

  const phys: EntityPhysicsState = {
    vx: clampNum(e.physics?.vx ?? 0, -80, 80, 0),
    vy: clampNum(e.physics?.vy ?? 0, -80, 80, 0),
    vz: clampNum(e.physics?.vz ?? 0, -80, 80, 0),
    speed: clampNum(e.physics?.speed ?? 0, 0, 100, 0),
    steerAngle: clampNum(e.physics?.steerAngle ?? 0, -1, 1, 0),
    wheelAngle: clampNum(e.physics?.wheelAngle ?? 0, -10000, 10000, 0),
    grounded: e.physics?.grounded !== false,
    boost: clampNum(e.physics?.boost ?? 100, 0, 100, 100),
    drifting: Boolean(e.physics?.drifting),
    yawRate: clampNum(e.physics?.yawRate ?? 0, -10, 10, 0),
    pitchTilt: clampNum(e.physics?.pitchTilt ?? 0, -0.5, 0.5, 0),
    rollTilt: clampNum(e.physics?.rollTilt ?? 0, -0.5, 0.5, 0),
  };

  const maxHp = Math.round(clampNum(e.state?.maxHp ?? safeBp.maxHp, 10, 5000, safeBp.maxHp));
  const state: EntityRuntimeState = {
    active: e.state?.active !== false,
    hp: Math.round(clampNum(e.state?.hp ?? maxHp, 0, maxHp, maxHp)),
    maxHp,
    progress: clampNum(e.state?.progress ?? 0, 0, 100, 0),
    customVars: {},
    statusLabel: String(e.state?.statusLabel || 'Ready').slice(0, 48),
    koTimer: 0,
  };

  return {
    instanceId,
    blueprintId: String(e.blueprintId || safeBp.id).slice(0, 48),
    blueprint: safeBp,
    position: pos,
    rotation: rot,
    scale,
    ownerId,
    physics: phys,
    state,
    scriptCode: typeof e.scriptCode === 'string' ? e.scriptCode.slice(0, 2000) : '',
    driverId: null,
    claimedBy: null,
    claimKind: null,
  };
}

export function packEntityState(ent: WorldEntityInstance, seq: number, includeMeta = false): ReplicatedEntityState {
  const packed: ReplicatedEntityState = {
    id: ent.instanceId,
    p: [round3(ent.position[0]), round3(ent.position[1]), round3(ent.position[2])],
    r: [round3(ent.rotation[0]), round3(ent.rotation[1]), round3(ent.rotation[2])],
    v: [round2(ent.physics.vx), round2(ent.physics.vy), round2(ent.physics.vz)],
    st: round3(ent.physics.steerAngle),
    wa: round2(ent.physics.wheelAngle),
    dr: ent.physics.drifting,
    gr: ent.physics.grounded,
    bo: Math.round(ent.physics.boost),
    hp: Math.round(ent.state.hp),
    ac: ent.state.active,
    ko: round2(ent.state.koTimer),
    dv: ent.driverId ?? null,
    cb: ent.claimedBy ?? null,
    ck: ent.claimKind ?? null,
    q: seq,
  };
  if (includeMeta) {
    packed.s = round3(ent.scale);
    packed.sl = ent.state.statusLabel;
  }
  return packed;
}

/**
 * Shortest angular difference in [-PI, PI] for smooth rotation interpolation.
 */
export function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Smoothly blends a local entity toward a replicated server snapshot.
 * Uses dead-reckoning snap guards so large teleports jump cleanly and tiny jitter disappears.
 */
export function reconcileEntityPose(
  entity: WorldEntityInstance,
  target: ReplicatedEntityState,
  dt: number,
  options: { isLocallyDriven: boolean; isLocallyDragged: boolean }
): { snapped: boolean; errorDist: number } {
  const dx = target.p[0] - entity.position[0];
  const dy = target.p[1] - entity.position[1];
  const dz = target.p[2] - entity.position[2];
  const errorDist = Math.hypot(dx, dy, dz);

  // Always reconcile authoritative runtime metadata & claim locks
  entity.state.hp = target.hp;
  entity.state.active = target.ac;
  entity.state.koTimer = target.ko;
  if (typeof target.sl === 'string') entity.state.statusLabel = target.sl;
  if (typeof target.s === 'number' && !options.isLocallyDragged) entity.scale = target.s;
  entity.driverId = target.dv ?? null;
  entity.claimedBy = target.cb ?? null;
  entity.claimKind = target.ck ?? null;

  // Never fight the local user's active TransformControls drag
  if (options.isLocallyDragged) {
    return { snapped: false, errorDist: 0 };
  }

  let snapped = false;

  if (options.isLocallyDriven) {
    // Soft client-side prediction reconciliation for zero-lag driving feel
    if (errorDist > 3.5) {
      entity.position[0] = target.p[0];
      entity.position[1] = target.p[1];
      entity.position[2] = target.p[2];
      entity.rotation[1] = target.r[1];
      entity.physics.vx = target.v[0];
      entity.physics.vy = target.v[1];
      entity.physics.vz = target.v[2];
      snapped = true;
    } else if (errorDist > 0.4) {
      const k = Math.min(1, dt * 7);
      entity.position[0] += dx * k;
      entity.position[1] += dy * k;
      entity.position[2] += dz * k;
      entity.rotation[1] += shortestAngleDelta(entity.rotation[1], target.r[1]) * Math.min(1, dt * 5);
    }
    entity.physics.boost = entity.physics.boost * 0.7 + target.bo * 0.3;
    return { snapped, errorDist };
  }

  // Remote object: extrapolate slightly using velocity & smooth heavily
  if (errorDist > 5.0) {
    entity.position[0] = target.p[0];
    entity.position[1] = target.p[1];
    entity.position[2] = target.p[2];
    entity.rotation[0] = target.r[0];
    entity.rotation[1] = target.r[1];
    entity.rotation[2] = target.r[2];
    snapped = true;
  } else {
    const alpha = 1 - Math.exp(-16 * Math.max(0.008, dt));
    entity.position[0] += dx * alpha;
    entity.position[1] += dy * alpha;
    entity.position[2] += dz * alpha;
    entity.rotation[0] += shortestAngleDelta(entity.rotation[0], target.r[0]) * alpha;
    entity.rotation[1] += shortestAngleDelta(entity.rotation[1], target.r[1]) * alpha;
    entity.rotation[2] += shortestAngleDelta(entity.rotation[2], target.r[2]) * alpha;
  }

  entity.physics.vx = target.v[0];
  entity.physics.vy = target.v[1];
  entity.physics.vz = target.v[2];
  entity.physics.speed = Math.hypot(target.v[0], target.v[2]);
  entity.physics.steerAngle = target.st;
  entity.physics.wheelAngle = target.wa;
  entity.physics.drifting = target.dr;
  entity.physics.grounded = target.gr;
  entity.physics.boost = target.bo;

  return { snapped, errorDist };
}
