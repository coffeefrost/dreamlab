import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_GAME_RULES,
  type ChatMessage,
  type ClientToServerMessage,
  type EntityBlueprint,
  type GameRules,
  type MarketplaceWorld,
  type ServerToClientMessage,
  type WorldEntityInstance,
} from './src/shared/types.ts';
import { createSeedMarketplaceWorlds } from './src/engine/marketplaceSeed.ts';
import { AuthoritativeRoom } from './src/server/roomSimulation.ts';
import { sanitizeRoomId, sanitizeVehicleInput } from './src/engine/netProtocol.ts';
import { parseNdjsonLine, StreamingBlueprintBuilder } from './src/shared/ndjsonForge.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Gemini API client (server-side only!)
const apiKey = process.env.GEMINI_API_KEY?.trim();
const ai = apiKey && apiKey !== 'MY_GEMINI_API_KEY' ? new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
}): null;
const modelOverride = process.env.GEMINI_MODEL?.trim();

// Safe server-side marketplace persistence inside confined .data dir
const DATA_DIR = path.resolve(process.cwd(), '.data');
const WORLDS_FILE = path.resolve(DATA_DIR, 'marketplace.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadMarketplace(): MarketplaceWorld[] {
  ensureDataDir();
  if (!WORLDS_FILE.startsWith(DATA_DIR + path.sep)) {
    return createSeedMarketplaceWorlds();
  }
  try {
    if (fs.existsSync(WORLDS_FILE)) {
      const raw = fs.readFileSync(WORLDS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as MarketplaceWorld[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore corrupt cache and restore seed
  }
  const seed = createSeedMarketplaceWorlds();
  try {
    fs.writeFileSync(WORLDS_FILE, JSON.stringify(seed, null, 2), 'utf-8');
  } catch {
    // ignore write failures in read-only environments
  }
  return seed;
}

function saveMarketplace(worlds: MarketplaceWorld[]) {
  ensureDataDir();
  if (!WORLDS_FILE.startsWith(DATA_DIR + path.sep)) return;
  try {
    fs.writeFileSync(WORLDS_FILE, JSON.stringify(worlds.slice(0, 60), null, 2), 'utf-8');
  } catch {
    // ignore write failures
  }
}

let marketplaceWorlds: MarketplaceWorld[] = loadMarketplace();

// JSON Schema for Gemini prompt -> articulated 3D EntityBlueprint compilation
const BLUEPRINT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Concise display name of the 3D asset (2-4 words)' },
    category: {
      type: 'string',
      enum: ['vehicle', 'machine', 'creature', 'structure', 'prop', 'weapon', 'custom'],
    },
    description: { type: 'string', description: 'One-sentence description of the asset and its animated behavior' },
    scale: { type: 'number', description: 'Uniform scale multiplier (usually 0.8 to 1.4)' },
    maxHp: { type: 'number', description: 'Hit points between 60 and 600' },
    controlsHint: { type: 'string', description: 'Short plain-English hint for interacting with this asset' },
    materialPalette: {
      type: 'array',
      description: '3 to 6 distinct PBR materials with realistic metalness/roughness contrast',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          color: { type: 'string', description: 'Hex color like #E2E4E9' },
          metalness: { type: 'number', description: '0.0 to 0.95' },
          roughness: { type: 'number', description: '0.08 to 0.92' },
          emissive: { type: 'string', description: 'Optional hex color for glowing elements' },
          emissiveIntensity: { type: 'number', description: 'Optional 0.5 to 2.5' },
          clearcoat: { type: 'number', description: '0 to 1 for glossy car paint or glass' },
          opacity: { type: 'number', description: '0.35 to 1.0' },
          textureType: {
            type: 'string',
            enum: ['brushed_metal', 'painted', 'concrete', 'carbon', 'rubber', 'glass', 'chitin', 'wood', 'ceramic', 'hazard', 'screen', 'energy'],
          },
        },
        required: ['name', 'color', 'metalness', 'roughness', 'textureType'],
      },
    },
    parts: {
      type: 'array',
      description: '8 to 20 distinct 3D parts forming a detailed, recognizable silhouette resting on y >= 0 with front facing -Z',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          shape: {
            type: 'string',
            enum: ['box', 'cylinder', 'sphere', 'cone', 'torus', 'capsule', 'wedge', 'extrude_bevel', 'lathe_dome', 'lathe_bell', 'ring', 'car_chassis', 'car_canopy', 'armor_plate', 'mech_leg_seg', 'wing_airfoil', 'tire', 'wheel_spoke', 'wing_swept', 'hull_smooth', 'crystal_shard'],
          },
          dims: {
            type: 'array',
            items: { type: 'number' },
            description: '[width/radiusTop, height, depth/radiusBottom] in meters (0.05 to 6)',
          },
          position: {
            type: 'array',
            items: { type: 'number' },
            description: '[x, y, z] center coordinates in meters. Ground is y=0.',
          },
          rotation: {
            type: 'array',
            items: { type: 'number' },
            description: '[rx, ry, rz] Euler rotation in radians',
          },
          materialIndex: { type: 'integer' },
          role: {
            type: 'string',
            enum: [
              'static', 'wheel', 'steer_wheel', 'gantry_x', 'gantry_y', 'spindle_z',
              'workpiece', 'turret_yaw', 'barrel_pitch', 'leg_fl', 'leg_fr', 'leg_ml',
              'leg_mr', 'leg_bl', 'leg_br', 'eye_scan', 'jaw', 'wing_l', 'wing_r',
              'rotor', 'piston', 'beacon', 'door', 'thruster', 'radar',
            ],
          },
        },
        required: ['id', 'name', 'shape', 'dims', 'position', 'rotation', 'materialIndex', 'role'],
      },
    },
    physics: {
      type: 'object',
      properties: {
        mass: { type: 'number' },
        restitution: { type: 'number' },
        friction: { type: 'number' },
        collider: { type: 'string', enum: ['box', 'sphere', 'cylinder'] },
        halfExtents: { type: 'array', items: { type: 'number' } },
        radius: { type: 'number' },
        isStatic: { type: 'boolean' },
        isDrivable: { type: 'boolean' },
        maxSpeed: { type: 'number' },
        turnRate: { type: 'number' },
        jumpImpulse: { type: 'number' },
      },
      required: ['mass', 'restitution', 'friction', 'collider', 'halfExtents', 'radius', 'isStatic', 'isDrivable', 'maxSpeed', 'turnRate', 'jumpImpulse'],
    },
    animation: {
      type: 'object',
      properties: {
        idleMode: {
          type: 'string',
          enum: ['none', 'bob', 'spin', 'breathe', 'stalk', 'patrol', 'cnc_cut', 'hover', 'pulse', 'radar', 'sway'],
        },
        speed: { type: 'number' },
        amplitude: { type: 'number' },
      },
      required: ['idleMode', 'speed', 'amplitude'],
    },
    audio: {
      type: 'object',
      properties: {
        engineType: {
          type: 'string',
          enum: ['none', 'car_v8', 'cnc_spindle', 'mech_heavy', 'turbine', 'synth_pad', 'creature_bass'],
        },
        baseFreq: { type: 'number' },
        modRate: { type: 'number' },
        volume: { type: 'number' },
      },
      required: ['engineType', 'baseFreq', 'modRate', 'volume'],
    },
    script: { type: 'string', description: 'Short ForgeScript snippet using on tick(dt) or on interact or on collide' },
  },
  required: ['name', 'category', 'description', 'scale', 'maxHp', 'controlsHint', 'materialPalette', 'parts', 'physics', 'animation', 'audio', 'script'],
};

function sanitizeBlueprint(raw: Record<string, unknown>, prompt: string): EntityBlueprint {
  const safeVec3 = (val: unknown, fallback: [number, number, number]): [number, number, number] => {
    if (!Array.isArray(val) || val.length < 3) return fallback;
    return [
      Number.isFinite(Number(val[0])) ? Math.max(-12, Math.min(12, Number(val[0]))) : fallback[0],
      Number.isFinite(Number(val[1])) ? Math.max(-4, Math.min(16, Number(val[1]))) : fallback[1],
      Number.isFinite(Number(val[2])) ? Math.max(-12, Math.min(12, Number(val[2]))) : fallback[2],
    ];
  };

  const palette = Array.isArray(raw.materialPalette) && raw.materialPalette.length > 0
    ? raw.materialPalette.slice(0, 8).map((m: Record<string, unknown>) => ({
        name: String(m.name || 'Surface').slice(0, 32),
        color: /^#[0-9A-Fa-f]{6}$/.test(String(m.color)) ? String(m.color) : '#94A3B8',
        metalness: Math.max(0, Math.min(0.95, Number(m.metalness) || 0.25)),
        roughness: Math.max(0.08, Math.min(0.95, Number(m.roughness) || 0.48)),
        emissive: m.emissive && /^#[0-9A-Fa-f]{6}$/.test(String(m.emissive)) ? String(m.emissive) : undefined,
        emissiveIntensity: m.emissive ? Math.max(0.2, Math.min(2.5, Number(m.emissiveIntensity) || 1.2)) : undefined,
        clearcoat: m.clearcoat ? Math.max(0, Math.min(1, Number(m.clearcoat))) : undefined,
        opacity: m.opacity ? Math.max(0.35, Math.min(1, Number(m.opacity))) : undefined,
        textureType: (typeof m.textureType === 'string' ? m.textureType : 'painted') as EntityBlueprint['materialPalette'][0]['textureType'],
      }))
    : [{ name: 'Alloy', color: '#94A3B8', metalness: 0.6, roughness: 0.35, textureType: 'brushed_metal' as const }];

  const parts = Array.isArray(raw.parts) && raw.parts.length >= 2
    ? raw.parts.slice(0, 28).map((p: Record<string, unknown>, idx: number) => ({
        id: String(p.id || `p_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24),
        name: String(p.name || `Part ${idx + 1}`).slice(0, 36),
        shape: (typeof p.shape === 'string' ? p.shape : 'box') as EntityBlueprint['parts'][0]['shape'],
        dims: safeVec3(p.dims, [1, 1, 1]).map((v) => Math.max(0.05, Math.min(8, Math.abs(v)))) as [number, number, number],
        position: safeVec3(p.position, [0, 1, 0]),
        rotation: safeVec3(p.rotation, [0, 0, 0]),
        materialIndex: Math.max(0, Math.min(palette.length - 1, Math.round(Number(p.materialIndex) || 0))),
        role: (typeof p.role === 'string' ? p.role : 'static') as EntityBlueprint['parts'][0]['role'],
      }))
    : [{ id: 'core', name: 'Core Body', shape: 'box' as const, dims: [2, 2, 2] as [number, number, number], position: [0, 1, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], materialIndex: 0, role: 'static' as const }];

  const phys = (raw.physics ?? {}) as Record<string, unknown>;
  const anim = (raw.animation ?? {}) as Record<string, unknown>;
  const aud = (raw.audio ?? {}) as Record<string, unknown>;

  return {
    id: `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: String(raw.name || prompt.slice(0, 28)).slice(0, 48),
    category: (typeof raw.category === 'string' ? raw.category : 'custom') as EntityBlueprint['category'],
    description: String(raw.description || `AI-generated 3D blueprint for: ${prompt}`).slice(0, 200),
    prompt: prompt.slice(0, 200),
    source: 'ai',
    scale: Math.max(0.4, Math.min(2.0, Number(raw.scale) || 1)),
    maxHp: Math.max(60, Math.min(800, Math.round(Number(raw.maxHp) || 180))),
    controlsHint: String(raw.controlsHint || 'Click to select, edit, script, or interact').slice(0, 96),
    materialPalette: palette,
    parts,
    physics: {
      mass: Math.max(10, Math.min(15000, Number(phys.mass) || 400)),
      restitution: Math.max(0.05, Math.min(0.85, Number(phys.restitution) || 0.25)),
      friction: Math.max(0.2, Math.min(0.98, Number(phys.friction) || 0.8)),
      collider: (phys.collider === 'sphere' || phys.collider === 'cylinder' ? phys.collider : 'box'),
      halfExtents: safeVec3(phys.halfExtents, [1.5, 1.5, 1.5]).map((v) => Math.max(0.5, Math.abs(v))) as [number, number, number],
      radius: Math.max(0.8, Math.min(6, Number(phys.radius) || 2.0)),
      isStatic: Boolean(phys.isStatic),
      isDrivable: Boolean(phys.isDrivable),
      maxSpeed: Math.max(0, Math.min(42, Number(phys.maxSpeed) || (phys.isDrivable ? 24 : 0))),
      turnRate: Math.max(0, Math.min(3.5, Number(phys.turnRate) || (phys.isDrivable ? 2.1 : 0))),
      jumpImpulse: Math.max(0, Math.min(18, Number(phys.jumpImpulse) || 0)),
    },
    animation: {
      idleMode: (typeof anim.idleMode === 'string' ? anim.idleMode : 'bob') as EntityBlueprint['animation']['idleMode'],
      speed: Math.max(0.2, Math.min(4, Number(anim.speed) || 1.2)),
      amplitude: Math.max(0.05, Math.min(1.2, Number(anim.amplitude) || 0.3)),
    },
    audio: {
      engineType: (typeof aud.engineType === 'string' ? aud.engineType : 'synth_pad') as EntityBlueprint['audio']['engineType'],
      baseFreq: Math.max(40, Math.min(800, Number(aud.baseFreq) || 120)),
      modRate: Math.max(0.5, Math.min(20, Number(aud.modRate) || 4)),
      volume: Math.max(0, Math.min(0.25, Number(aud.volume) || 0.12)),
    },
    script: String(raw.script || `on interact {\n  spawnSpark(10)\n  playTone(440, 0.15)\n}`).slice(0, 600),
  };
}

// ---- Express App & REST API ----
const app = express();
app.use(express.json({ limit: '1mb' }));

// Health check & live active rooms list
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiAvailable: Boolean(ai), rooms: rooms.size, worlds: marketplaceWorlds.length });
});

app.get('/api/rooms', (_req, res) => {
  const list = Array.from(rooms.values())
    .filter((r) => r.state.peers.size > 0 || r.id === 'lobby')
    .map((r) => r.state.getSummary())
    .sort((a, b) => b.peerCount - a.peerCount || a.id.localeCompare(b.id));
  res.json({ rooms: list });
});

// Server-side prompt cache for sub-2ms repeat responses
const forgeCache = new Map<string, EntityBlueprint>();

const STREAM_SYSTEM_INSTRUCTION = `You are a frontier 3D CAD architect outputting ONLY raw NDJSON (one compact JSON object per line, NO markdown fences, NO commentary).
Line 1 MUST be meta:
{"meta":true,"name":"Short Title","category":"vehicle|creature|machine|weapon|structure|prop","drivable":true|false,"maxSpeed":0..45,"idleMode":"none|bob|spin|stalk|hover|pulse|radar|sway","controlsHint":"short hint"}

Next lines: emit a COHERENT, SUPER-DETAILED, REALISTIC hierarchical 3D CAD assembly (base/core first, then attached sub-assemblies, then micro-details/lighting/trim). Every part line:
{"id":"slug","s":"shape","d":[w,h,d],"p":[x,y,z],"r":[rx,ry,rz],"c":"#RRGGBB","m":0..1,"rg":0..1,"op":0.15..1,"em":"#RRGGBB"|null,"tex":"texture","role":"role","par":"parentId"?,"att":{"to":"id","f":"top|bottom|front|back|left|right|center","off":[x,y,z],"in":0..0.3}?,"mir":1?,"rep":{"n":2..16,"ax":"x|y|z|ring","span":m,"r":m}?,"pts":[[...],...]?,"bevel":0..0.25?}

Shapes & EXACT AXIS CONTRACTS (NO lazy bare boxes!):
- box (auto-chamfered machined solid), extrude_bevel, armor_plate, wedge, cylinder (d=[rTop,rBot,height] upright along Y), cone (d=[radius,height,0]), sphere (d=[radius,radius,radius] — NOTE RADIUS, NOT diameter!), capsule (d=[radius,height,0]), torus/ring (d=[majorR,tubeR,0]), crystal_shard, lathe_dome (d=[radius,height,radius] — NOTE RADIUS, NOT diameter! For horizontal jet nose cone use r:[-1.5708,0,0] with d:[radius,radius,length]), lathe_bell (d=[radius,height,0]), car_chassis, car_canopy (sleek curved bubble canopy facing -Z — NEVER for headlights!), mech_leg_seg, wing_airfoil, hull_smooth (d=[w,h,len] along Z), wheel_spoke (d=[outerR,width,0], r=[0,0,1.5708]).
- wing_swept (d=[span,thick,chord]): FLAT horizontal swept wing in XZ with ROOT at local x=0 and TIP at x=+span! Always place the wing root at the fuselage/shoulder side (e.g. p:[0.8, y, z]) with mir:1!
- hollow_tank (d=[w,h,d]): REAL framed rectangular glass aquarium/display case with titanium corner rails & sealed base tray. ONLY use for aquariums, fish tanks, terrariums, display cases! NEVER use hollow_tank for jet/car canopies!
- tube (d=[radius,0,0], pts=[[x,y,z],...]): smooth 3D spline pipe. STRICTLY for thin pipes, exhausts, roll bars, horns, sofa armrests, hoses, cables, curved dragon necks/tails! NEVER use tube for wings, fuselages, fins, or canopy arches! Author pts as LOCAL offsets around [0,0,0] (or set p:[0,0,0] when authoring world coordinates).
- lathe_custom (d=[0,0,0], pts=[[r,y],...]): smooth revolved silhouette — stepped cannon barrels + muzzle brakes, jet nozzles (rotate r:[1.5708,0,0] to point along Z!), lamps, vases, columns!
- poly_extrude (d=[0,0,thick], pts=[[x,y],...], bevel:0.04): chamfered 2D polygon in XY extruded along Z by thick!
  * Flat horizontal wing/fin/blade in XZ => r:[-1.5708,0,0]
  * Vertical front-to-back tail fin/dragon crest/dorsal spine in YZ => r:[0,1.5708,0] (taper pts from wide base y=0 to swept top tip!)
  * Upright side profile => r:[0,0,0]
- loft (d=[0,0,0], pts=[[w,h,z],...]): smooth watertight elliptic body loft along Z from nose (-Z) to tail (+Z)!

Textures ("tex"): brushed_metal, painted, carbon, rubber, glass, water, leather, velvet, scales, gold, copper, chitin, wood, ceramic, concrete, hazard, screen, energy.
Roles: static, wheel, steer_wheel, rotor, turret_yaw, barrel_pitch, wing_l, wing_r, leg_fl, leg_fr, leg_ml, leg_mr, leg_bl, leg_br, thruster, beacon, eye_scan, jaw, radar, gantry_x, gantry_y, spindle_z, workpiece, hook.

CRITICAL COHERENCE, PROPORTIONS & REALISM RULES:
1. +Y up, ground is y=0, front faces -Z. Build structurally bottom-up so NOTHING floats or randomly clips!
2. USE "mir":1 for EVERY symmetric left/right pair (wheels, headlights, taillights, suspension struts, fenders, wings, tail fins, exhaust pipes, armrests, eyes, horns, legs, claws)! Always place the authored wing/part on +X!
3. USE "att":{"to":"targetId","f":"top|bottom|front|back|left|right|center","off":[dx,dy,dz],"in":overlap} to weld parts flush onto target bounding boxes (in: 0.04..0.15).
4. USE "rep" for fine mechanical/organic arrays (turbine blades, radiator fins, rivets, exhaust tips, sofa tufts, coral stems, armor scales, dorsal spikes).
5. ALWAYS author "p" in EXACT WORLD coordinates (ground y=0, front -Z) for EVERY part so nothing multiplies or explodes! Use "att" to snap flush onto existing parts, and use "par" ONLY for moving joints (barrel_pitch -> turret_yaw, jaw/eyes -> head_unit).
6. WINGS (jets, dragons, birds, bats): ALWAYS use broad sculpted wing_swept (root at x=0, tip at +span, span 2.8..4.5m, chord 1.4..3.2m, thickness 0.08..0.18m, mir:1) attached cleanly into fuselage/shoulders — NEVER thin tube sticks or boxy blocks!
7. MONSTER TRUCKS & CUSTOM VEHICLES: Set wheel_spoke at p=[trackHalf, outerR, +/-wheelbaseHalf] with mir:1, d:[outerR,width,0] (outerR 0.95..1.15m, width 0.58..0.78m for monster trucks!), r:[0,0,1.5708]. Elevate chassis clearly ABOVE the axles (y >= outerR + 0.35) and ensure trackHalf >= bodyHalfW + width/2 + 0.18 so ALL 4 wheels stand boldly OUTSIDE the body with visible diagonal suspension struts! Use box/sphere/cylinder for headlights (NEVER car_canopy).
8. AQUARIUM / SOFA HYBRIDS: ALWAYS emit hollow_tank (e.g. d:[2.6,1.2,2.6], op:0.32, tex:"glass" — NEVER an opaque box!) clearly on the raised frame, put translucent water (op:0.3, tex:"water", slightly smaller than tank, em:null!) + sand bed + coral/fish STRICTLY INSIDE the tank bounds (radius <= tankWidth*0.35!) using att:{"to":"tank","f":"center"}. NEVER wrap the whole truck in a giant glass/water sphere or dome! Put clean proportional sofa cushions & rolled tube armrests on/in the tank, and mount a stepped cannon (turret_yaw cylinder/dome radius <= 0.55 + par-linked barrel_pitch lathe_custom) cleanly on the rear deck!
9. FIGHTER JETS & HELICOPTERS: Set drivable:true, mid-tone titanium gunmetal (#5C6B82 to #8A98AC, m:0.85, rg:0.28 — NEVER black!). Use ONE continuous hull_smooth (d:[w,h,len]) OR loft fuselage along Z spanning FULLY from nose base to tail exhaust (keep tip station widths >= 0.35 so nose/nozzles attach flush — NEVER end loft early!). Attach closed lathe_dome nose cone (r:[-1.5708,0,0], d:[radius,length,radius]) flush at front (-Z), sleek curved car_canopy (op:0.36, tex:"glass") sunk cleanly into the upper forward spine, broad swept delta wings (wing_swept, mir:1, p:[0.7, y, z]), canted tapered twin vertical tail fins (poly_extrude with r:[0,1.5708,0] + small z-cant, NEVER floating above afterburners!), crisp modest cyan afterburner nozzles (em:"#38BDF8", radius <= 0.32 so fins stay visible!). For helicopters, include a solid main hull_smooth/loft fuselage directly beneath the rotor mast and attach tail boom flush to its rear face!
10. CREATURES & DRAGONS: Set category:"creature", drivable:false! Use bright readable PBR palettes (crimson #991B1B / bronze #B45309 / brushed silver #7E8CA0 / gold #D9A74A / glowing amber #F59E0B eyes — NEVER crushed black!), broad armored wing_swept wings (span 2.8..3.8m, mir:1, role:"wing_r") connected into shoulders, sculpted neck tube starting AT torso front and ending AT head_unit, head_unit + par-linked lower jaw + par-linked glowing amber eyes + par-linked upward-curved gold tube horns (ALWAYS using att:{"to":"head_unit","f":"top|front"} so horns & eyes NEVER float!), segmented armored legs grounded at y=0 (use att to weld calves to thighs!), and long sweeping curved tail ending with att:{"to":"tail","f":"back"} on tail_blade!`;

// Real-Time Streaming Prompt-to-3D SSE Endpoint (Gemini 3 Flash CAD-DSL NDJSON)
app.post('/api/forge/stream', async (req, res) => {
  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!rawPrompt || rawPrompt.length < 2) {
    res.status(400).json({ error: 'Type a description of what you want to build.' });
    return;
  }
  const prompt = rawPrompt.slice(0, 360);
  const mode = req.body?.mode === 'modify' ? 'modify' : 'create';
  const detail = req.body?.detail === 'ultra' ? 'ultra' : 'fast';
  const currentModel = typeof req.body?.currentModel === 'string' ? req.body.currentModel.slice(0, 9600) : '';

  if (!ai) {
    res.status(503).json({
      error: 'AI generation needs a server GEMINI_API_KEY. The local builder is available offline.',
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, payload: unknown) => {
    if (res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  const builder = new StreamingBlueprintBuilder(prompt);
  const targetCount = detail === 'ultra' ? '26-40 rich CAD directives (expanding via mir/rep into 50-90 physical parts! Include suspension, trim, bolts, glass framing, cables/tubes, interior details, headlights/taillights, and layered secondary silhouettes!)' : '16-24 coherent CAD directives (using mir:1 and att aggressively so it expands into 28-48 sharp, symmetrical parts!)';

  const userInput = mode === 'modify' && currentModel
    ? `Modify or upgrade this existing 3D CAD assembly according to: "${prompt}".\nEmit ${targetCount}. Preserve core structure, fix any floating/clipping parts using att/mir/par, upgrade crude boxes to sculpted tube/lathe_custom/poly_extrude/loft/hollow_tank where helpful, and output the COMPLETE updated NDJSON (meta line + all final parts):\n${currentModel}`
    : `Design and build this exact 3D configuration from scratch with maximum realism, coherence, and sculptural detail: "${prompt}".\nEmit ${targetCount}.`;

  try {
    const modelOrder = modelOverride ? [modelOverride] : detail === 'ultra'
      ? ['gemini-helium', 'gemini-3.5-flash-lite']
      : ['gemini-3.5-flash-lite', 'gemini-helium'];

    let stream: AsyncIterable<unknown> | null = null;
    let lastErr: unknown = null;
    for (const model of modelOrder) {
      try {
        const thinkingLevel =
          model === 'gemini-3.5-flash-lite'
            ? (detail === 'ultra' ? 'medium' : 'minimal')
            : (detail === 'ultra' ? 'medium' : 'low');
        stream = await ai.interactions.create({
          model,
          system_instruction: STREAM_SYSTEM_INSTRUCTION,
          input: userInput,
          generation_config: { thinking_level: thinkingLevel },
          stream: true,
          store: false,
        });
        break;
      } catch (err: unknown) {
        lastErr = err;
        const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
        const msg = err instanceof Error ? err.message : '';
        const retryableModel = status === 429 || status === 404 || /rate limit|quota|resource_exhausted/i.test(msg);
        if (!retryableModel) throw err;
        console.warn(`Forge stream model ${model} unavailable (${status}), falling back...`);
      }
    }
    if (!stream) throw lastErr ?? new Error('No available Gemini model could stream a response.');

    let buffer = '';
    let partIndex = 0;

    const processLine = (line: string) => {
      const parsed = parseNdjsonLine(line, partIndex);
      if (!parsed) return;
      if (parsed.kind === 'meta') {
        builder.applyMeta(parsed.data);
        sendEvent('meta', {
          meta: parsed.data,
          blueprint: builder.toBlueprint('ai'),
        });
      } else {
        partIndex += 1;
        const added = builder.addPart(parsed.data);
        sendEvent('part', {
          part: added,
          partCount: builder.parts.length,
          blueprint: builder.toBlueprint('ai'),
        });
      }
    };

    for await (const ev of stream) {
      if (closed) break;
      const typed = ev as { event_type?: string; delta?: { type?: string; text?: string } };
      const chunk =
        typed?.event_type === 'step.delta' && typed?.delta?.type === 'text'
          ? (typed.delta.text ?? '')
          : (typed?.delta?.text ?? '');
      if (!chunk) continue;
      buffer += chunk;
      let nlIdx: number;
      while ((nlIdx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        processLine(line);
      }
    }
    if (!closed && buffer.trim()) {
      processLine(buffer);
    }
    if (!closed) {
      const finalBp = builder.toBlueprint('ai');
      if (builder.parts.length === 0) {
        sendEvent('error', { error: 'Model returned no 3D parts. Try phrasing your description slightly differently.' });
      } else {
        forgeCache.set(prompt.toLowerCase().replace(/\s+/g, ' '), finalBp);
        sendEvent('done', { blueprint: finalBp, partCount: builder.parts.length });
      }
    }
  } catch (err: unknown) {
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
    const message = err instanceof Error ? err.message : 'Streaming generation failed.';
    console.error('Forge stream error:', status, message);
    sendEvent('error', {
      error: status === 429
        ? 'Gemini API quota reached. Try again shortly, or select a billing-enabled key in Settings > Secrets for higher limits.'
        : status === 401 || status === 403
          ? 'Please verify GEMINI_API_KEY in Settings > Secrets.'
          : `Generation error: ${message.slice(0, 140)}`,
    });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

// Prompt-to-3D AI Forge Endpoint (fast non-streaming JSON via Gemini 3.5 Flash Lite)
app.post('/api/forge', async (req, res) => {
  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!rawPrompt || rawPrompt.length < 2) {
    res.status(400).json({ error: 'Please enter a description of the 3D object you want to create.' });
    return;
  }
  const prompt = rawPrompt.slice(0, 260);
  const cacheKey = prompt.toLowerCase().replace(/\s+/g, ' ');
  const cached = forgeCache.get(cacheKey);
  if (cached && !req.body?.bypassCache) {
    res.json({ blueprint: { ...cached, id: `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}` }, cached: true });
    return;
  }

  if (!ai) {
    res.status(503).json({
      error: 'AI generation needs a server GEMINI_API_KEY. The local builder is available offline.',
    });
    return;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 16_000);

  try {
    const forgeModels = modelOverride ? [modelOverride] : ['gemini-helium', 'gemini-3.5-flash-lite'];
    let interaction: { output_text?: string } | null = null;
    let lastErr: unknown = null;
    for (const model of forgeModels) {
      try {
        interaction = await Promise.race([
          ai.interactions.create({
            model,
            system_instruction: `You are a frontier 3D hard-surface CAD compiler for AetherForge 3D.
Design an ultra-detailed, coherent, photorealistic 3D model made of 16 to 28 articulated parts matching the exact user description.
Conventions:
- +Y up, ground y=0, front faces -Z.
- cylinder dims: [radiusTop, radiusBottom, height].
- wheel_spoke/tire dims: [outerR, width, sidewall] rotated [0,0,Math.PI/2].
- box/extrude_bevel/armor_plate/car_chassis/car_canopy/wing_airfoil/wing_swept/hull_smooth/crystal_shard/wedge/hollow_tank dims: [width, height, depth].
- Prefer sculpted shapes (wheel_spoke, hollow_tank, hull_smooth, wing_swept, crystal_shard, car_chassis, car_canopy, armor_plate, mech_leg_seg, wing_airfoil, lathe_dome, lathe_bell, extrude_bevel, ring) over plain boxes.
- Vary PBR metalness/roughness sharply (matte leather/velvet/rubber 0.88 vs brushed steel/gold 0.16/metalness 0.94 + emissive optics, glass opacity 0.3..0.5).
- Use semantic roles ('wheel', 'steer_wheel', 'turret_yaw', 'barrel_pitch', 'rotor', 'leg_fl'..'leg_br', 'gantry_x', 'gantry_y', 'spindle_z', 'eye_scan', 'jaw', 'wing_l', 'wing_r', 'radar', 'thruster', 'beacon').
- Set isDrivable=true for vehicles or anything on wheels. Return strictly valid JSON.`,
            input: `3D blueprint for: "${prompt}"`,
            generation_config: { thinking_level: 'medium' },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: BLUEPRINT_SCHEMA,
            },
            store: false,
          }),
          new Promise<never>((_resolve, reject) => {
            controller.signal.addEventListener('abort', () => reject(new Error('AI refinement timed out')));
          }),
        ]);
        break;
      } catch (err: unknown) {
        lastErr = err;
        const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
        const msg = err instanceof Error ? err.message : '';
        const retryableModel = status === 429 || status === 404 || /rate limit|quota|resource_exhausted/i.test(msg);
        if (!retryableModel) throw err;
        console.warn(`Forge model ${model} unavailable (${status}), falling back...`);
      }
    }
    if (!interaction) throw lastErr ?? new Error('No available Gemini model could generate a blueprint.');

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'Model returned an empty blueprint. Please try rephrasing your prompt.' });
      return;
    }

    const parsed = JSON.parse(text) as Record<string, unknown>;
    const blueprint = sanitizeBlueprint(parsed, prompt);
    forgeCache.set(cacheKey, blueprint);
    if (forgeCache.size > 120) {
      const oldest = forgeCache.keys().next().value;
      if (oldest) forgeCache.delete(oldest);
    }
    res.json({ blueprint });
  } catch (err: unknown) {
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
    const message = err instanceof Error ? err.message : 'Failed to generate 3D blueprint.';
    console.error('Forge API error:', status, message);
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: status === 429
        ? 'Gemini API quota reached. Try again shortly, or select a billing-enabled key in Settings > Secrets for higher limits.'
        : status === 401 || status === 403
          ? 'Please verify GEMINI_API_KEY in Settings > Secrets.'
          : `AI refinement error: ${message.slice(0, 140)}`,
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

// Marketplace REST endpoints
app.get('/api/worlds', (_req, res) => {
  res.json({ worlds: marketplaceWorlds });
});

app.post('/api/worlds/:id/buy', (req, res) => {
  const id = String(req.params.id);
  const world = marketplaceWorlds.find((w) => w.id === id);
  if (!world) {
    res.status(404).json({ error: 'World not found' });
    return;
  }
  world.downloads += 1;
  saveMarketplace(marketplaceWorlds);
  res.json({ world });
});

app.post('/api/worlds/publish', (req, res) => {
  const body = req.body ?? {};
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 64) : '';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 260) : '';
  const creator = typeof body.creator === 'string' ? body.creator.trim().slice(0, 40) : 'Anonymous Creator';
  const category = ['Arena', 'Engineering', 'Racing', 'Sci-Fi', 'Architecture', 'Custom'].includes(body.category)
    ? body.category
    : 'Custom';
  const price = Math.max(0, Math.min(2500, Math.round(Number(body.price) || 0)));

  if (!title || title.length < 3) {
    res.status(400).json({ error: 'World title must be at least 3 characters.' });
    return;
  }
  if (!description || description.length < 8) {
    res.status(400).json({ error: 'Please add a short description for buyers.' });
    return;
  }

  const rawEntities = Array.isArray(body.entities) ? body.entities.slice(0, 40) : [];
  const rules: GameRules = { ...DEFAULT_GAME_RULES, ...(body.rules ?? {}) };

  const newWorld: MarketplaceWorld = {
    id: `world_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title,
    description,
    creator,
    price,
    category,
    downloads: 1,
    rating: 5.0,
    createdAt: Date.now(),
    accentColor: '#F59E0B',
    rules,
    entities: rawEntities.map((e: WorldEntityInstance) => ({
      blueprintId: e.blueprintId,
      blueprint: e.blueprint,
      position: e.position,
      rotation: e.rotation,
      scale: e.scale,
      scriptCode: e.scriptCode,
    })),
    owned: true,
  };

  marketplaceWorlds = [newWorld, ...marketplaceWorlds];
  saveMarketplace(marketplaceWorlds);
  res.status(201).json({ world: newWorld });
});

// ---- HTTP + WebSocket Server (Server-Authoritative Real-Time Physics Multiplayer) ----
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

interface ClientConnection {
  ws: WebSocket;
  id: string;
  roomId: string;
  isAlive: boolean;
  windowStart: number;
  msgCount: number;
}

interface RoomContainer {
  id: string;
  state: AuthoritativeRoom;
  sockets: Map<string, WebSocket>;
}

const rooms = new Map<string, RoomContainer>();
const connections = new Set<ClientConnection>();

function getOrCreateRoom(roomId: string): RoomContainer {
  const safeId = sanitizeRoomId(roomId);
  let room = rooms.get(safeId);
  if (!room) {
    room = {
      id: safeId,
      state: new AuthoritativeRoom(safeId),
      sockets: new Map(),
    };
    rooms.set(safeId, room);
  }
  return room;
}

function sendTo(ws: WebSocket, msg: ServerToClientMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(room: RoomContainer, msg: ServerToClientMessage, excludeId?: string) {
  const encoded = JSON.stringify(msg);
  for (const [id, sock] of room.sockets.entries()) {
    if (id === excludeId) continue;
    if (sock.readyState === WebSocket.OPEN) sock.send(encoded);
  }
}

function detachPeer(conn: ClientConnection) {
  const room = rooms.get(conn.roomId);
  if (!room) return;
  const released = room.state.removePeer(conn.id);
  room.sockets.delete(conn.id);
  for (const r of released) {
    broadcast(room, {
      type: 'entity:claim',
      instanceId: r.instanceId,
      claimedBy: null,
      claimKind: null,
      driverId: r.driverId,
    });
  }
  broadcast(room, { type: 'peer:leave', id: conn.id });
  if (room.sockets.size === 0 && room.id !== 'lobby') {
    rooms.delete(room.id);
  }
}

// Authoritative 30Hz physics simulation & 20Hz compact delta snapshot replication
let lastSimAt = Date.now();
let snapshotAccum = 0;

const simInterval = setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.05, Math.max(0.005, (now - lastSimAt) / 1000));
  lastSimAt = now;
  snapshotAccum += dt;
  const shouldEmitSnapshot = snapshotAccum >= 0.05;
  if (shouldEmitSnapshot) snapshotAccum = 0;

  for (const room of rooms.values()) {
    if (room.sockets.size === 0) continue; // zero idle CPU when empty

    const step = room.state.step(dt, now);

    for (const r of step.releasedClaims) {
      broadcast(room, {
        type: 'entity:claim',
        instanceId: r.instanceId,
        claimedBy: null,
        claimKind: null,
        driverId: r.driverId,
      });
    }

    for (const hit of step.projectileHits) {
      broadcast(room, { type: 'proj:hit', hit });
    }

    if (shouldEmitSnapshot) {
      const snap = room.state.buildSnapshot(false);
      if (snap.entities.length > 0 || step.collisions.length > 0) {
        broadcast(room, {
          type: 'phys:snapshot',
          tick: step.tick,
          serverTime: step.serverTime,
          full: snap.full,
          entities: snap.entities,
          collisions: step.collisions.length > 0 ? step.collisions.slice(0, 6) : undefined,
        });
      }
    }
  }
}, 33);

// WebSocket heartbeat to detect & clean up silent disconnects
const heartbeatInterval = setInterval(() => {
  for (const conn of connections) {
    if (!conn.isAlive) {
      try { conn.ws.terminate(); } catch { /* ignore */ }
      continue;
    }
    conn.isAlive = false;
    try { conn.ws.ping(); } catch { /* ignore */ }
  }
}, 15_000);

wss.on('close', () => {
  clearInterval(simInterval);
  clearInterval(heartbeatInterval);
});

wss.on('connection', (ws) => {
  let conn: ClientConnection | null = null;
  let rateWindow = Date.now();
  let rateCount = 0;

  ws.on('pong', () => {
    if (conn) conn.isAlive = true;
  });

  ws.on('message', (raw) => {
    // Soft per-socket flood guard (max 160 msgs/sec allowing 30-60Hz inputs + bursts)
    const now = Date.now();
    if (now - rateWindow > 1000) {
      rateWindow = now;
      rateCount = 0;
    }
    rateCount += 1;
    if (rateCount > 160) {
      sendTo(ws, { type: 'error', code: 'rate_limit', message: 'Sending updates too quickly.' });
      return;
    }

    let msg: ClientToServerMessage;
    try {
      msg = JSON.parse(String(raw)) as ClientToServerMessage;
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      sendTo(ws, { type: 'pong', clientTime: Number(msg.clientTime) || now, serverTime: now });
      return;
    }

    if (msg.type === 'join') {
      // Cleanly leave previous room if client switched rooms on an existing socket
      if (conn) {
        detachPeer(conn);
        connections.delete(conn);
      }
      const room = getOrCreateRoom(msg.roomId || 'lobby');
      const pid = String(msg.player?.id || `p_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
      const name = String(msg.player?.name || 'Creator').trim().slice(0, 24) || 'Creator';
      const color = /^#[0-9A-Fa-f]{6}$/.test(String(msg.player?.color)) ? String(msg.player.color) : '#3B82F6';

      conn = { ws, id: pid, roomId: room.id, isAlive: true, windowStart: now, msgCount: 0 };
      connections.add(conn);
      const peer = room.state.addPeer(pid, name, color);
      room.sockets.set(pid, ws);

      sendTo(ws, {
        type: 'welcome',
        selfId: pid,
        roomId: room.id,
        serverTick: room.state.tickCount,
        serverTime: now,
        peers: Array.from(room.state.peers.values()),
        entities: Array.from(room.state.entities.values()),
        rules: room.state.rules,
        chat: room.state.chat.slice(-40),
      });

      broadcast(room, { type: 'peer:join', peer }, pid);
      return;
    }

    if (!conn) return;
    conn.isAlive = true;
    const room = rooms.get(conn.roomId);
    if (!room) return;

    switch (msg.type) {
      case 'player:move': {
        const peer = room.state.peers.get(conn.id);
        if (peer && Array.isArray(msg.position) && msg.position.length === 3) {
          peer.position = [
            Math.max(-56, Math.min(56, Number(msg.position[0]) || 0)),
            Math.max(-2, Math.min(40, Number(msg.position[1]) || 0)),
            Math.max(-56, Math.min(56, Number(msg.position[2]) || 0)),
          ];
          peer.rotationY = Number.isFinite(Number(msg.rotationY)) ? Number(msg.rotationY) : 0;
          peer.drivingEntityId = typeof msg.drivingEntityId === 'string' ? msg.drivingEntityId : peer.drivingEntityId;
          peer.lastSeen = now;
          broadcast(
            room,
            {
              type: 'peer:move',
              id: conn.id,
              position: peer.position,
              rotationY: peer.rotationY,
              drivingEntityId: peer.drivingEntityId,
              editingEntityId: peer.editingEntityId ?? null,
            },
            conn.id
          );
        }
        break;
      }
      case 'vehicle:input': {
        const cleanInput = sanitizeVehicleInput(msg.input);
        room.state.setVehicleInput(String(msg.instanceId), conn.id, cleanInput, now);
        break;
      }
      case 'entity:claim': {
        const kind = msg.kind === 'drive' ? 'drive' : 'drag';
        const res = room.state.claimEntity(String(msg.instanceId), conn.id, kind, now);
        if (!res.ok) {
          sendTo(ws, {
            type: 'error',
            code: 'claim_denied',
            message: res.error || 'Object is currently locked.',
            instanceId: String(msg.instanceId),
          });
        } else if (res.entity) {
          broadcast(room, {
            type: 'entity:claim',
            instanceId: res.entity.instanceId,
            claimedBy: res.entity.claimedBy ?? null,
            claimKind: res.entity.claimKind ?? null,
            driverId: res.entity.driverId ?? null,
          });
        }
        break;
      }
      case 'entity:release': {
        const id = String(msg.instanceId);
        if (room.state.releaseClaim(id, conn.id)) {
          const ent = room.state.entities.get(id);
          broadcast(room, {
            type: 'entity:claim',
            instanceId: id,
            claimedBy: ent?.claimedBy ?? null,
            claimKind: ent?.claimKind ?? null,
            driverId: ent?.driverId ?? null,
          });
        }
        break;
      }
      case 'entity:spawn': {
        const res = room.state.spawnEntity(msg.entity, conn.id);
        if (!res.ok) {
          sendTo(ws, { type: 'error', code: 'spawn_rejected', message: res.error || 'Could not spawn object.' });
        } else if (!res.duplicate && res.entity) {
          broadcast(room, { type: 'entity:spawn', entity: res.entity, fromId: conn.id }, conn.id);
        }
        break;
      }
      case 'entity:update': {
        const id = String(msg.instanceId);
        const res = room.state.updateEntity(id, conn.id, (msg.patch ?? {}) as Record<string, unknown>, now);
        if (!res.ok) {
          sendTo(ws, {
            type: 'error',
            code: 'update_denied',
            message: res.error || 'Update denied.',
            instanceId: id,
          });
        } else if (res.sanitized && Object.keys(res.sanitized).length > 0) {
          broadcast(room, { type: 'entity:update', instanceId: id, patch: res.sanitized, fromId: conn.id }, conn.id);
        }
        break;
      }
      case 'entity:impulse': {
        const id = String(msg.instanceId);
        if (Array.isArray(msg.impulse) && msg.impulse.length === 3) {
          room.state.applyImpulse(id, [Number(msg.impulse[0]) || 0, Number(msg.impulse[1]) || 0, Number(msg.impulse[2]) || 0]);
        }
        break;
      }
      case 'entity:delete': {
        const id = String(msg.instanceId);
        if (room.state.deleteEntity(id)) {
          broadcast(room, { type: 'entity:delete', instanceId: id, fromId: conn.id }, conn.id);
        }
        break;
      }
      case 'entity:action': {
        const id = String(msg.instanceId);
        const action = String(msg.action || '').slice(0, 32);
        if (action === 'launch') {
          room.state.applyImpulse(id, [(Math.random() - 0.5) * 6, 12, (Math.random() - 0.5) * 6]);
        } else if (action === 'toggle_active') {
          const ent = room.state.entities.get(id);
          if (ent) {
            ent.state.active = !ent.state.active;
            ent.state.statusLabel = ent.state.active ? 'Running' : 'Paused';
            room.state.updateEntity(id, conn.id, { state: { active: ent.state.active, statusLabel: ent.state.statusLabel } }, now);
          }
        }
        broadcast(room, { type: 'entity:action', instanceId: id, action, payload: msg.payload, fromId: conn.id }, conn.id);
        break;
      }
      case 'proj:fire': {
        if (Array.isArray(msg.origin) && Array.isArray(msg.velocity)) {
          const proj = room.state.fireProjectile(
            conn.id,
            msg.origin,
            msg.velocity,
            msg.damage,
            msg.color,
            msg.ownerEntityId
          );
          broadcast(room, { type: 'proj:spawn', projectile: proj }, conn.id);
        }
        break;
      }
      case 'rules:update': {
        if (msg.rules && typeof msg.rules === 'object') {
          const updated = room.state.updateRules(msg.rules);
          broadcast(room, { type: 'rules:update', rules: updated, fromId: conn.id }, conn.id);
        }
        break;
      }
      case 'world:load': {
        if (Array.isArray(msg.entities)) {
          const loaded = room.state.loadWorld(msg.entities, msg.rules);
          broadcast(
            room,
            { type: 'world:load', entities: loaded, rules: room.state.rules, worldTitle: msg.worldTitle, fromId: conn.id },
            conn.id
          );
        }
        break;
      }
      case 'chat': {
        const text = String(msg.text || '').trim().slice(0, 260);
        const peer = room.state.peers.get(conn.id);
        if (text && peer) {
          const message: ChatMessage = {
            id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
            senderId: peer.id,
            senderName: peer.name,
            color: peer.color,
            text,
            timestamp: now,
          };
          room.state.chat.push(message);
          if (room.state.chat.length > 60) room.state.chat.shift();
          broadcast(room, { type: 'chat', message });
        }
        break;
      }
      case 'script:event': {
        broadcast(
          room,
          { type: 'script:event', instanceId: String(msg.instanceId), event: String(msg.event), value: msg.value, fromId: conn.id },
          conn.id
        );
        break;
      }
    }
  });

  ws.on('close', () => {
    if (!conn) return;
    connections.delete(conn);
    detachPeer(conn);
    conn = null;
  });
});

// ---- Mount Vite Middleware in Dev or Serve Dist in Prod ----
async function start() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
    console.log(`Dreamlab listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
