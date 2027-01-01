import React, { useCallback, useEffect, useRef, useState } from 'react';
import {Users,Store,Glasses,Volume2,VolumeX,Pause,Play,RotateCcw,Layers3,ChevronDown,Box,Menu,SlidersHorizontal,Trash2,MousePointer2,Move,Rotate3d,Scaling,Scan,Undo2,Redo2,ChevronRight,ArrowUpLeft,X,Pencil,Sparkles,Lightbulb,ListChecks,ArrowUp} from 'lucide-react';
import {compileScene,auditScene} from './engine/intent';
import {layout} from './engine/assembly';
import {HERO,EXAMPLES,saveStudio,loadStudio,generateRemote,type Snapshot,type Report} from './engine/studio';
import {inspectFrame,type FrameCheck} from './engine/frameReview';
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

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<AetherSceneController | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const selfIdRef = useRef<string>(`p_${Math.random().toString(36).slice(2, 9)}`);

  const [appState, setAppState] = useState<AppState>(() => ('playing'));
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
  const [dockCollapsed, setDockCollapsed] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('edit');
  const [marketOpen, setMarketOpen] = useState(false);
  const [mpOpen, setMpOpen] = useState(false);

  // AI Live Streaming Prompting
  const [prompt, setPrompt] = useState('');
  const [spawning, setSpawning] = useState(false);
  const [streamPartCount, setStreamPartCount] = useState(0);
  const [spawnError, setSpawnError] = useState<string | null>(null);
  const [spawnNote, setSpawnNote] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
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

  const [mode,setMode]=useState<'scene'|'add'|'edit'>('scene');
  const [panel,setPanel]=useState<'review'|'ideas'|'more'|'objects'|null>(null);
  const [play,setPlay]=useState(false);
  const [remote,setRemote]=useState(false);
  const [canUseAI,setCanUseAI]=useState(false);
  const [report,setReport]=useState<Report|null>(null);
  const [frame,setFrame]=useState<FrameCheck|null>(null);
  const [saved,setSaved]=useState(false);
  const [inRoom,setInRoom]=useState(()=>new URLSearchParams(location.search).has('room'));
  const past=useRef<Snapshot[]>([]);
  const future=useRef<Snapshot[]>([]);
  const promptRef=useRef<HTMLInputElement>(null);
  const lastReview=useRef(0);
  function capture(): Snapshot {
    return structuredClone({entities:controllerRef.current?.getEntitiesSnapshot()??[],rules,selected:selectedId});
  }
  function remember() {
    if(inRoom) return;
    past.current=[...past.current.slice(-11),capture()]; future.current=[];
  }
  function restore(state:Snapshot) {
    const c=controllerRef.current!;
    c.clearAllEntities(); c.setRules(state.rules);setRules(state.rules);
    c.syncEntities(state.entities);
    c.setCameraMode('orbit');setCameraMode('orbit');setDrivingId(null);
    c.selectEntity(state.selected);refreshSelected(state.selected);
    c.frameEntities(state.entities.map(e=>e.instanceId),true);
    setReport(null);setFrame(null);setSpawnError(null);setSpawnNote(null);
    setPlay(false);setMode('scene');setPanel(null);
  }
  function travel(undo=true) {
    if(inRoom || spawning) return;
    const state=(undo?past:future).current.pop();
    if(!state) return;
    (undo?future:past).current.push(capture());restore(state);
  }
  function review(result:Report) {
    const ticket=++lastReview.current;
    setReport(result);setFrame(null);
    if(!result.ids.length) return;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(ticket!==lastReview.current || !controllerRef.current) return;
      try { setFrame(inspectFrame(controllerRef.current,result.ids)); }
      catch { setFrame(null); }
    }));
  }
  function stopStream(silent=false) {
    streamAbortRef.current?.abort();streamAbortRef.current=null;setSpawning(false);
    if(!silent) setSpawnNote('Generation cancelled');
  }
  async function build(raw:string,initial=false) {
    const c=controllerRef.current;
    const text=raw.trim();
    if(!c || !text || spawning) return;
    const action=initial?'scene':inRoom && mode==='scene'?'add':mode;
    const entities=c.getEntitiesSnapshot();
    const target=action==='edit'?entities.find(e=>e.instanceId===selectedId):undefined;
    if(action==='edit'&&!target){setSpawnError('Select an object to edit.');return;}
    const limit=action==='edit'?1:Math.min(12,rules.maxEntities-(action==='add'?entities.length:0));
    if(limit<1){setSpawnError('World full. Remove an object first.');return;}
    setSpawnError(null);setSpawnNote(null);setPanel(null);
    const start=performance.now();
    const cloud=!initial && remote;
    const abort=new AbortController();
    streamAbortRef.current=abort;
    try {
      const options={maxEntities:limit,target:target?.blueprint,origin:target?.position,yaw:target?.rotation[1],
        obstacles:action==='add'?entities:undefined};
      const plan=compileScene(text,options);
      let {items,audit}=plan;
      if(cloud){
        setSpawning(true);setStreamPartCount(0);
        const bp=await generateRemote(text,target?.blueprint,abort.signal,setStreamPartCount);
        if(abort.signal.aborted) return;
        items=[{blueprint:bp,scale:bp.scale,rotation:target?.rotation??[0,Math.PI*.78,0],position:target?.position??[0,0,0]}];
        if(action==='add') layout([{items}],options);
        audit=auditScene(text,items,{target:target?.blueprint,rules:plan.rules});
      }
      const changingRules=Object.keys(plan.rules).length>0;
      const base={prompt:text,source:cloud?'Gemini' as const:'Local' as const,audit};
      if(!items.length && !changingRules) {
        setSpawnError('No matching local build. Try an example or a different description.');
        review({...base,ids:[],ms:performance.now()-start});
        setPanel('review');return;
      }
      if(!initial) remember();
      if(changingRules) handleUpdateRules(plan.rules);
      if(action==='scene' && items.length) c.clearAllEntities();
      const ids:string[]=[];
      for(const item of items){
        if(target){
          c.upgradeEntityBlueprint(target.instanceId,item.blueprint);
          mpRef.current?.send({type:'entity:update',instanceId:target.instanceId,patch:{blueprint:item.blueprint,scale:item.scale}});
          ids.push(target.instanceId);
        }else{
          const inst=createEntityInstance(item.blueprint,item.position,item.rotation,selfIdRef.current,item.scale);
          c.addEntity(inst,false);ids.push(inst.instanceId);
          mpRef.current?.send({type:'entity:spawn',entity:inst});
        }
      }
      if(ids.length){
        c.setDrivingEntity(null);setDrivingId(null);c.setCameraMode('orbit');setCameraMode('orbit');
        c.selectEntity(ids[0]);refreshSelected(ids[0]);c.frameEntities(ids,true);
      }
      review({...base,ids,ms:performance.now()-start});
      if(!initial){setPrompt('');promptRef.current?.blur();}
    } catch(err){
      if(!abort.signal.aborted) setSpawnError(err instanceof Error?err.message:'Could not build this request.');
    } finally {
      if(streamAbortRef.current===abort){streamAbortRef.current=null;setSpawning(false);}
    }
  }

  function toggle(p: typeof panel) { setPanel(v=>v===p?null:p); }
  function gizmo(m:GizmoMode|null){setGizmoMode(m);controllerRef.current?.setGizmoMode(m);setPanel(null);}
  function openTools(tab:DockTab){setPanel(null);setDockCollapsed(false);setDockTab(tab);}
  function setPlaying(v:boolean){
    setPlay(v);setPanel(null);setDockCollapsed(true);gizmo(null);
    const c=controllerRef.current;
    if(v&&selectedEntity?.blueprint.physics.isDrivable&&!drivingId) handleToggleDrive();
    else if(v&&!drivingId){c?.setCameraMode('firstperson');setCameraMode('firstperson');}
    if(!v){if(drivingId) c?.setDrivingEntity(null);c?.setCameraMode('orbit');setCameraMode('orbit');if(selectedId)c?.frameEntity(selectedId);}
  }
  function tool(name:string,Icon:typeof Move,action:()=>void,active=false,disabled=false){
    return <button aria-label={name} title={name} onClick={action} className={active?'active':''} disabled={disabled}><Icon/></button>
  }
  useEffect(()=>{
    if(inRoom||spawning)return;
    const timer=setTimeout(()=>setSaved(saveStudio(capture())),320);
    return ()=>clearTimeout(timer);
  },[inRoom,spawning,rules,selectedEntity,report,telemetry.entityCount]);

  useEffect(()=>{document.body.dataset.state=appState;controllerRef.current?.setAppState(appState)},[appState]);
  // Helper to sync selectedEntity snapshot
  const refreshSelected = useCallback((id: string | null) => {
    setSelectedId(id);
    if(!id)setMode(m=>m==="edit"?"add":m);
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
    controller.setAppState('playing');
    controller.setGizmoMode(null);

    if(!inRoom){
      const draft=loadStudio();
      if(draft) restore(draft);
      else void build(HERO,true);
    }
    void fetch('/api/health').then(r=>r.json()).then(v=>setCanUseAI(v.aiAvailable===true)).catch(()=>{});
    checkWebXRSupport().then((ok) => setNativeVRSupported(ok)).catch(() => {});

    return () => {
      streamAbortRef.current?.abort(); controller.dispose();
      controllerRef.current = null;
    };
  }, [refreshSelected]);

  // Connect real WebSocket multiplayer client
  useEffect(() => {
    if(!inRoom) return;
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
        controllerRef.current?.clearAllEntities(); refreshSelected(null); setReport(null);
        if (msg.entities.length > 0) {
          controllerRef.current?.syncEntities(msg.entities);controllerRef.current?.frameEntities(msg.entities.map(e=>e.instanceId),true);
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
  }, [roomId, playerName, playerColor,inRoom]);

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

      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(!e.shiftKey);return;}
      if(e.key==='Escape'&&panel){setPanel(null);return;}
      if(e.key==='Escape'&&play){setPlaying(false);return;}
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
  });

  // ---- Actions ----

  const handleUpdateRules = (patch: Partial<GameRules>) => {
    setRules((prev) => {
      const next = { ...prev, ...patch };
      controllerRef.current?.setRules(next);
      mpRef.current?.send({ type: 'rules:update', rules: patch });
      return next;
    });
  };

  const handleLoadWorld = (world: MarketplaceWorld) => {
    remember();stopStream(true);setReport(null);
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
    setMode('scene');setReport(null);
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
    setMode('scene');setReport(null);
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
    controllerRef.current?.applyRemotePatch(selectedEntity.instanceId,{scriptCode:scriptDraft});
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
    stopStream(true);setInRoom(true);setMpOpen(false);setMode('add');setRoomId(cleanRoom);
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

      {appState==='playing' && <div className="studio">
        <header>
          <div className="brand"><svg viewBox="0 0 36 36" width="34" height="34" fill="currentColor" aria-hidden><path d="M1 30 16 4h8L9 30zm12 0L25 9l10 17-7 4-4-8-4 8z"/></svg>Dreamlab</div>
          <button className="project" onClick={()=>toggle('objects')}><Layers3 size={16}/><span>{inRoom?roomId:'Freight Yard'}</span><ChevronDown size={14}/></button>
          <div className="modes">
            <button className={!play?'active':''} onClick={()=>setPlaying(false)}><Box/>Build</button>
            <button className={play?'active':''} onClick={()=>setPlaying(true)}><Play fill="currentColor"/>Play</button>
          </div>
          <div className="right">
            <small className="save">{inRoom?mpStatus:saved?'Saved locally':'Local scene'}</small>
            <button title="Multiplayer rooms" aria-label="Multiplayer rooms" onClick={()=>setMpOpen(true)}><Users/><span>Rooms</span></button>
            <button title="Scene menu" aria-label="Scene menu" onClick={()=>toggle('more')}><Menu/></button>
          </div>
        </header>
        {panel==='more' && <aside className="fly menu">
          <button onClick={()=>{setPanel(null);setMarketOpen(true)}}><Store/>World library</button>
          <button onClick={()=>{setPanel(null);setMpOpen(true)}}><Users/>Multiplayer rooms</button>
          {inRoom&&<button onClick={()=>{location.search=''}}>Return to local scene</button>}
          <button onClick={()=>{setMuted(!muted);controllerRef.current?.setMuted(!muted)}}>{muted?<VolumeX/>:<Volume2/>}{muted?'Unmute':'Mute'} sound</button>
          <button onClick={()=>{setPanel(null);void handleToggleVR()}}><Glasses/>{nativeVRSupported?'Enter VR':'Stereo view'}</button>
          <button onClick={()=>{setPanel(null);setAppState('paused')}}><Pause/>Pause</button>
          <button onClick={()=>{setPanel(null);openTools('rules')}}><SlidersHorizontal/>World settings</button>
          {!inRoom&&<button onClick={()=>{remember();handleClearArena();setPanel(null);setReport(null)}}><Trash2/>Clear scene</button>}
        </aside>}
        {panel==='objects' && <aside className="fly objects">
          <strong>Scene objects · {telemetry.entityCount}</strong>
          {controllerRef.current?.getEntitiesSnapshot().map(e=><button key={e.instanceId} className={selectedId===e.instanceId?'active':''} onClick={()=>{controllerRef.current?.selectEntity(e.instanceId);controllerRef.current?.frameEntity(e.instanceId);setPanel(null)}}><Box/>{e.blueprint.name}</button>)}
          <button onClick={()=>{setPanel(null);setMarketOpen(true)}}><Store/>Browse worlds</button>
        </aside>}
        {!play && <nav>
          {tool('Select',MousePointer2,()=>gizmo(null),!gizmoMode)}
          {tool('Move',Move,()=>gizmo('translate'),gizmoMode==='translate',!selectedId)}
          {tool('Rotate',Rotate3d,()=>gizmo('rotate'),gizmoMode==='rotate',!selectedId)}
          {tool('Scale',Scaling,()=>gizmo('scale'),gizmoMode==='scale',!selectedId)}
          <hr/>
          {tool('Frame scene',Scan,()=>controllerRef.current?.frameEntities(controllerRef.current.getEntitiesSnapshot().map(e=>e.instanceId)))}
          {tool('Inspector',SlidersHorizontal,()=>openTools('edit'),!dockCollapsed)}
          {!inRoom&&<><hr/>{tool('Undo',Undo2,()=>travel(),false,!past.current.length||spawning)}{tool('Redo',Redo2,()=>travel(false),false,!future.current.length||spawning)}</>}
        </nav>}
        {play && <div className="playbar">
          <b>{Math.round(telemetry.speedKmh)} km/h</b>
          {selectedEntity?.blueprint.physics.isDrivable&&<button onClick={handleToggleDrive}>{drivingId?'Exit vehicle':'Drive'} · E</button>}
          <button onClick={()=>controllerRef.current?.firePlayerPlasma()}>Fire · F</button>
          <span>WASD move · Shift boost</span>
          <button onClick={()=>setPlaying(false)}>Exit play</button>
        </div>}
        {telemetry.bossName&&rules.winCondition==='destroy_boss'&&<div className="boss">{telemetry.bossName} · {telemetry.bossHp}/{telemetry.bossMaxHp} HP</div>}
        {!play && dockCollapsed && <>
          {selectedEntity&&<div className="identity"><small>{selectedEntity.blueprint.category} / {String(telemetry.entityCount).padStart(2,'0')}</small>
            <button onClick={()=>openTools('edit')}>{selectedEntity.blueprint.name}<ChevronRight/></button>
            <span>{selectedEntity.blueprint.parts.length} parts</span></div>}
          <div className="promptArea">
          {panel==='ideas'&&<section className="fly ideas"><strong>Try a scene</strong>
            {EXAMPLES.map(x=><button key={x} onClick={()=>{setMode(inRoom?'add':'scene');setPrompt(x);setPanel(null);promptRef.current?.focus()}}><ArrowUpLeft/>{x}</button>)}</section>}
          {panel==='review' && report && <section className="fly review">
            <div className="row"><strong>Build review</strong><button aria-label="Close review" onClick={()=>setPanel(null)}><X/></button></div>
            <button className="repeat" onClick={()=>{setPrompt(report.prompt);setPanel(null);promptRef.current?.focus()}}>{report.prompt}<Pencil/></button>
            <p>{report.source} · {report.ms.toFixed(1)} ms to assemble · {report.audit.matched}/{report.audit.total} checks matched</p>
            {!!report.ids.length && <p>{frame?frame.visible+' of '+frame.total+' visible in the depth pass · '+(frame.coverage*100).toFixed(1)+'% frame coverage'+(frame.clipped.length?' · edge clipping':''):'Frame check pending or unavailable'}</p>}
            {report.audit.checks.map((v,i)=><div className={'check '+v.status} key={i}><b>{v.status==='matched'?'✓':'!'} {v.phrase}</b><span>{v.evidence}</span></div>)}
            <p>Checks use geometry, materials and visibility. Visual resemblance still needs your eye.</p>
          </section>}
          {(spawnError||spawnNote)&&<button className="notice" role="status" onClick={()=>{setSpawnError(null);setSpawnNote(null)}}>{spawnError||spawnNote} <X/></button>}
          <form className="compose" onSubmit={e=>{e.preventDefault();void build(prompt)}}>
            <div className="row input"><Sparkles/><input data-testid="prompt" ref={promptRef} maxLength={360} value={prompt}
              aria-label="Describe your build" onChange={e=>{setPrompt(e.target.value);setSpawnError(null);setSpawnNote(null)}}
              placeholder={mode==='edit'?'What should change? Try “make it blue”':mode==='add'?'Describe what to add to this scene…':'Describe a scene or object to build…'}/>
            </div>
            <div className="row actions">
              <select aria-label="Build mode" value={inRoom&&mode==='scene'?'add':mode} onChange={e=>setMode(e.target.value as typeof mode)}>
                {!inRoom&&<option value="scene">New scene</option>}<option value="add">Add object</option><option disabled={!selectedId} value="edit">Edit selected</option>
              </select>
              <button type="button" aria-label="Examples" title="Examples" onClick={()=>toggle('ideas')}><Lightbulb/><span>Examples</span></button>
              {canUseAI&&<button type="button" aria-label="Switch generator" onClick={()=>setRemote(!remote)}>{remote?'Gemini':'Local'}</button>}
              {report&&<button aria-label="Build review" type="button" className={'audit '+(report.audit.complete&&(!frame||frame.total===frame.visible&&!frame.clipped.length)?'ok':'')} onClick={()=>toggle('review')}><ListChecks/>{report.audit.matched}/{report.audit.total}<span>checks</span></button>}
              {spawning?<button type="button" className="cta" onClick={()=>stopStream()}>Stop · {streamPartCount}</button>:<button type="submit" className="cta" disabled={!prompt.trim()}>{mode==='edit'?'Apply':'Generate'}<ArrowUp/></button>}
            </div>
          </form>
          </div></>}
        {!play && !dockCollapsed && 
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
            spawning={spawning}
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
              remember();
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
              remember();setReport(null);
              if (!selectedEntity) return;
              controllerRef.current?.removeEntity(selectedEntity.instanceId);
              mpRef.current?.send({ type: 'entity:delete', instanceId: selectedEntity.instanceId });
              setSelectedId(null);
              setSelectedEntity(null);
            }}
            onUpgradeSelectedAI={undefined}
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
            onResetWorld={()=>{remember();handleResetWorld();setDockCollapsed(true)}}
          />}
        </div>}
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
