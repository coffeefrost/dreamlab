import type {
  ChatMessage,
  ClientToServerMessage,
  CollisionReport,
  GameRules,
  NetworkMetrics,
  PlayerState,
  ProjectileHitReport,
  ProjectileState,
  ReplicatedEntityState,
  ServerToClientMessage,
  Vec3,
  VehicleInputPayload,
  WorldEntityInstance,
} from '../shared/types';

export interface MultiplayerHandlers {
  onStatus: (status: 'connecting' | 'connected' | 'offline') => void;
  onMetrics?: (metrics: NetworkMetrics) => void;
  onWelcome: (payload: Extract<ServerToClientMessage, { type: 'welcome' }>) => void;
  onPhysicsSnapshot?: (payload: {
    tick: number;
    serverTime: number;
    full: boolean;
    entities: ReplicatedEntityState[];
    collisions?: CollisionReport[];
  }) => void;
  onPeerJoin: (peer: PlayerState) => void;
  onPeerMove: (
    id: string,
    position: Vec3,
    rotationY: number,
    drivingEntityId: string | null,
    editingEntityId?: string | null
  ) => void;
  onPeerLeave: (id: string) => void;
  onEntitySpawn: (entity: WorldEntityInstance, fromId: string) => void;
  onEntityUpdate: (instanceId: string, patch: Record<string, unknown>, fromId: string) => void;
  onEntityClaim?: (payload: {
    instanceId: string;
    claimedBy: string | null;
    claimKind: 'drag' | 'drive' | null;
    driverId: string | null;
  }) => void;
  onEntityDelete: (instanceId: string, fromId: string) => void;
  onEntityAction: (instanceId: string, action: string, fromId: string) => void;
  onProjectileSpawn?: (projectile: ProjectileState) => void;
  onProjectileHit?: (hit: ProjectileHitReport) => void;
  onRulesUpdate: (rules: GameRules, fromId: string) => void;
  onWorldLoad: (entities: WorldEntityInstance[], rules: GameRules, worldTitle?: string) => void;
  onChat: (msg: ChatMessage) => void;
  onError?: (code: string, message: string, instanceId?: string) => void;
}

const QUEUEABLE_TYPES: ReadonlySet<ClientToServerMessage['type']> = new Set([
  'entity:spawn',
  'entity:delete',
  'rules:update',
  'world:load',
  'chat',
]);

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private roomId = 'lobby';
  private player = { id: '', name: 'Creator', color: '#F59E0B' };
  private handlers: MultiplayerHandlers;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private closedByUser = false;
  private reconnectAttempts = 0;

  // Offline mutation outbox flushed after `welcome`
  private outbox: ClientToServerMessage[] = [];
  private readonly maxOutbox = 32;

  // Live network telemetry
  private status: NetworkMetrics['status'] = 'offline';
  private rttMs = 0;
  private serverTick = 0;
  private snapWindowStart = performance.now();
  private snapCount = 0;
  private snapshotHz = 0;
  private lastMetricsEmit = 0;
  private onlineHandler = () => {
    if (!this.closedByUser && this.status === 'offline') {
      this.reconnectAttempts = 0;
      this.connect(this.roomId, this.player);
    }
  };

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onlineHandler);
    }
  }

  public connect(roomId: string, player: { id: string; name: string; color: string }) {
    this.closedByUser = false;
    const nextRoom = roomId.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'lobby';
    const switchedRoom = nextRoom !== this.roomId;
    this.roomId = nextRoom;
    this.player = player;
    if (switchedRoom) {
      this.outbox = [];
      this.serverTick = 0;
      this.snapshotHz = 0;
    }

    // Reuse open socket when switching rooms/profile cleanly
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'join', roomId: this.roomId, player: this.player });
      return;
    }

    this.cleanupSocket();
    this.setStatus('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${proto}://${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return;
        this.reconnectAttempts = 0;
        this.setStatus('connected');
        this.send({ type: 'join', roomId: this.roomId, player: this.player });
        this.startPingLoop();
      });

      ws.addEventListener('message', (event) => {
        if (this.ws !== ws) return;
        try {
          const msg = JSON.parse(String(event.data)) as ServerToClientMessage;
          this.dispatch(msg);
        } catch {
          // ignore malformed frames
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        this.stopPingLoop();
        this.setStatus('offline');
        if (!this.closedByUser) {
          this.scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        if (this.ws !== ws) return;
        this.setStatus('offline');
      });
    } catch {
      this.setStatus('offline');
      if (!this.closedByUser) this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    const delay = Math.min(8000, 500 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.emitMetrics(true);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closedByUser) {
        this.connect(this.roomId, this.player);
      }
    }, delay);
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.send({ type: 'ping', clientTime: performance.now() });
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'ping', clientTime: performance.now() });
      }
    }, 2500);
  }

  private stopPingLoop() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private setStatus(status: NetworkMetrics['status']) {
    this.status = status;
    this.handlers.onStatus(status);
    this.emitMetrics(true);
  }

  private emitMetrics(force = false) {
    if (!this.handlers.onMetrics) return;
    const now = performance.now();
    if (!force && now - this.lastMetricsEmit < 750) return;
    this.lastMetricsEmit = now;
    this.handlers.onMetrics(this.getMetrics());
  }

  public getMetrics(): NetworkMetrics {
    return {
      status: this.status,
      rttMs: Math.round(this.rttMs),
      snapshotHz: this.snapshotHz,
      serverTick: this.serverTick,
      queuedMessages: this.outbox.length,
      reconnectAttempts: this.reconnectAttempts,
    };
  }

  private flushOutbox() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.outbox.length === 0) return;
    const pending = this.outbox;
    this.outbox = [];
    for (const msg of pending) {
      this.ws.send(JSON.stringify(msg));
    }
    this.emitMetrics(true);
  }

  private dispatch(msg: ServerToClientMessage) {
    switch (msg.type) {
      case 'pong': {
        const sample = Math.max(0, performance.now() - msg.clientTime);
        this.rttMs = this.rttMs === 0 ? sample : this.rttMs * 0.65 + sample * 0.35;
        this.emitMetrics(true);
        break;
      }
      case 'welcome':
        this.serverTick = msg.serverTick;
        this.handlers.onWelcome(msg);
        this.flushOutbox();
        this.emitMetrics(true);
        break;
      case 'phys:snapshot': {
        this.serverTick = msg.tick;
        this.snapCount += 1;
        const now = performance.now();
        if (now - this.snapWindowStart >= 1000) {
          this.snapshotHz = Math.round((this.snapCount * 1000) / (now - this.snapWindowStart));
          this.snapCount = 0;
          this.snapWindowStart = now;
          this.emitMetrics();
        }
        this.handlers.onPhysicsSnapshot?.(msg);
        break;
      }
      case 'peer:join':
        this.handlers.onPeerJoin(msg.peer);
        break;
      case 'peer:move':
        this.handlers.onPeerMove(msg.id, msg.position, msg.rotationY, msg.drivingEntityId, msg.editingEntityId);
        break;
      case 'peer:leave':
        this.handlers.onPeerLeave(msg.id);
        break;
      case 'entity:spawn':
        this.handlers.onEntitySpawn(msg.entity, msg.fromId);
        break;
      case 'entity:update':
        this.handlers.onEntityUpdate(msg.instanceId, msg.patch, msg.fromId);
        break;
      case 'entity:claim':
        this.handlers.onEntityClaim?.(msg);
        break;
      case 'entity:delete':
        this.handlers.onEntityDelete(msg.instanceId, msg.fromId);
        break;
      case 'entity:action':
        this.handlers.onEntityAction(msg.instanceId, msg.action, msg.fromId);
        break;
      case 'proj:spawn':
        this.handlers.onProjectileSpawn?.(msg.projectile);
        break;
      case 'proj:hit':
        this.handlers.onProjectileHit?.(msg.hit);
        break;
      case 'rules:update':
        this.handlers.onRulesUpdate(msg.rules, msg.fromId);
        break;
      case 'world:load':
        this.handlers.onWorldLoad(msg.entities, msg.rules, msg.worldTitle);
        break;
      case 'chat':
        this.handlers.onChat(msg.message);
        break;
      case 'error':
        this.handlers.onError?.(msg.code, msg.message, msg.instanceId);
        break;
    }
  }

  public send(msg: ClientToServerMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else if (QUEUEABLE_TYPES.has(msg.type)) {
      if (this.outbox.length >= this.maxOutbox) this.outbox.shift();
      this.outbox.push(msg);
      this.emitMetrics(true);
    }
  }

  public sendVehicleInput(instanceId: string, input: VehicleInputPayload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'vehicle:input', instanceId, input }));
    }
  }

  public claimEntity(instanceId: string, kind: 'drag' | 'drive') {
    this.send({ type: 'entity:claim', instanceId, kind });
  }

  public releaseEntity(instanceId: string) {
    this.send({ type: 'entity:release', instanceId });
  }

  public sendImpulse(instanceId: string, impulse: Vec3) {
    this.send({ type: 'entity:impulse', instanceId, impulse });
  }

  public fireProjectile(origin: Vec3, velocity: Vec3, damage = 42, color = '#F59E0B', ownerEntityId?: string) {
    this.send({ type: 'proj:fire', origin, velocity, damage, color, ownerEntityId });
  }

  private cleanupSocket() {
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
  }

  public disconnect() {
    this.closedByUser = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onlineHandler);
    }
    this.cleanupSocket();
  }
}
