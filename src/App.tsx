import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Users, Store, Glasses, Volume2, VolumeX, Pause, Play, RotateCcw, Car, Square, Crosshair, Sparkles, Copy, Trash2 } from 'lucide-react';
import {
  DEFAULT_GAME_RULES,
  type ChatMessage,
  type EntityBlueprint,
  type GameRules,
  type MarketplaceWorld,
  type NetworkMetrics,
  type PlayerState,
  type WorldEntityInstance,
} from './shared/types';
import { createEntityInstance } from './engine/presets';
import { serializeEntityPartsForModify } from './shared/ndjsonForge';
import { AetherSceneController, type CameraMode, type GizmoMode, type TelemetrySnapshot } from './engine/sceneController';
import { MultiplayerClient } from './engine/multiplayerClient';
import { checkWebXRSupport } from './engine/xrSupport';
import { createSeedMarketplaceWorlds } from './engine/marketplaceSeed';
import { TitleScreen } from './components/TitleScreen';
import { BottomDock, type DockTab } from './components/BottomDock';
import { MarketplaceModal } from './components/MarketplaceModal';
import { MultiplayerModal } from './components/MultiplayerModal';

type AppState = 'title' | 'playing' | 'paused' | 'gameover';

function initialRoomFromURL(): string {
  if (typeof window === 'undefined') return 'lobby';
  const r = new URLSearchParams(window.location.search).get('room');
  return r ? r.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'lobby' : 'lobby';
}

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

const AI_CACHE_KEY = 'aetherforge_ai_cache_v1';

function readCachedBlueprint(prompt: string): EntityBlueprint | null {
  try {
    const raw = localStorage.getItem(AI_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, EntityBlueprint>;
    const hit = map[prompt.toLowerCase().trim().replace(/\s+/g, ' ')];
    if (hit && Array.isArray(hit.parts) && hit.parts.length > 0) {
      return { ...hit, id: `cache_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}` };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedBlueprint(prompt: string, bp: EntityBlueprint) {
  try {
    const raw = localStorage.getItem(AI_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, EntityBlueprint>) : {};
    const key = prompt.toLowerCase().trim().replace(/\s+/g, ' ');
    map[key] = bp;
    const keys = Object.keys(map);
    if (keys.length > 40) delete map[keys[0]];
    localStorage.setItem(AI_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AetherSceneController | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const selfIdRef = useRef<string>(`p_${Math.random().toString(36).slice(2, 9)}`);

  const [appState, setAppState] = useState<AppState>(() => (shouldAutostart() ? 'playing' : 'title'));
  const [victoryInfo, setVictoryInfo] = useState<{ score: number; reason: string } | null>(null);

  // Room & Multiplayer
  const [roomId, setRoomId] = useState<string>(initialRoomFromURL);
  const [playerName, setPlayerName] = useState<string>('Creator-' + selfIdRef.current.slice(2, 6).toUpperCase());
  const [playerColor, setPlayerColor] = useState<string>('#3B82F6');
  const [mpStatus, setMpStatus] = useState<'connecting' | 'connected' | 'offline'>('connecting');
  const [mpMetrics, setMpMetrics] = useState<NetworkMetrics>({
    status: 'connecting',
    rttMs: 0,
    snapshotHz: 0,
    serverTick: 0,
    queuedMessages: 0,
    reconnectAttempts: 0,
  });
  const [peers, setPeers] = useState<PlayerState[]>([]);
  const peersRef = useRef<Map<string, PlayerState>>(new Map());
  const [chat, setChat] = useState<ChatMessage[]>([]);

  // World & Entities
  const [rules, setRules] = useState<GameRules>({ ...DEFAULT_GAME_RULES });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<WorldEntityInstance | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [gizmoMode, setGizmoMode] = useState<GizmoMode | null>(null);
  const [drivingId, setDrivingId] = useState<string | null>(null);
  const [stereoVR, setStereoVR] = useState(false);
  const [nativeVRSupported, setNativeVRSupported] = useState(false);
  const [muted, setMuted] = useState(false);

  // UI overlays
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [dockTab, setDockTab] = useState<DockTab>('spawn');
  const [marketOpen, setMarketOpen] = useState(false);
  const [mpOpen, setMpOpen] = useState(false);

  // AI Live Streaming Prompting
  const [prompt, setPrompt] = useState('');
  const [liveType, setLiveType] = useState(true);
  const [detailMode, setDetailMode] = useState<'fast' | 'ultra'>('ultra');
  const [forgeMode, setForgeMode] = useState<'create' | 'modify'>('create');
  const [spawning, setSpawning] = useState(false);
  const [streamPartCount, setStreamPartCount] = useState(0);
  const [spawnError, setSpawnError] = useState<string | null>(null);
  const [spawnNote, setSpawnNote] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const liveTimerRef = useRef<number | null>(null);
  const liveEntityIdRef = useRef<string | null>(null);
  const activeSlotCountRef = useRef<number>(0);

  // Scripting
  const [scriptDraft, setScriptDraft] = useState(`on tick(dt) {\n  // Select any object and edit live logic\n}`);
  const [scriptLogs, setScriptLogs] = useState<Array<{ text: string; isError?: boolean }>>([]);

  // Marketplace
  const [worlds, setWorlds] = useState<MarketplaceWorld[]>(() => createSeedMarketplaceWorlds());
  const [ownedIds, setOwnedIds] = useState<Set<string>>(() => new Set(['world_proving_ground']));
  const [credits, setCredits] = useState(1000);
  const [worldsLoading, setWorldsLoading] = useState(false);

  // Live throttled telemetry snapshot from Three.js
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    speedKmh: 0,
    boost: 100,
    drifting: false,
    entityCount: 0,
    selectedId: null,
    selectedName: null,
    selectedHp: 0,
    selectedMaxHp: 0,
    selectedStatus: '',
    selectedProgress: 0,
    bossHp: 0,
    bossMaxHp: 0,
    bossName: null,
    score: 0,
    fpPos: [0, 2, 16],
    fps: 60,
    peerLabels: [],
  });

  // Sync body[data-state] for accessibility and state checks
  useEffect(() => {
    document.body.dataset.state = appState;
    controllerRef.current?.setAppState(appState);
  }, [appState]);

  // Helper to sync selectedEntity snapshot
  const refreshSelected = useCallback((id: string | null) => {
    setSelectedId(id);
    if (!id || !controllerRef.current) {
      setSelectedEntity(null);
      return;
    }
    const found = controllerRef.current.getEntitiesSnapshot().find((e) => e.instanceId === id) ?? null;
    setSelectedEntity(found ? { ...found } : null);
    if (found) {
      setScriptDraft(found.scriptCode || '');
    }
  }, []);

  // Initialize Three.js Scene Controller ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const controller = new AetherSceneController(container, DEFAULT_GAME_RULES, {
      onSelect: (id) => {
        refreshSelected(id);
      },
      onEntityMutated: (inst) => {
        mpRef.current?.send({
          type: 'entity:update',
          instanceId: inst.instanceId,
          patch: {
            position: inst.position,
            rotation: inst.rotation,
            scale: inst.scale,
            state: inst.state,
            scriptCode: inst.scriptCode,
          },
        });
        setSelectedEntity((prev) => (prev && prev.instanceId === inst.instanceId ? { ...inst } : prev));
      },
      onClaimEntity: (instanceId, kind) => {
        mpRef.current?.claimEntity(instanceId, kind);
      },
      onReleaseEntity: (instanceId) => {
        mpRef.current?.releaseEntity(instanceId);
      },
      onVehicleInput: (instanceId, input) => {
        mpRef.current?.sendVehicleInput(instanceId, input);
      },
      onFireProjectile: (origin, velocity, damage, color) => {
        mpRef.current?.fireProjectile(origin, velocity, damage, color);
      },
      onScriptLog: (_id, line, isError) => {
        setScriptLogs((prev) => [...prev.slice(-18), { text: line, isError }]);
      },
      onScriptBroadcast: (_id, event, value) => {
        mpRef.current?.send({ type: 'script:event', instanceId: _id, event, value });
      },
      onPlayerMove: (pos, rotY, drvId) => {
        mpRef.current?.send({ type: 'player:move', position: pos, rotationY: rotY, drivingEntityId: drvId });
      },
      onTelemetry: (snap) => {
        setTelemetry(snap);
      },
      onDriveChange: (id) => {
        setDrivingId(id);
        setCameraMode(id ? 'chase' : 'orbit');
      },
      onVictory: (score, reason) => {
        setVictoryInfo({ score, reason });
        setAppState('gameover');
      },
    });

    controllerRef.current = controller;
    controller.setAppState(shouldAutostart() ? 'playing' : 'title');
    controller.setGizmoMode(null);

    checkWebXRSupport().then((ok) => setNativeVRSupported(ok)).catch(() => {});

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [refreshSelected]);

  // Connect real WebSocket multiplayer client
  useEffect(() => {
    const client = new MultiplayerClient({
      onStatus: setMpStatus,
      onMetrics: setMpMetrics,
      onWelcome: (msg) => {
        peersRef.current.clear();
        for (const p of msg.peers) peersRef.current.set(p.id, p);
        setPeers(msg.peers);
        setChat(msg.chat);
        setRules(msg.rules);
        controllerRef.current?.setRules(msg.rules);
        if (msg.entities.length > 0) {
          controllerRef.current?.syncEntities(msg.entities);
        }
        // Spawn existing remote peers in the 3D scene immediately on join
        for (const p of msg.peers) {
          if (p.id !== selfIdRef.current) {
            controllerRef.current?.updatePeer(p);
          }
        }
      },
      onPhysicsSnapshot: (snap) => {
        controllerRef.current?.applyPhysicsSnapshot(snap.entities);
      },
      onPeerJoin: (peer) => {
        peersRef.current.set(peer.id, peer);
        setPeers((prev) => (prev.some((p) => p.id === peer.id) ? prev : [...prev, peer]));
        if (peer.id !== selfIdRef.current) {
          controllerRef.current?.updatePeer(peer);
        }
      },
      onPeerMove: (id, pos, rotY, drvId, editingEntityId) => {
        if (id === selfIdRef.current) return;
        const existing = peersRef.current.get(id);
        const merged: PlayerState = {
          id,
          name: existing?.name || 'Creator',
          color: existing?.color || '#3B82F6',
          position: pos,
          rotationY: rotY,
          drivingEntityId: drvId,
          editingEntityId: editingEntityId ?? existing?.editingEntityId ?? null,
          lastSeen: Date.now(),
        };
        peersRef.current.set(id, merged);
        setPeers((prev) => prev.map((p) => (p.id === id ? merged : p)));
        controllerRef.current?.updatePeer(merged);
      },
      onPeerLeave: (id) => {
        peersRef.current.delete(id);
        setPeers((prev) => prev.filter((p) => p.id !== id));
        controllerRef.current?.removePeer(id);
      },
      onEntitySpawn: (entity, fromId) => {
        if (fromId === selfIdRef.current) return;
        controllerRef.current?.addEntity(entity, false);
      },
      onEntityUpdate: (instanceId, patch, fromId) => {
        if (fromId === selfIdRef.current) return;
        controllerRef.current?.applyRemotePatch(instanceId, patch);
      },
      onEntityClaim: ({ instanceId, claimedBy, claimKind, driverId }) => {
        controllerRef.current?.applyClaimState(instanceId, claimedBy, claimKind, driverId);
        if (claimKind === 'drive' && driverId && driverId !== selfIdRef.current) {
          setDrivingId((prev) => (prev === instanceId ? null : prev));
        }
      },
      onEntityDelete: (instanceId, fromId) => {
        if (fromId === selfIdRef.current) return;
        controllerRef.current?.removeEntity(instanceId);
        setSelectedId((prev) => (prev === instanceId ? null : prev));
      },
      onEntityAction: (instanceId, action, fromId) => {
        if (fromId === selfIdRef.current) return;
        controllerRef.current?.triggerEntityAction(instanceId, action);
      },
      onProjectileSpawn: (projectile) => {
        controllerRef.current?.spawnReplicatedProjectile(projectile);
      },
      onProjectileHit: (hit) => {
        controllerRef.current?.applyProjectileHit(hit);
      },
      onRulesUpdate: (nextRules, fromId) => {
        if (fromId === selfIdRef.current) return;
        setRules(nextRules);
        controllerRef.current?.setRules(nextRules);
      },
      onWorldLoad: (entities, nextRules) => {
        setRules(nextRules);
        controllerRef.current?.setRules(nextRules);
        controllerRef.current?.syncEntities(entities);
        setSelectedId(null);
        setSelectedEntity(null);
        setDrivingId(null);
      },
      onChat: (message) => {
        setChat((prev) => [...prev.slice(-49), message]);
      },
      onError: (code, message, instanceId) => {
        if (code === 'claim_denied' && instanceId) {
          setDrivingId((prev) => {
            if (prev === instanceId) {
              controllerRef.current?.setDrivingEntity(null);
              return null;
            }
            return prev;
          });
        }
        setSpawnError(message);
      },
    });
    mpRef.current = client;
    client.connect(roomId, { id: selfIdRef.current, name: playerName, color: playerColor });

    return () => {
      client.disconnect();
      mpRef.current = null;
    };
  }, [roomId, playerName, playerColor]);

  // Fetch marketplace catalog from server
  const fetchMarketplace = useCallback(async () => {
    setWorldsLoading(true);
    try {
      const res = await fetch('/api/worlds');
      if (res.ok) {
        const data = (await res.json()) as { worlds: MarketplaceWorld[] };
        if (Array.isArray(data.worlds)) {
          setWorlds(data.worlds);
        }
      }
    } catch {
      // fallback already seeded
    } finally {
      setWorldsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (marketOpen) void fetchMarketplace();
  }, [marketOpen, fetchMarketplace]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (appState === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        setAppState('playing');
        return;
      }

      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        if (marketOpen) { setMarketOpen(false); return; }
        if (mpOpen) { setMpOpen(false); return; }
        if (stereoVR) {
          setStereoVR(false);
          controllerRef.current?.setStereoVR(false);
          return;
        }
        if (appState === 'playing') setAppState('paused');
        else if (appState === 'paused') setAppState('playing');
      } else if (e.key.toLowerCase() === 'm' && appState === 'playing') {
        setMuted((prev) => {
          controllerRef.current?.setMuted(!prev);
          return !prev;
        });
      } else if (e.key.toLowerCase() === 'h' && appState === 'playing') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [appState, marketOpen, mpOpen, stereoVR]);

  // ---- Actions ----

  const spawnBlueprint = (bp: EntityBlueprint, label?: string): WorldEntityInstance => {
    const count = controllerRef.current?.getEntitiesSnapshot().length ?? 0;
    // Place newly spawned objects visibly on the open foreground/midground arc
    const slot = count % 6;
    const xOffsets = [0, -7.5, 7.5, -13.5, 13.5, 0];
    const zOffsets = [5.5, 4.5, 4.5, -2.5, -2.5, -9.5];
    const pos: [number, number, number] = [xOffsets[slot], 0, zOffsets[slot]];
    const yaw = slot === 0 ? 0 : 0.32 - (slot % 3) * 0.28;
    const inst = createEntityInstance(bp, pos, [0, yaw, 0], selfIdRef.current);
    controllerRef.current?.addEntity(inst, true);
    mpRef.current?.send({ type: 'entity:spawn', entity: inst });
    refreshSelected(inst.instanceId);
    setTelemetry((prev) => ({
      ...prev,
      selectedId: inst.instanceId,
      selectedName: bp.name,
      selectedHp: Math.round(inst.state.hp),
      selectedMaxHp: Math.round(inst.state.maxHp),
      entityCount: (controllerRef.current?.getEntitiesSnapshot().length ?? prev.entityCount + 1),
    }));
    setSpawnNote(label ?? `Spawned ${bp.name}`);
    setSpawnError(null);
    return inst;
  };

  const stopStream = useCallback((silent = false) => {
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    setSpawning(false);
    if (!silent) {
      setSpawnNote((prev) => (prev && prev.startsWith('Streaming') ? 'Generation stopped.' : prev));
    }
  }, []);

  useEffect(() => {
    return () => {
      if (liveTimerRef.current !== null) window.clearTimeout(liveTimerRef.current);
      streamAbortRef.current?.abort();
    };
  }, []);

  const getNextSpawnPose = (): { pos: [number, number, number]; yaw: number } => {
    const count = controllerRef.current?.getEntitiesSnapshot().length ?? activeSlotCountRef.current;
    const slot = count % 6;
    const xOffsets = [0, -7.5, 7.5, -13.5, 13.5, 0];
    const zOffsets = [5.5, 4.5, 4.5, -2.5, -2.5, -9.5];
    const pos: [number, number, number] = [xOffsets[slot], 0, zOffsets[slot]];
    // Front faces -Z while camera starts on +Z; rotate ~140° so hero front-3/4 faces the viewer
    const yaw = slot === 0 ? Math.PI * 0.78 : Math.PI * 0.78 + (slot % 3 - 1) * 0.35;
    return { pos, yaw };
  };

  const refineEntityWithAI = useCallback(async (instanceId: string, promptText: string, bypassCache = false) => {
    setSpawning(true);
    setSpawnError(null);
    setSpawnNote('Refining with AI...');
    try {
      const res = await fetch('/api/forge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptText, bypassCache }),
      });
      const data = (await res.json()) as { blueprint?: EntityBlueprint; error?: string };
      if (!res.ok || !data.blueprint) {
        setSpawnNote(null);
        setSpawnError(data.error || 'AI refinement failed. Please try again.');
        return;
      }
      writeCachedBlueprint(promptText, data.blueprint);
      controllerRef.current?.upgradeEntityBlueprint(instanceId, data.blueprint);
      mpRef.current?.send({
        type: 'entity:update',
        instanceId,
        patch: { blueprint: data.blueprint },
      });
      refreshSelected(instanceId);
      setSpawnNote(`AI refined ${data.blueprint.name} (${data.blueprint.parts.length} parts)`);
    } catch {
      setSpawnNote(null);
      setSpawnError('AI refinement offline. Check your connection and try again.');
    } finally {
      setSpawning(false);
    }
  }, [refreshSelected]);

  const startStreamForge = useCallback(async (
    rawText: string,
    mode: 'create' | 'modify',
    targetEntity?: WorldEntityInstance | null,
    reuseInstanceId?: string | null,
    overrideDetail?: 'fast' | 'ultra'
  ) => {
    const cleaned = rawText.trim();
    if (cleaned.length < 2) {
      setSpawnError('Describe what you want to build (at least 2 characters).');
      return;
    }

    // Cancel any previous live stream immediately
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }

    const abort = new AbortController();
    streamAbortRef.current = abort;

    const effectiveMode: 'create' | 'modify' = mode === 'modify' && targetEntity ? 'modify' : 'create';
    const currentModel = effectiveMode === 'modify' && targetEntity
      ? serializeEntityPartsForModify(targetEntity.blueprint)
      : undefined;

    setSpawning(true);
    setStreamPartCount(0);
    setSpawnError(null);
    setSpawnNote(effectiveMode === 'modify' && targetEntity ? `Streaming modifications to ${targetEntity.blueprint.name}...` : `Streaming "${cleaned}"...`);

    let activeId: string | null = effectiveMode === 'modify' && targetEntity
      ? targetEntity.instanceId
      : (reuseInstanceId ?? null);
    let createdPlaceholder = false;
    let receivedAnyPart = false;
    let finalBlueprint: EntityBlueprint | null = null;
    let spawnedPose: { pos: [number, number, number]; yaw: number } | null = null;

    const ensureEntity = (bp: EntityBlueprint) => {
      if (effectiveMode === 'modify' && targetEntity) {
        activeId = targetEntity.instanceId;
        return activeId;
      }
      if (activeId) {
        const exists = controllerRef.current?.getEntitiesSnapshot().some((e) => e.instanceId === activeId);
        if (exists) return activeId;
      }
      spawnedPose = getNextSpawnPose();
      const inst = createEntityInstance(bp, spawnedPose.pos, [0, spawnedPose.yaw, 0], selfIdRef.current);
      controllerRef.current?.addEntity(inst, false);
      controllerRef.current?.selectEntity(inst.instanceId);
      activeId = inst.instanceId;
      liveEntityIdRef.current = inst.instanceId;
      createdPlaceholder = true;
      activeSlotCountRef.current += 1;
      refreshSelected(inst.instanceId);
      setTelemetry((prev) => ({
        ...prev,
        selectedId: inst.instanceId,
        selectedName: bp.name,
        selectedHp: Math.round(inst.state.hp),
        selectedMaxHp: Math.round(inst.state.maxHp),
        entityCount: controllerRef.current?.getEntitiesSnapshot().length ?? prev.entityCount + 1,
      }));
      return activeId;
    };

    try {
      const effectiveDetail = overrideDetail ?? detailMode;
      const res = await fetch('/api/forge/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: cleaned, mode: effectiveMode, detail: effectiveDetail, currentModel }),
        signal: abort.signal,
      });

      if (!res.ok) {
        let errMsg = `Generation failed (${res.status}).`;
        try {
          const json = (await res.json()) as { error?: string };
          if (json.error) errMsg = json.error;
        } catch {
          // ignore non-JSON error
        }
        throw new Error(errMsg);
      }

      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      let lastFlushAt = 0;
      let pendingTimer: number | null = null;
      let pendingPart: {
        id: string;
        bp: EntityBlueprint;
        partPos?: [number, number, number];
        partCount: number;
      } | null = null;

      const flushPendingPart = () => {
        if (pendingTimer !== null) {
          window.clearTimeout(pendingTimer);
          pendingTimer = null;
        }
        if (!pendingPart || abort.signal.aborted) {
          pendingPart = null;
          return;
        }
        const p = pendingPart;
        pendingPart = null;
        lastFlushAt = performance.now();
        setStreamPartCount(p.partCount);
        controllerRef.current?.updateStreamingEntity(p.id, p.bp, p.partPos, false);
        setSpawnNote(`Streaming live · ${p.bp.name}`);
      };

      const handleEvent = (eventName: string, dataStr: string) => {
        if (!dataStr) return;
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataStr) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === 'meta') {
          const bp = payload.blueprint as EntityBlueprint | undefined;
          const meta = payload.meta as { name?: string } | undefined;
          if (bp && effectiveMode === 'create') {
            ensureEntity(bp);
          }
          setSpawnNote(`Streaming live · ${meta?.name || cleaned}...`);
        } else if (eventName === 'part') {
          const bp = payload.blueprint as EntityBlueprint | undefined;
          const part = payload.part as { position?: [number, number, number] } | undefined;
          const partCount = typeof payload.partCount === 'number' ? payload.partCount : 0;
          if (!bp) return;
          const id = ensureEntity(bp);
          receivedAnyPart = true;
          finalBlueprint = bp;
          pendingPart = { id, bp, partPos: part?.position, partCount };
          const elapsedSinceFlush = performance.now() - lastFlushAt;
          if (elapsedSinceFlush >= 120 || partCount <= 2) {
            flushPendingPart();
          } else if (pendingTimer === null) {
            pendingTimer = window.setTimeout(flushPendingPart, Math.max(20, 120 - elapsedSinceFlush));
          }
        } else if (eventName === 'done') {
          if (pendingTimer !== null) {
            window.clearTimeout(pendingTimer);
            pendingTimer = null;
          }
          pendingPart = null;
          const bp = payload.blueprint as EntityBlueprint | undefined;
          const partCount = typeof payload.partCount === 'number' ? payload.partCount : (bp?.parts.length ?? 0);
          if (!bp) return;
          const id = ensureEntity(bp);
          receivedAnyPart = true;
          finalBlueprint = bp;
          setStreamPartCount(partCount);
          controllerRef.current?.updateStreamingEntity(id, bp, undefined, true);
          if (effectiveMode === 'create') {
            writeCachedBlueprint(cleaned, bp);
          }
          const latest = controllerRef.current?.getEntitiesSnapshot().find((e) => e.instanceId === id);
          if (latest) {
            if (effectiveMode === 'modify' || !createdPlaceholder) {
              mpRef.current?.send({
                type: 'entity:update',
                instanceId: id,
                patch: { blueprint: bp },
              });
            } else {
              mpRef.current?.send({ type: 'entity:spawn', entity: latest });
            }
          }
          refreshSelected(id);
          setSpawnNote(`${effectiveMode === 'modify' ? 'Updated' : 'Built'} live: ${bp.name} (${partCount} parts)`);
        } else if (eventName === 'error') {
          if (pendingTimer !== null) {
            window.clearTimeout(pendingTimer);
            pendingTimer = null;
          }
          pendingPart = null;
          const message = typeof payload.error === 'string' ? payload.error : 'Generation failed.';
          setSpawnError(message);
          setSpawnNote(null);
          if (createdPlaceholder && !receivedAnyPart && activeId) {
            controllerRef.current?.removeEntity(activeId);
            if (liveEntityIdRef.current === activeId) liveEntityIdRef.current = null;
            setSelectedId(null);
            setSelectedEntity(null);
          }
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        let sepIdx: number;
        while ((sepIdx = sseBuffer.indexOf('\n\n')) >= 0) {
          const rawBlock = sseBuffer.slice(0, sepIdx);
          sseBuffer = sseBuffer.slice(sepIdx + 2);
          const lines = rawBlock.split('\n');
          let evName = 'message';
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length > 0) {
            handleEvent(evName, dataLines.join('\n'));
          }
        }
      }

      if (sseBuffer.trim()) {
        const lines = sseBuffer.split('\n');
        let evName = 'message';
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) evName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (dataLines.length > 0) handleEvent(evName, dataLines.join('\n'));
      }

      if (!abort.signal.aborted && !finalBlueprint && !createdPlaceholder) {
        setSpawnError((prev) => prev ?? 'No parts received from generator. Try another description.');
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError' || abort.signal.aborted) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Streaming connection failed.';
      setSpawnError(message);
      setSpawnNote(null);
      if (createdPlaceholder && !receivedAnyPart && activeId) {
        controllerRef.current?.removeEntity(activeId);
        if (liveEntityIdRef.current === activeId) liveEntityIdRef.current = null;
        setSelectedId(null);
        setSelectedEntity(null);
      }
    } finally {
      if (streamAbortRef.current === abort) {
        streamAbortRef.current = null;
        setSpawning(false);
      }
    }
  }, [detailMode, refreshSelected]);

  const handlePromptChange = (val: string) => {
    setPrompt(val);
    setSpawnError(null);
    if (liveTimerRef.current !== null) {
      window.clearTimeout(liveTimerRef.current);
      liveTimerRef.current = null;
    }

    const trimmed = val.trim();
    if (trimmed.length === 0) {
      // Clearing input releases the live slot so the next prompt spawns a new separate object
      liveEntityIdRef.current = null;
      return;
    }

    if (liveType && trimmed.length >= 6) {
      const effectiveMode: 'create' | 'modify' = forgeMode === 'modify' && selectedEntity ? 'modify' : 'create';
      const target = effectiveMode === 'modify' ? selectedEntity : null;
      const reuse = effectiveMode === 'create' ? liveEntityIdRef.current : null;
      liveTimerRef.current = window.setTimeout(() => {
        liveTimerRef.current = null;
        void startStreamForge(val, effectiveMode, target, reuse);
      }, 950);
    }
  };

  const handleSubmitPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveMode: 'create' | 'modify' = forgeMode === 'modify' && selectedEntity ? 'modify' : 'create';
    const target = effectiveMode === 'modify' ? selectedEntity : null;
    const reuse = effectiveMode === 'create' ? liveEntityIdRef.current : null;
    void startStreamForge(prompt, effectiveMode, target, reuse);
  };

  const handleUpdateRules = (patch: Partial<GameRules>) => {
    setRules((prev) => {
      const next = { ...prev, ...patch };
      controllerRef.current?.setRules(next);
      mpRef.current?.send({ type: 'rules:update', rules: patch });
      return next;
    });
  };

  const handleLoadWorld = (world: MarketplaceWorld) => {
    const ents = world.entities.map((e) =>
      createEntityInstance(e.blueprint, e.position, e.rotation, selfIdRef.current, e.scale)
    );
    setRules(world.rules);
    controllerRef.current?.setRules(world.rules);
    controllerRef.current?.syncEntities(ents);
    controllerRef.current?.resetCamera();
    mpRef.current?.send({ type: 'world:load', entities: ents, rules: world.rules, worldTitle: world.title });
    setSelectedId(null);
    setSelectedEntity(null);
    setDrivingId(null);
    setMarketOpen(false);
    setAppState('playing');
    setSpawnNote(`Loaded world: ${world.title}`);
  };

  const handleBuyAndLoadWorld = async (world: MarketplaceWorld) => {
    if (credits < world.price) return;
    setCredits((c) => c - world.price);
    setOwnedIds((prev) => new Set([...prev, world.id]));
    try {
      await fetch(`/api/worlds/${world.id}/buy`, { method: 'POST' });
    } catch {
      // keep local purchase intact
    }
    handleLoadWorld(world);
  };

  const handlePublishWorld = async (data: {
    title: string;
    description: string;
    category: MarketplaceWorld['category'];
    price: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    const entities = controllerRef.current?.getEntitiesSnapshot() ?? [];
    try {
      const res = await fetch('/api/worlds/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          creator: playerName,
          rules,
          entities,
        }),
      });
      const json = (await res.json()) as { world?: MarketplaceWorld; error?: string };
      if (!res.ok || !json.world) {
        return { ok: false, error: json.error || 'Publish failed.' };
      }
      setWorlds((prev) => [json.world!, ...prev]);
      setOwnedIds((prev) => new Set([...prev, json.world!.id]));
      setCredits((c) => c + 50); // Creator publishing bonus
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error publishing world.' };
    }
  };

  const handleToggleVR = async () => {
    if (stereoVR) {
      setStereoVR(false);
      controllerRef.current?.setStereoVR(false);
      setCameraMode('orbit');
      controllerRef.current?.setCameraMode('orbit');
      return;
    }
    if (nativeVRSupported && controllerRef.current) {
      const started = await controllerRef.current.tryNativeVR();
      if (started) return;
    }
    setStereoVR(true);
    setCameraMode('firstperson');
    controllerRef.current?.setStereoVR(true);
  };

  const handleClearArena = () => {
    stopStream(true);
    liveEntityIdRef.current = null;
    activeSlotCountRef.current = 0;
    setForgeMode('create');
    controllerRef.current?.clearAllEntities();
    controllerRef.current?.resetCamera();
    mpRef.current?.send({ type: 'world:load', entities: [], rules, worldTitle: 'Empty Proving Ground' });
    setSelectedId(null);
    setSelectedEntity(null);
    setDrivingId(null);
    setCameraMode('orbit');
    setSpawnError(null);
    setSpawnNote('Arena cleared. Type anything to build live in 3D.');
    setTelemetry((prev) => ({
      ...prev,
      entityCount: 0,
      selectedId: null,
      selectedName: null,
      selectedHp: 0,
      selectedMaxHp: 0,
      bossHp: 0,
      bossMaxHp: 0,
      bossName: null,
    }));
  };

  const handleResetWorld = () => {
    stopStream(true);
    liveEntityIdRef.current = null;
    activeSlotCountRef.current = 0;
    setForgeMode('create');
    const defRules = { ...DEFAULT_GAME_RULES };
    setRules(defRules);
    controllerRef.current?.setRules(defRules);
    controllerRef.current?.clearAllEntities();
    controllerRef.current?.resetCamera();
    mpRef.current?.send({ type: 'world:load', entities: [], rules: defRules, worldTitle: 'Empty Proving Ground' });
    setSelectedId(null);
    setSelectedEntity(null);
    setDrivingId(null);
    setCameraMode('orbit');
    setVictoryInfo(null);
    setSpawnError(null);
    setSpawnNote(null);
    setTelemetry((prev) => ({
      ...prev,
      entityCount: 0,
      selectedId: null,
      selectedName: null,
      selectedHp: 0,
      selectedMaxHp: 0,
      bossHp: 0,
      bossMaxHp: 0,
      bossName: null,
    }));
    setAppState('playing');
  };

  const handleToggleDrive = () => {
    if (!selectedEntity) return;
    if (drivingId === selectedEntity.instanceId) {
      mpRef.current?.releaseEntity(selectedEntity.instanceId);
      setDrivingId(null);
      controllerRef.current?.setDrivingEntity(null);
      setCameraMode('orbit');
    } else {
      if (drivingId) mpRef.current?.releaseEntity(drivingId);
      mpRef.current?.claimEntity(selectedEntity.instanceId, 'drive');
      setDrivingId(selectedEntity.instanceId);
      controllerRef.current?.setDrivingEntity(selectedEntity.instanceId);
      setCameraMode('chase');
    }
  };

  const handleRunScript = () => {
    if (!selectedEntity) {
      setScriptLogs([{ text: 'Select an object in the 3D viewport first.', isError: true }]);
      return;
    }
    selectedEntity.scriptCode = scriptDraft;
    controllerRef.current?.triggerEntityAction(selectedEntity.instanceId, 'run_script');
    mpRef.current?.send({
      type: 'entity:update',
      instanceId: selectedEntity.instanceId,
      patch: { scriptCode: scriptDraft },
    });
    setScriptLogs((prev) => [...prev.slice(-14), { text: `Applied & executed on ${selectedEntity.blueprint.name}` }]);
  };

  const handleJoinRoom = (nextRoom: string, nextName: string, nextColor: string) => {
    const cleanRoom = nextRoom.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'lobby';
    setRoomId(cleanRoom);
    setPlayerName(nextName);
    setPlayerColor(nextColor);
    const url = new URL(window.location.href);
    url.searchParams.set('room', cleanRoom);
    window.history.replaceState({}, '', url.toString());
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#121418]">
      {/* Dedicated Isolated WebGL Canvas Container */}
      <div
        ref={mountRef}
        data-testid="scene-canvas"
        className="fixed inset-0 w-full h-full"
      />

      {/* Stereo VR Split Divider Overlay */}
      {stereoVR && appState === 'playing' && (
        <div className="fixed inset-0 pointer-events-none z-10 flex items-center justify-center">
          <div className="h-full w-[2px] bg-[#111317]" />
          <div className="fixed top-16 left-1/2 -translate-x-1/2 px-3 py-1 bg-[#15181E]/90 border border-white/15 rounded-md text-xs text-[#F59E0B] pointer-events-auto">
            Stereo VR Preview · Drag to look · WASD move · Esc exit
          </div>
        </div>
      )}

      {/* Projected Multiplayer Peer Name Labels */}
      {appState === 'playing' &&
        telemetry.peerLabels
          .filter((p) => p.visible)
          .map((p) => (
            <div
              key={p.id}
              className="fixed z-10 pointer-events-none -translate-x-1/2 -translate-y-full text-[11px] font-medium px-2 py-0.5 rounded bg-[#121418]/85 border border-white/15 text-white whitespace-nowrap"
              style={{ left: p.x, top: p.y }}
            >
              <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ backgroundColor: p.color }} />
              {p.name}
            </div>
          ))}

      {/* Title Screen */}
      {appState === 'title' && (
        <TitleScreen
          roomId={roomId}
          onStart={() => setAppState('playing')}
          onOpenMarketplace={() => {
            setAppState('playing');
            setMarketOpen(true);
          }}
        />
      )}

      {/* Active Studio / Gameplay HUD */}
      {appState === 'playing' && (
        <div className="fixed inset-0 z-10 pointer-events-none">
          {/* Top-Left Minimal Brand + Live Room Info */}
          <div className="fixed top-4 left-4 flex items-center gap-2.5 px-3 py-2 bg-[#15181E]/88 border border-white/10 rounded-lg pointer-events-auto max-w-[calc(100vw-220px)] overflow-hidden">
            <span className="font-display text-sm font-bold text-white whitespace-nowrap">AetherForge</span>
            <span className="hidden sm:inline text-xs text-[#9BA3B2]" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setMpOpen(true)}
              className="hidden sm:inline text-xs text-[#CBD2DE] hover:text-[#F59E0B] whitespace-nowrap cursor-pointer"
            >
              Room {roomId}
            </button>
            <span className="hidden md:inline text-xs text-[#9BA3B2]" aria-hidden="true">·</span>
            <span
              data-testid="entity-count"
              className="hidden md:inline text-xs text-[#CBD2DE] tabular-nums whitespace-nowrap"
            >
              {telemetry.entityCount} objects
            </span>
          </div>

          {/* Top-Center Boss Health Bar (only when Destroy Boss rule is active and a creature exists) */}
          {rules.winCondition === 'destroy_boss' && telemetry.bossName && telemetry.bossMaxHp > 0 && (
            <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[min(360px,52vw)] px-4 py-2 bg-[#15181E]/90 border border-[#EF4444]/40 rounded-lg">
              <div className="flex justify-between text-[11px] font-semibold text-white mb-1">
                <span>{telemetry.bossName}</span>
                <span className="tabular-nums text-[#FCA5A5]">
                  {telemetry.bossHp}/{telemetry.bossMaxHp}
                </span>
              </div>
              <div className="h-2 bg-[#2B1416] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#EF4444] transition-all duration-150"
                  style={{ width: `${Math.max(0, (telemetry.bossHp / telemetry.bossMaxHp) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Top-Right Compact Utility Controls */}
          <div className="fixed top-4 right-4 flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              aria-label="Open multiplayer"
              title="Multiplayer & Chat"
              onClick={(e) => { e.currentTarget.blur(); setMpOpen(true); }}
              className="inline-flex items-center gap-1.5 h-9 px-3 bg-[#15181E]/88 hover:bg-[#232833] border border-white/10 rounded-lg text-xs text-[#ECEEF2] whitespace-nowrap cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#F59E0B]" />
              <span className="hidden md:inline tabular-nums">{peers.length || 1}</span>
            </button>

            <button
              type="button"
              aria-label="Open marketplace"
              title="World Marketplace"
              onClick={(e) => { e.currentTarget.blur(); setMarketOpen(true); }}
              className="inline-flex items-center gap-1.5 h-9 px-3 bg-[#15181E]/88 hover:bg-[#232833] border border-white/10 rounded-lg text-xs text-[#ECEEF2] whitespace-nowrap cursor-pointer"
            >
              <Store className="w-4 h-4" />
              <span className="hidden md:inline">Marketplace</span>
            </button>

            <button
              type="button"
              aria-label={stereoVR ? 'Exit VR mode' : 'Enter VR mode'}
              title="WebXR / Stereo VR Preview"
              onClick={(e) => { e.currentTarget.blur(); void handleToggleVR(); }}
              className={`inline-flex items-center gap-1.5 h-9 px-3 border rounded-lg text-xs whitespace-nowrap cursor-pointer ${
                stereoVR
                  ? 'bg-[#F59E0B] text-[#111317] border-[#F59E0B] font-semibold'
                  : 'bg-[#15181E]/88 hover:bg-[#232833] text-[#ECEEF2] border-white/10'
              }`}
            >
              <Glasses className="w-4 h-4" />
              <span className="hidden sm:inline">VR</span>
            </button>

            <button
              type="button"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                setMuted((prev) => {
                  controllerRef.current?.setMuted(!prev);
                  return !prev;
                });
              }}
              className="flex items-center justify-center w-9 h-9 bg-[#15181E]/88 hover:bg-[#232833] border border-white/10 rounded-lg text-[#ECEEF2] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-[#FCA5A5]" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              aria-label="Pause simulation"
              title="Pause [Esc]"
              onClick={(e) => { e.currentTarget.blur(); setAppState('paused'); }}
              className="flex items-center justify-center w-9 h-9 bg-[#15181E]/88 hover:bg-[#232833] border border-white/10 rounded-lg text-[#ECEEF2] cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Center Crosshair in First-Person Mode */}
          {cameraMode === 'firstperson' && (
            <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
              <div className="w-4 h-4 border border-[#F59E0B]/85 rounded-full flex items-center justify-center">
                <div className="w-1 h-1 bg-[#F59E0B] rounded-full" />
              </div>
            </div>
          )}

          {/* Live Vehicle Speedometer (only when actively driving!) */}
          {drivingId && (
            <div className="fixed bottom-44 right-5 px-4 py-2.5 bg-[#15181E]/90 border border-white/12 rounded-lg text-right">
              <div className="font-display text-3xl font-bold text-white tabular-nums leading-none" data-testid="speed-readout">
                {telemetry.speedKmh}
              </div>
              <div className="text-[11px] text-[#9BA3B2] mt-0.5">
                KM/H {telemetry.drifting ? '· DRIFT' : ''}
              </div>
              <div className="mt-2 h-1.5 w-24 bg-[#272C37] rounded-full overflow-hidden">
                <div className="h-full bg-[#F59E0B]" style={{ width: `${telemetry.boost}%` }} />
              </div>
            </div>
          )}

          {/* Collapsible Bottom Studio Dock with Docked Quick-Action Bar */}
          <BottomDock
            collapsed={dockCollapsed}
            onToggleCollapse={() => setDockCollapsed((c) => !c)}
            tab={dockTab}
            onTabChange={(nextTab) => {
              setDockTab(nextTab);
              if (nextTab === 'edit' && !gizmoMode) {
                setGizmoMode('translate');
                controllerRef.current?.setGizmoMode('translate');
              } else if (nextTab !== 'edit' && gizmoMode) {
                setGizmoMode(null);
                controllerRef.current?.setGizmoMode(null);
              }
            }}
            prompt={prompt}
            onPromptChange={handlePromptChange}
            liveType={liveType}
            onToggleLiveType={() => setLiveType((v) => !v)}
            detailMode={detailMode}
            onToggleDetailMode={() => setDetailMode((d) => (d === 'ultra' ? 'fast' : 'ultra'))}
            forgeMode={forgeMode}
            onForgeModeChange={(nextMode) => {
              setForgeMode(nextMode);
              if (nextMode === 'create') liveEntityIdRef.current = null;
            }}
            spawning={spawning}
            streamPartCount={streamPartCount}
            spawnError={spawnError}
            spawnNote={spawnNote}
            onSubmitPrompt={handleSubmitPrompt}
            onStopStream={() => stopStream(false)}
            onClearArena={handleClearArena}
            quickActionBar={selectedEntity ? (
              <div
                data-testid="quick-action-bar"
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#15181E]/94 border border-white/14 rounded-lg shadow-xl max-w-[95vw] overflow-x-auto"
              >
                <span className="text-xs font-semibold text-white whitespace-nowrap px-1.5 max-w-[150px] truncate">
                  {selectedEntity.blueprint.name}
                </span>
                <span className="text-[11px] text-[#9BA3B2] tabular-nums whitespace-nowrap pr-1">
                  {telemetry.selectedHp}/{telemetry.selectedMaxHp}
                </span>
                <div className="h-4 w-px bg-white/12 shrink-0" />
                {selectedEntity.blueprint.physics.isDrivable && (
                  <button
                    type="button"
                    onClick={handleToggleDrive}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                      drivingId === selectedEntity.instanceId
                        ? 'bg-[#EF4444] text-white'
                        : 'bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317]'
                    }`}
                  >
                    <Car className="w-3.5 h-3.5" />
                    {drivingId === selectedEntity.instanceId ? 'Exit [E]' : 'Drive [E]'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    controllerRef.current?.triggerEntityAction(selectedEntity.instanceId, 'toggle_active');
                    mpRef.current?.send({ type: 'entity:action', instanceId: selectedEntity.instanceId, action: 'toggle_active' });
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#E5E9F0] bg-[#1E222B] hover:bg-[#2A303D] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {selectedEntity.state.active ? <Square className="w-3 h-3 text-[#F59E0B]" /> : <Play className="w-3 h-3 text-[#34D399]" />}
                  {selectedEntity.state.active ? 'Pause' : 'Operate'}
                </button>
                <button
                  type="button"
                  onClick={() => controllerRef.current?.firePlayerPlasma()}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#FBBF24] bg-[#1E222B] hover:bg-[#2A303D] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Crosshair className="w-3 h-3" /> Fire [F]
                </button>
                <button
                  type="button"
                  disabled={spawning}
                  onClick={() =>
                    void startStreamForge(
                      `Upgrade "${selectedEntity.blueprint.prompt || selectedEntity.blueprint.name}" with ultra-detailed sculpted tubes, lathe barrels, bevels, suspension, trim, and tight attached alignment.`,
                      'modify',
                      selectedEntity,
                      null,
                      'ultra'
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#7DD3FC] bg-[#1E222B] hover:bg-[#2A303D] border border-[#38BDF8]/35 rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-3 h-3" /> {spawning ? 'CAD...' : 'Ultra Polish'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const dup = createEntityInstance(
                      selectedEntity.blueprint,
                      [selectedEntity.position[0] + 3.2, selectedEntity.position[1], selectedEntity.position[2] + 1.5],
                      selectedEntity.rotation,
                      selfIdRef.current,
                      selectedEntity.scale
                    );
                    controllerRef.current?.addEntity(dup, true);
                    mpRef.current?.send({ type: 'entity:spawn', entity: dup });
                    refreshSelected(dup.instanceId);
                  }}
                  aria-label="Duplicate selected"
                  title="Duplicate"
                  className="p-1 text-[#CBD2DE] hover:text-white bg-[#1E222B] hover:bg-[#2A303D] rounded-md shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    controllerRef.current?.removeEntity(selectedEntity.instanceId);
                    mpRef.current?.send({ type: 'entity:delete', instanceId: selectedEntity.instanceId });
                    setSelectedId(null);
                    setSelectedEntity(null);
                    if (drivingId === selectedEntity.instanceId) {
                      setDrivingId(null);
                      setCameraMode('orbit');
                    }
                  }}
                  aria-label="Delete selected"
                  title="Delete"
                  className="p-1 text-[#FCA5A5] bg-[#450A0A]/70 hover:bg-[#7F1D1D] rounded-md shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : undefined}
            selectedEntity={selectedEntity}
            telemetry={telemetry}
            gizmoMode={gizmoMode}
            onGizmoChange={(m) => {
              setGizmoMode(m);
              controllerRef.current?.setGizmoMode(m);
            }}
            onScaleSelected={(s) => {
              if (!selectedEntity) return;
              selectedEntity.scale = s;
              controllerRef.current?.applyRemotePatch(selectedEntity.instanceId, { scale: s });
              mpRef.current?.send({
                type: 'entity:update',
                instanceId: selectedEntity.instanceId,
                patch: { scale: s },
              });
              setSelectedEntity({ ...selectedEntity });
            }}
            onDuplicateSelected={() => {
              if (!selectedEntity) return;
              const dup = createEntityInstance(
                selectedEntity.blueprint,
                [selectedEntity.position[0] + 3.2, selectedEntity.position[1], selectedEntity.position[2] + 1.5],
                selectedEntity.rotation,
                selfIdRef.current,
                selectedEntity.scale
              );
              controllerRef.current?.addEntity(dup, true);
              mpRef.current?.send({ type: 'entity:spawn', entity: dup });
              refreshSelected(dup.instanceId);
            }}
            onGroundSelected={() => {
              if (!selectedEntity) return;
              const nextPos: [number, number, number] = [selectedEntity.position[0], 0, selectedEntity.position[2]];
              controllerRef.current?.applyRemotePatch(selectedEntity.instanceId, { position: nextPos });
              mpRef.current?.send({
                type: 'entity:update',
                instanceId: selectedEntity.instanceId,
                patch: { position: nextPos },
              });
              setSelectedEntity({ ...selectedEntity, position: nextPos });
            }}
            onDeleteSelected={() => {
              if (!selectedEntity) return;
              controllerRef.current?.removeEntity(selectedEntity.instanceId);
              mpRef.current?.send({ type: 'entity:delete', instanceId: selectedEntity.instanceId });
              setSelectedId(null);
              setSelectedEntity(null);
            }}
            onUpgradeSelectedAI={() => {
              if (!selectedEntity) return;
              void refineEntityWithAI(selectedEntity.instanceId, selectedEntity.blueprint.prompt || selectedEntity.blueprint.name, true);
            }}
            cameraMode={cameraMode}
            onCameraModeChange={(m) => {
              setCameraMode(m);
              controllerRef.current?.setCameraMode(m);
            }}
            isDriving={Boolean(selectedEntity && drivingId === selectedEntity.instanceId)}
            onToggleDrive={handleToggleDrive}
            onEntityAction={(action) => {
              if (!selectedEntity) return;
              controllerRef.current?.triggerEntityAction(selectedEntity.instanceId, action);
              mpRef.current?.send({ type: 'entity:action', instanceId: selectedEntity.instanceId, action });
            }}
            onFirePlasma={() => controllerRef.current?.firePlayerPlasma()}
            scriptDraft={scriptDraft}
            onScriptDraftChange={setScriptDraft}
            onRunScript={handleRunScript}
            scriptLogs={scriptLogs}
            rules={rules}
            onUpdateRules={handleUpdateRules}
            onResetWorld={handleResetWorld}
          />
        </div>
      )}

      {/* Marketplace Modal */}
      {marketOpen && (
        <MarketplaceModal
          worlds={worlds}
          ownedIds={ownedIds}
          credits={credits}
          loading={worldsLoading}
          onClose={() => setMarketOpen(false)}
          onBuyAndLoad={handleBuyAndLoadWorld}
          onLoadOwned={handleLoadWorld}
          onPublish={handlePublishWorld}
        />
      )}

      {/* Multiplayer Modal */}
      {mpOpen && (
        <MultiplayerModal
          roomId={roomId}
          status={mpStatus}
          metrics={mpMetrics}
          playerName={playerName}
          playerColor={playerColor}
          peers={peers}
          chat={chat}
          onClose={() => setMpOpen(false)}
          onJoinRoom={handleJoinRoom}
          onSendChat={(text) => mpRef.current?.send({ type: 'chat', text })}
        />
      )}

      {/* Pause Modal */}
      {appState === 'paused' && (
        <div role="dialog" aria-modal="true" aria-label="Paused" className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-sm bg-[#16191F] border border-white/12 rounded-xl p-6 text-center space-y-5 shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-[#101318] rounded-lg">
                <div className="text-[#9BA3B2]">Objects</div>
                <div className="font-display text-xl font-bold text-white tabular-nums mt-0.5">{telemetry.entityCount}</div>
              </div>
              <div className="p-3 bg-[#101318] rounded-lg">
                <div className="text-[#9BA3B2]">Score</div>
                <div className="font-display text-xl font-bold text-[#F59E0B] tabular-nums mt-0.5">{telemetry.score}</div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setAppState('playing')}
                className="inline-flex items-center justify-center gap-2 w-full py-2.5 bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317] text-sm font-semibold rounded-lg cursor-pointer"
              >
                <Play className="w-4 h-4" /> Resume
              </button>
              <button
                type="button"
                onClick={handleResetWorld}
                className="inline-flex items-center justify-center gap-2 w-full py-2.5 bg-[#252A34] hover:bg-[#323947] text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Clear Arena
              </button>
              <button
                type="button"
                onClick={() => setAppState('title')}
                className="w-full py-2 text-xs text-[#9BA3B2] hover:text-white cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Objective Complete Modal */}
      {appState === 'gameover' && (
        <div role="dialog" aria-modal="true" aria-label="Objective Complete" className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65">
          <div className="w-full max-w-sm bg-[#16191F] border border-[#F59E0B]/40 rounded-xl p-6 text-center space-y-5 shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">Objective Complete</h2>
            <p className="text-sm text-[#CBD2DE]">{victoryInfo?.reason ?? 'World objective cleared.'}</p>
            <div className="p-4 bg-[#101318] rounded-lg">
              <div className="text-xs text-[#9BA3B2]">Final Score</div>
              <div className="font-display text-3xl font-bold text-[#F59E0B] tabular-nums mt-0.5">
                {victoryInfo?.score ?? telemetry.score}
              </div>
            </div>
            <button
              type="button"
              data-start="true"
              onClick={handleResetWorld}
              className="w-full py-2.5 bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317] text-sm font-semibold rounded-lg cursor-pointer"
            >
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
