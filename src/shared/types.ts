export type Vec3 = [number, number, number];

export type MaterialTextureType =
  | 'brushed_metal'
  | 'painted'
  | 'concrete'
  | 'carbon'
  | 'rubber'
  | 'glass'
  | 'water'
  | 'leather'
  | 'velvet'
  | 'scales'
  | 'gold'
  | 'copper'
  | 'chitin'
  | 'wood'
  | 'ceramic'
  | 'hazard'
  | 'screen'
  | 'energy';

export interface BlueprintMaterialDef {
  name: string;
  color: string;
  metalness: number;
  roughness: number;
  emissive?: string;
  emissiveIntensity?: number;
  clearcoat?: number;
  opacity?: number;
  transmission?: number;
  ior?: number;
  textureType?: MaterialTextureType;
}

export type PartShape =
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'capsule'
  | 'wedge'
  | 'extrude_bevel'
  | 'lathe_dome'
  | 'lathe_bell'
  | 'ring'
  | 'car_chassis'
  | 'car_canopy'
  | 'armor_plate'
  | 'mech_leg_seg'
  | 'wing_airfoil'
  | 'tire'
  | 'wheel_spoke'
  | 'wing_swept'
  | 'hull_smooth'
  | 'crystal_shard'
  | 'tube'
  | 'lathe_custom'
  | 'poly_extrude'
  | 'hollow_tank'
  | 'loft';

export type PartRole =
  | 'static'
  | 'wheel'
  | 'steer_wheel'
  | 'gantry_x'
  | 'gantry_y'
  | 'spindle_z'
  | 'workpiece'
  | 'turret_yaw'
  | 'barrel_pitch'
  | 'leg_fl'
  | 'leg_fr'
  | 'leg_ml'
  | 'leg_mr'
  | 'leg_bl'
  | 'leg_br'
  | 'eye_scan'
  | 'jaw'
  | 'wing_l'
  | 'wing_r'
  | 'rotor'
  | 'piston'
  | 'beacon'
  | 'door'
  | 'thruster'
  | 'radar'
  | 'hook';

export interface BlueprintPart {
  id: string;
  name: string;
  parentId?: string;
  shape: PartShape;
  dims: Vec3;
  position: Vec3;
  rotation: Vec3;
  materialIndex: number;
  role?: PartRole;
  castShadow?: boolean;
  pts?: number[][];
  bevel?: number;
  mirrorX?: boolean;
}

export type EntityCategory =
  | 'vehicle'
  | 'machine'
  | 'creature'
  | 'structure'
  | 'prop'
  | 'weapon'
  | 'custom';

export interface BlueprintPhysics {
  mass: number;
  restitution: number;
  friction: number;
  collider: 'box' | 'sphere' | 'cylinder';
  halfExtents: Vec3;
  radius: number;
  isStatic: boolean;
  isDrivable: boolean;
  maxSpeed: number;
  turnRate: number;
  jumpImpulse: number;
}

export type IdleAnimationMode =
  | 'none'
  | 'bob'
  | 'spin'
  | 'breathe'
  | 'stalk'
  | 'patrol'
  | 'cnc_cut'
  | 'hover'
  | 'pulse'
  | 'radar'
  | 'sway';

export interface BlueprintAnimation {
  idleMode: IdleAnimationMode;
  speed: number;
  amplitude: number;
}

export type EngineAudioType =
  | 'none'
  | 'car_v8'
  | 'cnc_spindle'
  | 'mech_heavy'
  | 'turbine'
  | 'synth_pad'
  | 'creature_bass';

export interface BlueprintAudio {
  engineType: EngineAudioType;
  baseFreq: number;
  modRate: number;
  volume: number;
}

export interface EntityBlueprint {
  id: string;
  name: string;
  category: EntityCategory;
  description: string;
  prompt: string;
  source: 'preset' | 'ai';
  scale: number;
  materialPalette: BlueprintMaterialDef[];
  parts: BlueprintPart[];
  physics: BlueprintPhysics;
  animation: BlueprintAnimation;
  audio: BlueprintAudio;
  script: string;
  controlsHint: string;
  maxHp: number;
  isRamp?: boolean;
  rampSlopeAxis?: 'z' | 'x';
}

export interface EntityPhysicsState {
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  steerAngle: number;
  wheelAngle: number;
  grounded: boolean;
  boost: number;
  drifting: boolean;
  yawRate: number;
  pitchTilt: number;
  rollTilt: number;
}

export interface EntityRuntimeState {
  active: boolean;
  hp: number;
  maxHp: number;
  progress: number;
  customVars: Record<string, number | string | boolean>;
  statusLabel: string;
  koTimer: number;
}

export interface WorldEntityInstance {
  instanceId: string;
  blueprintId: string;
  blueprint: EntityBlueprint;
  position: Vec3;
  rotation: Vec3;
  scale: number;
  ownerId: string;
  physics: EntityPhysicsState;
  state: EntityRuntimeState;
  scriptCode: string;
  driverId?: string | null;
  claimedBy?: string | null;
  claimKind?: 'drag' | 'drive' | null;
}

export type WeatherMode = 'clear' | 'dust' | 'overcast' | 'night';
export type WinConditionMode = 'sandbox' | 'destroy_boss' | 'reach_height' | 'score_target';

export interface GameRules {
  gravity: number;
  timeScale: number;
  friction: number;
  bounceGlobal: number;
  collisionsEnabled: boolean;
  dayTime: number;
  weather: WeatherMode;
  pvpDamage: boolean;
  respawnOnVoid: boolean;
  maxEntities: number;
  winCondition: WinConditionMode;
  winTarget: number;
}

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  position: Vec3;
  rotationY: number;
  drivingEntityId: string | null;
  editingEntityId?: string | null;
  lastSeen: number;
}

export interface RoomSummary {
  id: string;
  peerCount: number;
  entityCount: number;
  weather: WeatherMode;
  winCondition: WinConditionMode;
}

export interface NetworkMetrics {
  status: 'connecting' | 'connected' | 'offline';
  rttMs: number;
  snapshotHz: number;
  serverTick: number;
  queuedMessages: number;
  reconnectAttempts: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  color: string;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface MarketplaceWorld {
  id: string;
  title: string;
  description: string;
  creator: string;
  price: number;
  category: 'Arena' | 'Engineering' | 'Racing' | 'Sci-Fi' | 'Architecture' | 'Custom';
  downloads: number;
  rating: number;
  createdAt: number;
  featured?: boolean;
  accentColor: string;
  rules: GameRules;
  entities: Array<{
    blueprintId: string;
    blueprint: EntityBlueprint;
    position: Vec3;
    rotation: Vec3;
    scale: number;
    scriptCode?: string;
  }>;
  owned?: boolean;
}

export interface ProjectileState {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  color: string;
  life: number;
  maxLife: number;
  fromEnemy: boolean;
}

/**
 * Compact replicated physics state sent inside 20Hz server `phys:snapshot` frames.
 */
export interface ReplicatedEntityState {
  id: string;
  p: Vec3; // position [x, y, z]
  r: Vec3; // rotation [rx, ry, rz]
  v: Vec3; // velocity [vx, vy, vz]
  s?: number; // scale (sent on keyframe or scale change)
  st: number; // steerAngle
  wa: number; // wheelAngle
  dr: boolean; // drifting
  gr: boolean; // grounded
  bo: number; // boost
  hp: number;
  ac: boolean; // active
  ko: number; // koTimer
  sl?: string; // statusLabel (included when changed / keyframe)
  dv?: string | null; // driverId
  cb?: string | null; // claimedBy
  ck?: 'drag' | 'drive' | null; // claimKind
  q: number; // per-entity monotonic revision
}

export interface VehicleInputPayload {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jumpOrBrake: boolean;
  boost: boolean;
  seq: number;
}

export interface CollisionReport {
  entityA: string;
  entityB: string | 'ground';
  impactSpeed: number;
  point: Vec3;
}

export interface ProjectileHitReport {
  projectileId: string;
  hitEntityId: string;
  point: Vec3;
  damage: number;
  killed: boolean;
  ownerId: string;
  newHp: number;
}

export type ClientToServerMessage =
  | { type: 'join'; roomId: string; player: { id: string; name: string; color: string } }
  | { type: 'ping'; clientTime: number }
  | { type: 'player:move'; position: Vec3; rotationY: number; drivingEntityId: string | null }
  | { type: 'vehicle:input'; instanceId: string; input: VehicleInputPayload }
  | { type: 'entity:spawn'; entity: WorldEntityInstance }
  | { type: 'entity:update'; instanceId: string; patch: { position?: Vec3; rotation?: Vec3; scale?: number; blueprint?: EntityBlueprint; state?: Partial<EntityRuntimeState>; scriptCode?: string; driverId?: string | null; physics?: Partial<EntityPhysicsState> } }
  | { type: 'entity:impulse'; instanceId: string; impulse: Vec3 }
  | { type: 'entity:claim'; instanceId: string; kind: 'drag' | 'drive' }
  | { type: 'entity:release'; instanceId: string }
  | { type: 'entity:delete'; instanceId: string }
  | { type: 'entity:action'; instanceId: string; action: string; payload?: Record<string, unknown> }
  | { type: 'proj:fire'; origin: Vec3; velocity: Vec3; damage?: number; color?: string; ownerEntityId?: string }
  | { type: 'rules:update'; rules: Partial<GameRules> }
  | { type: 'world:load'; entities: WorldEntityInstance[]; rules: GameRules; worldTitle?: string }
  | { type: 'chat'; text: string }
  | { type: 'script:event'; instanceId: string; event: string; value: string | number | boolean };

export type ServerToClientMessage =
  | { type: 'welcome'; selfId: string; roomId: string; serverTick: number; serverTime: number; peers: PlayerState[]; entities: WorldEntityInstance[]; rules: GameRules; chat: ChatMessage[] }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'phys:snapshot'; tick: number; serverTime: number; full: boolean; entities: ReplicatedEntityState[]; collisions?: CollisionReport[] }
  | { type: 'peer:join'; peer: PlayerState }
  | { type: 'peer:move'; id: string; position: Vec3; rotationY: number; drivingEntityId: string | null; editingEntityId?: string | null }
  | { type: 'peer:leave'; id: string }
  | { type: 'entity:spawn'; entity: WorldEntityInstance; fromId: string }
  | { type: 'entity:update'; instanceId: string; patch: Record<string, unknown>; fromId: string }
  | { type: 'entity:claim'; instanceId: string; claimedBy: string | null; claimKind: 'drag' | 'drive' | null; driverId: string | null }
  | { type: 'entity:delete'; instanceId: string; fromId: string }
  | { type: 'entity:action'; instanceId: string; action: string; payload?: Record<string, unknown>; fromId: string }
  | { type: 'proj:spawn'; projectile: ProjectileState }
  | { type: 'proj:hit'; hit: ProjectileHitReport }
  | { type: 'rules:update'; rules: GameRules; fromId: string }
  | { type: 'world:load'; entities: WorldEntityInstance[]; rules: GameRules; worldTitle?: string; fromId: string }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'script:event'; instanceId: string; event: string; value: string | number | boolean; fromId: string }
  | { type: 'error'; code: string; message: string; instanceId?: string };

export const DEFAULT_GAME_RULES: GameRules = {
  gravity: 22,
  timeScale: 1.0,
  friction: 0.92,
  bounceGlobal: 0.35,
  collisionsEnabled: true,
  dayTime: 17.6,
  weather: 'clear',
  pvpDamage: false,
  respawnOnVoid: true,
  maxEntities: 40,
  winCondition: 'sandbox',
  winTarget: 100,
};
