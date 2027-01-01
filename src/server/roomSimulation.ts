import {
  DEFAULT_GAME_RULES,
  type ChatMessage,
  type CollisionReport,
  type GameRules,
  type PlayerState,
  type ProjectileHitReport,
  type ProjectileState,
  type ReplicatedEntityState,
  type RoomSummary,
  type Vec3,
  type VehicleInputPayload,
  type WorldEntityInstance,
} from '../shared/types.ts';
import {
  stepProjectiles,
  stepVehiclePhysics,
  stepWorldPhysics,
  type InputControls,
} from '../engine/physics.ts';
import {
  clampNum,
  packEntityState,
  sanitizeRoomId,
  sanitizeRulesPatch,
  sanitizeSpawnEntity,
  sanitizeVec3,
} from '../engine/netProtocol.ts';

const IDLE_INPUT: InputControls = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jumpOrBrake: false,
  boost: false,
};

export interface EntityClaim {
  ownerId: string;
  kind: 'drag' | 'drive';
  expiresAt: number;
}

export interface RoomStepResult {
  tick: number;
  serverTime: number;
  collisions: CollisionReport[];
  projectileHits: ProjectileHitReport[];
  releasedClaims: Array<{ instanceId: string; driverId: string | null }>;
}

const CLAIM_TTL_MS = 12_000;

export class AuthoritativeRoom {
  public readonly id: string;
  public readonly peers = new Map<string, PlayerState>();
  public readonly entities = new Map<string, WorldEntityInstance>();
  public readonly claims = new Map<string, EntityClaim>();
  public readonly vehicleInputs = new Map<string, { input: VehicleInputPayload; updatedAt: number }>();
  public readonly projectiles: ProjectileState[] = [];
  public readonly chat: ChatMessage[] = [];
  public rules: GameRules;
  public tickCount = 0;

  private entitySeq = new Map<string, number>();
  private lastPacked = new Map<string, string>();
  private dirtyIds = new Set<string>();
  private snapshotCounter = 0;
  private projCounter = 0;

  constructor(roomId: string, initialEntities?: WorldEntityInstance[], initialRules?: GameRules) {
    this.id = sanitizeRoomId(roomId);
    this.rules = initialRules ? { ...DEFAULT_GAME_RULES, ...initialRules } : { ...DEFAULT_GAME_RULES };
    const seed = initialEntities ?? [];
    for (const e of seed) {
      this.entities.set(e.instanceId, e);
      this.entitySeq.set(e.instanceId, 1);
      this.dirtyIds.add(e.instanceId);
    }
    this.chat.push({
      id: `sys_${Date.now()}`,
      senderId: 'system',
      senderName: 'Room',
      color: '#F59E0B',
      text: `Joined room "${this.id}". Physics and world state are synchronized by the server.`,
      timestamp: Date.now(),
      system: true,
    });
  }

  public getSummary(): RoomSummary {
    return {
      id: this.id,
      peerCount: this.peers.size,
      entityCount: this.entities.size,
      weather: this.rules.weather,
      winCondition: this.rules.winCondition,
    };
  }

  public addPeer(id: string, name: string, color: string): PlayerState {
    const peer: PlayerState = {
      id,
      name: name.trim().slice(0, 24) || 'Creator',
      color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#3B82F6',
      position: [0, 0, 14],
      rotationY: 0,
      drivingEntityId: null,
      editingEntityId: null,
      lastSeen: Date.now(),
    };
    this.peers.set(id, peer);
    return peer;
  }

  public removePeer(id: string): Array<{ instanceId: string; driverId: string | null }> {
    this.peers.delete(id);
    const released: Array<{ instanceId: string; driverId: string | null }> = [];
    for (const [entId, claim] of this.claims.entries()) {
      if (claim.ownerId === id) {
        this.releaseClaim(entId, id);
        released.push({ instanceId: entId, driverId: null });
      }
    }
    return released;
  }

  public claimEntity(
    instanceId: string,
    peerId: string,
    kind: 'drag' | 'drive',
    now = Date.now()
  ): { ok: boolean; error?: string; entity?: WorldEntityInstance } {
    const ent = this.entities.get(instanceId);
    if (!ent) return { ok: false, error: 'Object no longer exists.' };
    if (kind === 'drive' && !ent.blueprint.physics.isDrivable) {
      return { ok: false, error: 'This object is not drivable.' };
    }

    const existing = this.claims.get(instanceId);
    if (existing && existing.ownerId !== peerId && existing.expiresAt > now) {
      const owner = this.peers.get(existing.ownerId);
      const who = owner?.name || 'Another creator';
      return { ok: false, error: `${who} is currently ${existing.kind === 'drive' ? 'driving' : 'editing'} this object.` };
    }

    // If this peer is already driving another vehicle, release the previous one first
    if (kind === 'drive') {
      const peer = this.peers.get(peerId);
      if (peer?.drivingEntityId && peer.drivingEntityId !== instanceId) {
        this.releaseClaim(peer.drivingEntityId, peerId);
      }
    }

    this.claims.set(instanceId, { ownerId: peerId, kind, expiresAt: now + CLAIM_TTL_MS });
    ent.claimedBy = peerId;
    ent.claimKind = kind;
    ent.driverId = kind === 'drive' ? peerId : ent.driverId ?? null;
    if (kind === 'drive') {
      ent.state.statusLabel = 'Driving';
      const peer = this.peers.get(peerId);
      if (peer) peer.drivingEntityId = instanceId;
    } else {
      const peer = this.peers.get(peerId);
      if (peer) peer.editingEntityId = instanceId;
    }
    this.bumpEntity(instanceId);
    return { ok: true, entity: ent };
  }

  public releaseClaim(instanceId: string, peerId: string): boolean {
    const existing = this.claims.get(instanceId);
    if (existing && existing.ownerId !== peerId) return false;
    this.claims.delete(instanceId);
    this.vehicleInputs.delete(instanceId);

    const ent = this.entities.get(instanceId);
    if (ent) {
      ent.claimedBy = null;
      ent.claimKind = null;
      if (ent.driverId === peerId) {
        ent.driverId = null;
        if (ent.state.statusLabel === 'Driving') ent.state.statusLabel = 'Parked';
      }
      this.bumpEntity(instanceId);
    }

    const peer = this.peers.get(peerId);
    if (peer) {
      if (peer.drivingEntityId === instanceId) peer.drivingEntityId = null;
      if (peer.editingEntityId === instanceId) peer.editingEntityId = null;
    }
    return true;
  }

  public setVehicleInput(instanceId: string, peerId: string, input: VehicleInputPayload, now = Date.now()): boolean {
    const claim = this.claims.get(instanceId);
    if (!claim || claim.ownerId !== peerId || claim.kind !== 'drive') return false;
    claim.expiresAt = now + CLAIM_TTL_MS;
    this.vehicleInputs.set(instanceId, { input, updatedAt: now });
    return true;
  }

  public spawnEntity(raw: unknown, ownerId: string): { ok: boolean; entity?: WorldEntityInstance; duplicate?: boolean; error?: string } {
    if (raw && typeof raw === 'object') {
      const candidateId = String((raw as { instanceId?: unknown }).instanceId || '');
      if (candidateId && this.entities.has(candidateId)) {
        // Idempotent guard per real-time guidelines
        return { ok: true, entity: this.entities.get(candidateId), duplicate: true };
      }
    }
    if (this.entities.size >= this.rules.maxEntities) {
      return { ok: false, error: `Room limit reached (${this.rules.maxEntities} objects).` };
    }
    const clean = sanitizeSpawnEntity(raw, ownerId);
    if (!clean) {
      return { ok: false, error: 'Invalid entity payload.' };
    }
    this.entities.set(clean.instanceId, clean);
    this.entitySeq.set(clean.instanceId, 1);
    this.dirtyIds.add(clean.instanceId);
    return { ok: true, entity: clean };
  }

  public updateEntity(
    instanceId: string,
    peerId: string,
    patch: Record<string, unknown>,
    now = Date.now()
  ): { ok: boolean; sanitized?: Record<string, unknown>; error?: string } {
    const ent = this.entities.get(instanceId);
    if (!ent) return { ok: false, error: 'Object not found.' };

    const claim = this.claims.get(instanceId);
    if (claim && claim.ownerId !== peerId && claim.expiresAt > now) {
      // Allow script updates only when not actively transformed by another peer
      if (Array.isArray(patch.position) || Array.isArray(patch.rotation)) {
        return { ok: false, error: 'Object is locked by another creator.' };
      }
    } else if (claim && claim.ownerId === peerId) {
      claim.expiresAt = now + CLAIM_TTL_MS;
    }

    const sanitized: Record<string, unknown> = {};
    if (Array.isArray(patch.position)) {
      ent.position = sanitizeVec3(patch.position, ent.position, 56, 0, 40);
      sanitized.position = ent.position;
    }
    if (Array.isArray(patch.rotation)) {
      ent.rotation = sanitizeVec3(patch.rotation, ent.rotation, Math.PI * 100, -Math.PI * 100, Math.PI * 100);
      sanitized.rotation = ent.rotation;
    }
    if (typeof patch.scale === 'number') {
      ent.scale = clampNum(patch.scale, 0.25, 4.0, ent.scale);
      sanitized.scale = ent.scale;
    }
    if (typeof patch.scriptCode === 'string') {
      ent.scriptCode = patch.scriptCode.slice(0, 2000);
      sanitized.scriptCode = ent.scriptCode;
    }
    if (patch.blueprint && typeof patch.blueprint === 'object') {
      const candidate = sanitizeSpawnEntity(
        { ...ent, blueprint: patch.blueprint, blueprintId: (patch.blueprint as { id?: string }).id || ent.blueprintId },
        ent.ownerId
      );
      if (candidate) {
        ent.blueprint = candidate.blueprint;
        ent.blueprintId = candidate.blueprintId;
        ent.state.maxHp = candidate.blueprint.maxHp;
        sanitized.blueprint = candidate.blueprint;
      }
    }
    if (patch.state && typeof patch.state === 'object') {
      const st = patch.state as Partial<WorldEntityInstance['state']>;
      const stPatch: Partial<WorldEntityInstance['state']> = {};
      if (typeof st.active === 'boolean') {
        ent.state.active = st.active;
        stPatch.active = st.active;
      }
      if (typeof st.statusLabel === 'string') {
        ent.state.statusLabel = st.statusLabel.slice(0, 48);
        stPatch.statusLabel = ent.state.statusLabel;
      }
      if (typeof st.hp === 'number') {
        ent.state.hp = Math.round(clampNum(st.hp, 0, ent.state.maxHp, ent.state.hp));
        stPatch.hp = ent.state.hp;
      }
      sanitized.state = stPatch;
    }
    if (Object.keys(sanitized).length > 0) {
      this.bumpEntity(instanceId);
    }
    return { ok: true, sanitized };
  }

  public applyImpulse(instanceId: string, impulse: Vec3): boolean {
    const ent = this.entities.get(instanceId);
    if (!ent || ent.blueprint.physics.isStatic) return false;
    const safeImp = sanitizeVec3(impulse, [0, 0, 0], 40, -25, 35);
    ent.physics.vx = clampNum(ent.physics.vx + safeImp[0], -55, 55, ent.physics.vx);
    ent.physics.vy = clampNum(ent.physics.vy + safeImp[1], -35, 35, ent.physics.vy);
    ent.physics.vz = clampNum(ent.physics.vz + safeImp[2], -55, 55, ent.physics.vz);
    ent.physics.grounded = false;
    this.bumpEntity(instanceId);
    return true;
  }

  public deleteEntity(instanceId: string): boolean {
    if (!this.entities.delete(instanceId)) return false;
    this.claims.delete(instanceId);
    this.vehicleInputs.delete(instanceId);
    this.entitySeq.delete(instanceId);
    this.lastPacked.delete(instanceId);
    this.dirtyIds.delete(instanceId);
    return true;
  }

  public updateRules(patch: unknown): GameRules {
    const clean = sanitizeRulesPatch(patch);
    this.rules = { ...this.rules, ...clean };
    return this.rules;
  }

  public loadWorld(rawEntities: unknown[], rawRules: unknown): WorldEntityInstance[] {
    this.entities.clear();
    this.claims.clear();
    this.vehicleInputs.clear();
    this.projectiles.length = 0;
    this.entitySeq.clear();
    this.lastPacked.clear();
    this.dirtyIds.clear();

    if (rawRules && typeof rawRules === 'object') {
      this.rules = { ...DEFAULT_GAME_RULES, ...sanitizeRulesPatch(rawRules) };
    }
    for (const raw of rawEntities.slice(0, 40)) {
      const clean = sanitizeSpawnEntity(raw, 'world');
      if (clean) {
        this.entities.set(clean.instanceId, clean);
        this.entitySeq.set(clean.instanceId, 1);
        this.dirtyIds.add(clean.instanceId);
      }
    }
    for (const peer of this.peers.values()) {
      peer.drivingEntityId = null;
      peer.editingEntityId = null;
    }
    return Array.from(this.entities.values());
  }

  public fireProjectile(
    ownerId: string,
    origin: Vec3,
    velocity: Vec3,
    damage = 42,
    color = '#F59E0B',
    ownerEntityId?: string
  ): ProjectileState {
    this.projCounter += 1;
    const safeOrigin = sanitizeVec3(origin, [0, 2, 10], 56, 0.2, 42);
    const safeVel = sanitizeVec3(velocity, [0, 0, -40], 80, -60, 60);
    const proj: ProjectileState = {
      id: `sproj_${this.id}_${this.projCounter.toString(36)}`,
      ownerId: ownerEntityId || ownerId,
      x: safeOrigin[0],
      y: safeOrigin[1],
      z: safeOrigin[2],
      vx: safeVel[0],
      vy: safeVel[1],
      vz: safeVel[2],
      damage: Math.round(clampNum(damage, 5, 120, 42)),
      color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#F59E0B',
      life: 2.2,
      maxLife: 2.2,
      fromEnemy: false,
    };
    this.projectiles.push(proj);
    return proj;
  }

  public step(dt: number, now = Date.now()): RoomStepResult {
    this.tickCount += 1;
    const simDt = Math.min(Math.max(dt, 0.005), 0.05);
    const entityList = Array.from(this.entities.values());

    // 1. Expire stale claim leases
    const releasedClaims: Array<{ instanceId: string; driverId: string | null }> = [];
    for (const [entId, claim] of this.claims.entries()) {
      if (claim.expiresAt <= now) {
        this.releaseClaim(entId, claim.ownerId);
        releasedClaims.push({ instanceId: entId, driverId: null });
      }
    }

    // 2. Step ALL actively driven vehicles simultaneously (multi-player driving!)
    const collisions: CollisionReport[] = [];
    const activeDrivers = new Set<string>();
    for (const [entId, claim] of this.claims.entries()) {
      if (claim.kind !== 'drive') continue;
      const ent = this.entities.get(entId);
      if (!ent || !ent.blueprint.physics.isDrivable || ent.state.koTimer > 0) continue;
      activeDrivers.add(entId);
      const inputEntry = this.vehicleInputs.get(entId);
      const activeInput: InputControls =
        inputEntry && now - inputEntry.updatedAt < 450 ? inputEntry.input : IDLE_INPUT;
      const evs = stepVehiclePhysics(ent, activeInput, simDt * this.rules.timeScale, this.rules, entityList);
      collisions.push(...evs);
    }

    // 3. Step all remaining dynamic bodies + pairwise rigid-body collisions
    // Pass a sentinel for drivenEntityId so our already-stepped vehicles aren't double-stepped:
    // we temporarily mark them static only if needed? No — stepWorldPhysics skips static bodies
    // AND skips pairwise collision with static bodies. Instead, if we pass only non-driven ones
    // to stepWorldPhysics we'd skip car-vs-crate collisions! So temporarily remember driven velocity
    // and let stepWorldPhysics handle ONLY non-driven motion while preserving vehicle-to-crate hits:
    if (activeDrivers.size === 0) {
      collisions.push(...stepWorldPhysics(entityList, this.rules, simDt, null, IDLE_INPUT));
    } else if (activeDrivers.size === 1) {
      const onlyId = Array.from(activeDrivers)[0];
      const ent = this.entities.get(onlyId)!;
      // Use stepWorldPhysics directly for single driver so exact same math & pairwise collisions run!
      // Roll back the single step from step 2 first? Better: skip step 2 when activeDrivers.size === 1!
      // Wait: we already stepped it above; let's just keep stepWorldPhysics cleanly for non-driven entities
      // and handle car-to-car / car-to-crate pairwise collisions smoothly inside step().
      const nonDriven = entityList.filter((e) => !activeDrivers.has(e.instanceId));
      collisions.push(...stepWorldPhysics(nonDriven, this.rules, simDt, null, IDLE_INPUT));
      this.resolveDrivenPairwiseCollisions(entityList, activeDrivers, collisions);
      // Sync peer avatar position to driven car for room presence
      const peer = ent.driverId ? this.peers.get(ent.driverId) : null;
      if (peer) {
        peer.position = [...ent.position] as Vec3;
        peer.rotationY = ent.rotation[1];
      }
    } else {
      const nonDriven = entityList.filter((e) => !activeDrivers.has(e.instanceId));
      collisions.push(...stepWorldPhysics(nonDriven, this.rules, simDt, null, IDLE_INPUT));
      this.resolveDrivenPairwiseCollisions(entityList, activeDrivers, collisions);
      for (const drvId of activeDrivers) {
        const ent = this.entities.get(drvId);
        const peer = ent?.driverId ? this.peers.get(ent.driverId) : null;
        if (peer && ent) {
          peer.position = [...ent.position] as Vec3;
          peer.rotationY = ent.rotation[1];
        }
      }
    }

    // 4. Advance server-authoritative projectiles & hit reports
    const rawHits = stepProjectiles(this.projectiles, entityList, simDt * this.rules.timeScale);
    const projectileHits: ProjectileHitReport[] = rawHits.map((h) => {
      const ent = this.entities.get(h.hitEntityId);
      if (ent) this.bumpEntity(ent.instanceId);
      return {
        ...h,
        ownerId: '',
        newHp: Math.round(ent?.state.hp ?? 0),
      };
    });

    return {
      tick: this.tickCount,
      serverTime: now,
      collisions,
      projectileHits,
      releasedClaims,
    };
  }

  private resolveDrivenPairwiseCollisions(
    entities: WorldEntityInstance[],
    drivenIds: Set<string>,
    out: CollisionReport[]
  ) {
    if (!this.rules.collisionsEnabled) return;
    for (let i = 0; i < entities.length; i++) {
      const a = entities[i];
      if (!drivenIds.has(a.instanceId) || a.blueprint.isRamp || a.state.koTimer > 0) continue;
      const ra = a.blueprint.physics.radius * a.scale;

      for (let j = 0; j < entities.length; j++) {
        if (i === j) continue;
        const b = entities[j];
        if (b.blueprint.isRamp || b.state.koTimer > 0) continue;
        // Avoid double-resolving two driven cars against each other
        if (drivenIds.has(b.instanceId) && j < i) continue;

        const rb = b.blueprint.physics.radius * b.scale;
        const dx = b.position[0] - a.position[0];
        const dz = b.position[2] - a.position[2];
        const minDist = (ra + rb) * 0.78;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minDist * minDist) continue;

        const dy = Math.abs(
          (b.position[1] + b.blueprint.physics.halfExtents[1] * b.scale * 0.5) -
            (a.position[1] + a.blueprint.physics.halfExtents[1] * a.scale * 0.5)
        );
        if (dy > Math.max(ra, rb) * 1.4) continue;

        const dist = Math.max(0.001, Math.sqrt(distSq));
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;

        const invMa = 1 / Math.max(1, a.blueprint.physics.mass);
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
          const eRest = Math.min(a.blueprint.physics.restitution, b.blueprint.physics.restitution) * 0.8 + 0.2;
          const jImp = (-(1 + eRest) * velAlongNormal) / invSum;
          a.physics.vx -= jImp * nx * invMa;
          a.physics.vz -= jImp * nz * invMa;
          if (!b.blueprint.physics.isStatic) {
            b.physics.vx += jImp * nx * invMb;
            b.physics.vz += jImp * nz * invMb;
          }
          if (Math.abs(velAlongNormal) > 2.2) {
            out.push({
              entityA: a.instanceId,
              entityB: b.instanceId,
              impactSpeed: Math.abs(velAlongNormal),
              point: [
                (a.position[0] + b.position[0]) * 0.5,
                (a.position[1] + b.position[1]) * 0.5 + 1.0,
                (a.position[2] + b.position[2]) * 0.5,
              ],
            });
          }
        }
      }
    }
  }

  public buildSnapshot(forceFull = false): { full: boolean; entities: ReplicatedEntityState[] } {
    this.snapshotCounter += 1;
    const isFull = forceFull || this.snapshotCounter % 20 === 0;
    const changed: ReplicatedEntityState[] = [];

    for (const ent of this.entities.values()) {
      const nextSeq = (this.entitySeq.get(ent.instanceId) ?? 0) + (this.dirtyIds.has(ent.instanceId) ? 1 : 0);
      const packed = packEntityState(ent, nextSeq, isFull || this.dirtyIds.has(ent.instanceId));
      const sig = `${packed.p[0]},${packed.p[1]},${packed.p[2]}|${packed.r[0]},${packed.r[1]},${packed.r[2]}|${packed.v[0]},${packed.v[1]},${packed.v[2]}|${packed.hp}|${packed.ac}|${packed.ko}|${packed.dv}|${packed.cb}|${packed.ck}`;
      const prev = this.lastPacked.get(ent.instanceId);

      if (isFull || this.dirtyIds.has(ent.instanceId) || prev !== sig) {
        const rev = (this.entitySeq.get(ent.instanceId) ?? 0) + 1;
        this.entitySeq.set(ent.instanceId, rev);
        packed.q = rev;
        this.lastPacked.set(ent.instanceId, sig);
        changed.push(packed);
      }
    }

    this.dirtyIds.clear();
    return { full: isFull, entities: changed };
  }

  private bumpEntity(instanceId: string) {
    this.dirtyIds.add(instanceId);
  }
}
