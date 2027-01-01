import {furnishing} from './composition.ts';
import {drone,rover} from './fieldKit.ts';
import { identifyArchetype } from './archetypes.ts';
import { buildLiftcraft } from './liftcraft.ts';
import type {
  BlueprintAnimation,
  BlueprintAudio,
  BlueprintMaterialDef,
  BlueprintPart,
  BlueprintPhysics,
  EntityBlueprint,
  EntityCategory,
  Vec3,
} from '../shared/types';

interface ThemePalette {
  name: string;
  primary: string;
  secondary: string;
  frame: string;
  accent: string;
  glow: string;
  glass: string;
  metalness: number;
  roughness: number;
  primaryTex: BlueprintMaterialDef['textureType'];
}

const DEFAULT_THEME: ThemePalette = {
  name: 'ARC Ceramic',
  primary: '#CDD2DA',
  secondary: '#454C58',
  frame: '#20252E',
  accent: '#E07A2F',
  glow: '#FF742E',
  glass: '#142030',
  metalness: 0.44,
  roughness: 0.34,
  primaryTex: 'ceramic',
};

const COLOR_THEMES: Array<{ keys: RegExp; theme: Partial<ThemePalette> }> = [
  {
    keys: /\b(crimson|red|blood|scarlet|ruby|lava|magma|inferno|fire|flame|mars|ferrari)\b/i,
    theme: { name: 'Crimson Alloy', primary: '#A81F26', secondary: '#2B2E36', accent: '#FF6B4A', glow: '#FF3B2F', metalness: 0.78, roughness: 0.22, primaryTex: 'brushed_metal' },
  },
  {
    keys: /\b(ice|frost|arctic|glacier|snow|frozen|cryo|cyan|azure|aqua|blue|cobalt|navy|sapphire)\b/i,
    theme: { name: 'Cryo Titanium', primary: '#8BC0DE', secondary: '#1E3145', accent: '#38BDF8', glow: '#38E8FF', glass: '#0B283C', metalness: 0.62, roughness: 0.22, primaryTex: 'brushed_metal' },
  },
  {
    keys: /\b(gold|golden|amber|solar|yellow|brass|bronze|sun|honey|gilded|champagne|lamborghini)\b/i,
    theme: { name: 'Solar Brass', primary: '#D49B2A', secondary: '#322E27', accent: '#FBBF24', glow: '#FFA928', metalness: 0.9, roughness: 0.2, primaryTex: 'brushed_metal' },
  },
  {
    keys: /\b(emerald|green|toxic|acid|bio|jade|forest|jungle|moss|olive|military|army|tactical|radioactive)\b/i,
    theme: { name: 'Tactical Olive', primary: '#475F41', secondary: '#242B22', accent: '#84CC16', glow: '#5BFF6B', metalness: 0.45, roughness: 0.44, primaryTex: 'chitin' },
  },
  {
    keys: /\b(obsidian|stealth|black|shadow|dark|night|void|midnight|carbon|matte)\b/i,
    theme: { name: 'Stealth Carbon', primary: '#1E222A', secondary: '#343A46', accent: '#F59E0B', glow: '#FF6B2B', metalness: 0.68, roughness: 0.3, primaryTex: 'carbon' },
  },
  {
    keys: /\b(violet|purple|plasma|cosmic|nebula|amethyst|magenta|pink|neon|cyberpunk|synth|vapor|rgb|gaming)\b/i,
    theme: { name: 'Synth Plasma', primary: '#2D2047', secondary: '#1B1826', accent: '#EC4899', glow: '#38BDF8', glass: '#140C29', metalness: 0.72, roughness: 0.24, primaryTex: 'carbon' },
  },
  {
    keys: /\b(copper|rust|rusted|scrap|wasteland|desert|sand|dune|ochre|industrial|dirty|weathered|orange)\b/i,
    theme: { name: 'Rust Belt', primary: '#B35B28', secondary: '#38322E', accent: '#F59E0B', glow: '#FF8A2B', metalness: 0.72, roughness: 0.42, primaryTex: 'brushed_metal' },
  },
  {
    keys: /\b(chrome|silver|steel|titanium|platinum|metal|alloy|mercury|iron|diamond)\b/i,
    theme: { name: 'Brushed Steel', primary: '#B6C0CC', secondary: '#2E343F', accent: '#E07A2F', glow: '#38BDF8', metalness: 0.94, roughness: 0.16, primaryTex: 'brushed_metal' },
  },
  {
    keys: /\b(wood|wooden|oak|timber|ancient|medieval|pirate|stone|granite|marble|guitar)\b/i,
    theme: { name: 'Crafted Timber', primary: '#8A5B36', secondary: '#3E3A36', accent: '#D4A017', glow: '#FF9E44', metalness: 0.14, roughness: 0.64, primaryTex: 'wood' },
  },
  {
    keys: /\b(white|ivory|pearl|ceramic|clean|nasa|apollo|orbital|yacht)\b/i,
    theme: { name: 'Orbital Ceramic', primary: '#E4E7EC', secondary: '#353C48', accent: '#EA580C', glow: '#FF6A2B', metalness: 0.26, roughness: 0.28, primaryTex: 'ceramic' },
  },
];

function extractTheme(prompt: string): ThemePalette {
  const merged = { ...DEFAULT_THEME };
  for (const entry of COLOR_THEMES) {
    if (entry.keys.test(prompt)) {
      Object.assign(merged, entry.theme);
      break;
    }
  }
  return merged;
}

function buildPalette(theme: ThemePalette): BlueprintMaterialDef[] {
  return [
    {
      name: theme.name,
      color: theme.primary,
      metalness: theme.metalness,
      roughness: theme.roughness,
      clearcoat: theme.primaryTex === 'wood' ? 0.25 : 0.72,
      textureType: theme.primaryTex,
    },
    {
      name: 'Gunmetal Frame',
      color: theme.frame,
      metalness: 0.88,
      roughness: 0.28,
      textureType: 'brushed_metal',
    },
    {
      name: 'Secondary Carbon',
      color: theme.secondary,
      metalness: 0.48,
      roughness: 0.38,
      textureType: 'carbon',
    },
    {
      name: 'Armored Glass',
      color: theme.glass,
      metalness: 0.2,
      roughness: 0.06,
      clearcoat: 1.0,
      opacity: 0.74,
      textureType: 'glass',
    },
    {
      name: 'Heavy Rubber',
      color: '#14171D',
      metalness: 0.04,
      roughness: 0.9,
      textureType: 'rubber',
    },
    {
      name: 'Anodized Trim',
      color: theme.accent,
      metalness: 0.74,
      roughness: 0.24,
      clearcoat: 0.65,
      textureType: 'brushed_metal',
    },
    {
      name: 'Core Plasma',
      color: theme.glow,
      metalness: 0.08,
      roughness: 0.1,
      emissive: theme.glow,
      emissiveIntensity: 2.35,
      textureType: 'energy',
    },
  ];
}

function titleFromPrompt(prompt: string): string {
  const cleaned = prompt
    .replace(/\b(give me|spawn|create|build|make|a|an|the|in|me|please|with|fully functional|working|real|detailed|awesome|cool)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter(Boolean).slice(0, 4);
  if (words.length === 0) return 'Custom Forge Asset';
  return words.map((w) => /^(vtol|uav|pc|suv)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

function part(
  id: string,
  name: string,
  shape: BlueprintPart['shape'],
  dims: Vec3,
  position: Vec3,
  rotation: Vec3,
  materialIndex: number,
  role: BlueprintPart['role'] = 'static',
  parentId?: string
): BlueprintPart {
  return { id, name, shape, dims, position, rotation, materialIndex, role, parentId };
}

interface ArchetypeBuildResult {
  category: EntityCategory;
  description: string;
  parts: BlueprintPart[];
  physics: BlueprintPhysics;
  animation: BlueprintAnimation;
  audio: BlueprintAudio;
  script: string;
  controlsHint: string;
  maxHp: number;
  baseScale?: number;
}

// ---------- VEHICLES ----------

function buildFighterJet(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Twin-engine stealth interceptor with swept tapered wings, glass bubble canopy, and glowing afterburners.',
    controlsHint: 'Press E to fly/drive · Shift boost · F fire plasma',
    maxHp: 240,
    physics: { mass: 2800, restitution: 0.18, friction: 0.72, collider: 'box', halfExtents: [3.2, 1.1, 3.6], radius: 3.4, isStatic: false, isDrivable: true, maxSpeed: 40, turnRate: 2.5, jumpImpulse: 12 },
    animation: { idleMode: 'hover', speed: 1.4, amplitude: 0.25 },
    audio: { engineType: 'turbine', baseFreq: 185, modRate: 8, volume: 0.16 },
    script: `on interact {\n  spawnSpark(16)\n  playTone(620, 0.18)\n  setStatus("Afterburners Hot")\n}`,
    parts: [
      part('fuselage', 'Sculpted Fuselage', 'hull_smooth', [1.4, 0.85, 6.2], [0, 1.55, 0], [0, 0, 0], 0),
      part('nose', 'Radome Cone', 'cone', [0.46, 2.0, 0.46], [0, 1.52, -3.55], [-Math.PI / 2, 0, 0], 2),
      part('spine', 'Dorsal Spine', 'armor_plate', [0.68, 0.34, 3.2], [0, 1.98, 0.45], [0, 0, 0], 2),
      part('canopy', 'Fighter Canopy', 'car_canopy', [0.88, 0.56, 2.1], [0, 2.02, -1.25], [0, 0, 0], 3),
      part('intake_l', 'Port Intake', 'extrude_bevel', [0.5, 0.46, 2.1], [-0.88, 1.42, -0.75], [0, 0.08, 0], 1),
      part('intake_r', 'Starboard Intake', 'extrude_bevel', [0.5, 0.46, 2.1], [0.88, 1.42, -0.75], [0, -0.08, 0], 1),
      part('wing_l', 'Port Swept Wing', 'wing_swept', [3.2, 0.16, 2.2], [-2.1, 1.48, 0.38], [0, 0.18, -0.04], 0, 'wing_l'),
      part('wing_r', 'Starboard Swept Wing', 'wing_swept', [3.2, 0.16, 2.2], [2.1, 1.48, 0.38], [0, Math.PI - 0.18, 0.04], 0, 'wing_r'),
      part('tip_l', 'Nav Beacon L', 'box', [0.16, 0.1, 0.55], [-3.65, 1.44, 0.92], [0, 0.2, 0], 6),
      part('tip_r', 'Nav Beacon R', 'box', [0.16, 0.1, 0.55], [3.65, 1.44, 0.92], [0, -0.2, 0], 6),
      part('hstab_l', 'Port Elevator', 'wing_swept', [1.55, 0.1, 1.05], [-1.32, 1.54, 2.3], [0, 0.22, 0], 2),
      part('hstab_r', 'Starboard Elevator', 'wing_swept', [1.55, 0.1, 1.05], [1.32, 1.54, 2.3], [0, Math.PI - 0.22, 0], 2),
      part('vtail_l', 'Canted Tail L', 'armor_plate', [0.1, 1.25, 1.15], [-0.66, 2.26, 2.15], [-0.25, 0, 0.38], 5),
      part('vtail_r', 'Canted Tail R', 'armor_plate', [0.1, 1.25, 1.15], [0.66, 2.26, 2.15], [-0.25, 0, -0.38], 5),
      part('nozzle_l', 'Vector Nozzle L', 'lathe_bell', [0.34, 0.3, 0.65], [-0.38, 1.5, 2.85], [Math.PI / 2, 0, 0], 1, 'thruster'),
      part('nozzle_r', 'Vector Nozzle R', 'lathe_bell', [0.34, 0.3, 0.65], [0.38, 1.5, 2.85], [Math.PI / 2, 0, 0], 1, 'thruster'),
      part('flame_l', 'Afterburner L', 'sphere', [0.26, 0.26, 0.45], [-0.38, 1.5, 3.12], [0, 0, 0], 6, 'beacon'),
      part('flame_r', 'Afterburner R', 'sphere', [0.26, 0.26, 0.45], [0.38, 1.5, 3.12], [0, 0, 0], 6, 'beacon'),
    ],
  };
}

function buildFormula1(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Open-wheel Formula 1 carbon racer with front wing, sculpted monocoque, halo cockpit, and slick spoke wheels.',
    controlsHint: 'Press E to drive · Shift turbo · Space drift',
    maxHp: 150,
    physics: { mass: 798, restitution: 0.2, friction: 0.94, collider: 'box', halfExtents: [1.15, 0.6, 2.6], radius: 2.1, isStatic: false, isDrivable: true, maxSpeed: 42, turnRate: 2.75, jumpImpulse: 6 },
    animation: { idleMode: 'none', speed: 1, amplitude: 0.1 },
    audio: { engineType: 'car_v8', baseFreq: 165, modRate: 18, volume: 0.18 },
    script: `on collide {\n  spawnSpark(10)\n}`,
    parts: [
      part('floor', 'Carbon Underfloor', 'extrude_bevel', [1.9, 0.08, 4.9], [0, 0.2, 0.1], [0, 0, 0], 2),
      part('nose', 'Aero Nose Cone', 'hull_smooth', [0.68, 0.42, 3.4], [0, 0.46, -1.2], [0, 0, 0], 0),
      part('tub', 'Monocoque Tub', 'hull_smooth', [1.05, 0.68, 3.1], [0, 0.62, 0.35], [0, 0, 0], 0),
      part('sidepod_l', 'Sidepod L', 'extrude_bevel', [0.58, 0.44, 2.1], [-0.72, 0.46, 0.25], [0, 0, 0], 0),
      part('sidepod_r', 'Sidepod R', 'extrude_bevel', [0.58, 0.44, 2.1], [0.72, 0.46, 0.25], [0, 0, 0], 0),
      part('airbox', 'Overhead Airbox', 'hull_smooth', [0.46, 0.42, 1.8], [0, 0.92, 0.72], [0, 0, 0], 0),
      part('helmet', 'Driver Helmet', 'sphere', [0.21, 0.22, 0.24], [0, 0.92, -0.05], [0, 0, 0], 6),
      part('halo', 'Cockpit Halo', 'torus', [0.32, 0.035, 0.32], [0, 0.96, -0.1], [Math.PI / 2 - 0.16, 0, 0], 1),
      part('fwing', 'Front Aero Wing', 'wing_airfoil', [2.18, 0.06, 0.52], [0, 0.19, -2.52], [0, 0, 0], 1),
      part('fend_l', 'Front Endplate L', 'box', [0.05, 0.24, 0.58], [-1.09, 0.28, -2.52], [0, 0, 0], 0),
      part('fend_r', 'Front Endplate R', 'box', [0.05, 0.24, 0.58], [1.09, 0.28, -2.52], [0, 0, 0], 0),
      part('rwing', 'Rear DRS Wing', 'wing_airfoil', [1.58, 0.09, 0.38], [0, 1.08, 2.34], [0.14, 0, 0], 1),
      part('rstrut', 'Rear Wing Pylon', 'box', [0.08, 0.54, 0.3], [0, 0.8, 2.28], [0, 0, 0], 1),
      part('w_fl', 'Slick Tire FL', 'wheel_spoke', [0.42, 0.34, 0.28], [-1.08, 0.42, -1.78], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_fr', 'Slick Tire FR', 'wheel_spoke', [0.42, 0.34, 0.28], [1.08, 0.42, -1.78], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_rl', 'Wide Rear FL', 'wheel_spoke', [0.46, 0.46, 0.32], [-1.12, 0.46, 1.66], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('w_rr', 'Wide Rear FR', 'wheel_spoke', [0.46, 0.46, 0.32], [1.12, 0.46, 1.66], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('rain_led', 'Rear Rain Light', 'box', [0.14, 0.14, 0.08], [0, 0.44, 2.52], [0, 0, 0], 6),
    ],
  };
}

function buildSportsCar(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Sculpted mid-engine hypercar with multi-spoke alloy rims, glowing calipers, glass canopy, and aero wing.',
    controlsHint: 'Press E to drive · WASD + Space drift + Shift boost',
    maxHp: 180,
    physics: { mass: 1450, restitution: 0.22, friction: 0.88, collider: 'box', halfExtents: [1.15, 0.78, 2.35], radius: 2.0, isStatic: false, isDrivable: true, maxSpeed: 36, turnRate: 2.45, jumpImpulse: 8 },
    animation: { idleMode: 'none', speed: 1, amplitude: 0.1 },
    audio: { engineType: 'car_v8', baseFreq: 95, modRate: 11, volume: 0.18 },
    script: `on collide {\n  spawnSpark(8)\n}`,
    parts: [
      part('chassis', 'Sculpted Body', 'car_chassis', [2.12, 0.72, 4.65], [0, 0.76, 0], [0, 0, 0], 0),
      part('canopy', 'Aero Glasshouse', 'car_canopy', [1.58, 0.56, 2.18], [0, 1.26, -0.05], [0, 0, 0], 3),
      part('splitter', 'Carbon Splitter', 'armor_plate', [2.16, 0.1, 0.6], [0, 0.34, -2.28], [0, 0, 0], 2),
      part('diffuser', 'Rear Diffuser', 'armor_plate', [2.0, 0.26, 0.5], [0, 0.42, 2.24], [0, 0, 0], 1),
      part('stripe', 'Hood Accent Spine', 'armor_plate', [0.34, 0.08, 2.85], [0, 1.12, -0.35], [0, 0, 0], 5),
      part('wing_l', 'Wing Strut L', 'box', [0.08, 0.52, 0.24], [-0.58, 1.24, 2.02], [-0.15, 0, 0], 1),
      part('wing_r', 'Wing Strut R', 'box', [0.08, 0.52, 0.24], [0.58, 1.24, 2.02], [-0.15, 0, 0], 1),
      part('wing', 'GT Aero Wing', 'wing_airfoil', [2.22, 0.12, 0.48], [0, 1.5, 2.14], [0.1, 0, 0], 2),
      part('head_l', 'Laser Light L', 'box', [0.46, 0.09, 0.18], [-0.72, 0.76, -2.28], [0, 0.22, 0], 6),
      part('head_r', 'Laser Light R', 'box', [0.46, 0.09, 0.18], [0.72, 0.76, -2.28], [0, -0.22, 0], 6),
      part('tail_bar', 'Taillight Bar', 'box', [1.88, 0.09, 0.1], [0, 0.9, 2.3], [0, 0, 0], 6),
      part('w_fl', 'Spoke Wheel FL', 'wheel_spoke', [0.44, 0.34, 0.32], [-1.04, 0.44, -1.4], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_fr', 'Spoke Wheel FR', 'wheel_spoke', [0.44, 0.34, 0.32], [1.04, 0.44, -1.4], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_rl', 'Spoke Wheel RL', 'wheel_spoke', [0.46, 0.39, 0.34], [-1.06, 0.46, 1.42], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('w_rr', 'Spoke Wheel RR', 'wheel_spoke', [0.46, 0.39, 0.34], [1.06, 0.46, 1.42], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('exhaust_l', 'Exhaust L', 'ring', [0.1, 0.025, 0.1], [-0.38, 0.46, 2.36], [0, 0, 0], 1, 'thruster'),
      part('exhaust_r', 'Exhaust R', 'ring', [0.1, 0.025, 0.1], [0.38, 0.46, 2.36], [0, 0, 0], 1, 'thruster'),
    ],
  };
}

function buildTruckOrSUV(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Heavy-duty armored off-road pickup truck with high-clearance spoke wheels, roll cage, roof lightbar, and cargo bed.',
    controlsHint: 'Press E to drive · Heavy off-road torque',
    maxHp: 260,
    physics: { mass: 2650, restitution: 0.16, friction: 0.9, collider: 'box', halfExtents: [1.25, 1.1, 2.8], radius: 2.3, isStatic: false, isDrivable: true, maxSpeed: 28, turnRate: 2.0, jumpImpulse: 7 },
    animation: { idleMode: 'none', speed: 1, amplitude: 0.1 },
    audio: { engineType: 'car_v8', baseFreq: 64, modRate: 9, volume: 0.2 },
    script: `on collide {\n  spawnSpark(10)\n}`,
    parts: [
      part('chassis', 'Lower Frame', 'extrude_bevel', [2.15, 0.65, 5.2], [0, 0.92, 0], [0, 0, 0], 1),
      part('hood', 'Front Hood', 'armor_plate', [2.1, 0.62, 1.75], [0, 1.38, -1.72], [0, 0, 0], 0),
      part('cab', 'Armored Cabin', 'extrude_bevel', [2.05, 1.05, 1.95], [0, 1.85, -0.05], [0, 0, 0], 0),
      part('windshield', 'Windshield', 'box', [1.82, 0.56, 0.08], [0, 1.95, -1.04], [-0.24, 0, 0], 3),
      part('bed_l', 'Bed Wall L', 'box', [0.22, 0.68, 2.05], [-0.96, 1.48, 1.6], [0, 0, 0], 0),
      part('bed_r', 'Bed Wall R', 'box', [0.22, 0.68, 2.05], [0.96, 1.48, 1.6], [0, 0, 0], 0),
      part('tailgate', 'Tailgate', 'box', [1.9, 0.68, 0.18], [0, 1.48, 2.55], [0, 0, 0], 5),
      part('lightbar', 'LED Roof Bar', 'box', [1.52, 0.12, 0.16], [0, 2.44, -0.78], [0, 0, 0], 6),
      part('bumper_f', 'Winch Bumper', 'armor_plate', [2.25, 0.34, 0.42], [0, 0.85, -2.68], [0, 0, 0], 2),
      part('head_l', 'Headlight L', 'box', [0.42, 0.22, 0.12], [-0.76, 1.32, -2.6], [0, 0, 0], 6),
      part('head_r', 'Headlight R', 'box', [0.42, 0.22, 0.12], [0.76, 1.32, -2.6], [0, 0, 0], 6),
      part('w_fl', 'Offroad FL', 'wheel_spoke', [0.58, 0.42, 0.38], [-1.14, 0.58, -1.7], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_fr', 'Offroad FR', 'wheel_spoke', [0.58, 0.42, 0.38], [1.14, 0.58, -1.7], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_rl', 'Offroad RL', 'wheel_spoke', [0.58, 0.44, 0.38], [-1.14, 0.58, 1.68], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('w_rr', 'Offroad RR', 'wheel_spoke', [0.58, 0.44, 0.38], [1.14, 0.58, 1.68], [0, 0, Math.PI / 2], 4, 'wheel'),
    ],
  };
}

function buildSpaceship(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Heavy orbital starship with smooth command hull, warp ring, dual ion nacelles, and bridge canopy.',
    controlsHint: 'Press E to fly · Shift warp surge',
    maxHp: 320,
    physics: { mass: 4200, restitution: 0.2, friction: 0.7, collider: 'box', halfExtents: [3.2, 1.4, 3.6], radius: 3.5, isStatic: false, isDrivable: true, maxSpeed: 36, turnRate: 2.1, jumpImpulse: 11 },
    animation: { idleMode: 'hover', speed: 1.1, amplitude: 0.36 },
    audio: { engineType: 'synth_pad', baseFreq: 110, modRate: 3, volume: 0.14 },
    script: `on interact {\n  spawnSpark(18)\n  playTone(280, 0.25)\n}`,
    parts: [
      part('hull_main', 'Command Hull', 'hull_smooth', [2.1, 1.05, 5.4], [0, 1.78, 0], [0, 0, 0], 0),
      part('bridge', 'Pressurized Bridge', 'car_canopy', [1.38, 0.62, 2.2], [0, 2.38, -0.45], [0, 0, 0], 3),
      part('warp_ring', 'Gravitic Ring', 'ring', [2.5, 0.12, 2.5], [0, 1.85, 0.85], [0, 0, 0], 1),
      part('warp_glow', 'Energy Conduit', 'torus', [2.42, 0.08, 2.42], [0, 1.85, 0.85], [0, 0, 0], 6, 'beacon'),
      part('nacelle_l', 'Port Warp Nacelle', 'hull_smooth', [0.85, 0.85, 3.8], [-2.55, 1.9, 0.4], [0, 0, 0], 0),
      part('nacelle_r', 'Starboard Warp Nacelle', 'hull_smooth', [0.85, 0.85, 3.8], [2.55, 1.9, 0.4], [0, 0, 0], 0),
      part('pylon_l', 'Port Pylon', 'wing_swept', [1.75, 0.18, 1.1], [-1.62, 1.75, 0.4], [0, 0, 0.12], 2),
      part('pylon_r', 'Starboard Pylon', 'wing_swept', [1.75, 0.18, 1.1], [1.62, 1.75, 0.4], [0, Math.PI, -0.12], 2),
      part('thruster_l', 'Ion Bell L', 'lathe_bell', [0.4, 0.34, 0.6], [-2.55, 1.9, 2.25], [Math.PI / 2, 0, 0], 1, 'thruster'),
      part('thruster_r', 'Ion Bell R', 'lathe_bell', [0.4, 0.34, 0.6], [2.55, 1.9, 2.25], [Math.PI / 2, 0, 0], 1, 'thruster'),
      part('core_l', 'Ion Core L', 'sphere', [0.3, 0.3, 0.3], [-2.55, 1.9, 2.45], [0, 0, 0], 6),
      part('core_r', 'Ion Core R', 'sphere', [0.3, 0.3, 0.3], [2.55, 1.9, 2.45], [0, 0, 0], 6),
      part('sensor_dish', 'Subspace Dish', 'lathe_dome', [0.5, 0.22, 0.5], [0, 2.74, 0.45], [0, 0, 0], 5, 'radar'),
      part('belly_core', 'Ventral Thruster', 'cylinder', [0.75, 0.55, 0.32], [0, 1.15, 0.1], [0, 0, 0], 6),
    ],
  };
}

function buildBoatOrShip(isPirate: boolean): ArchetypeBuildResult {
  if (isPirate) {
    return {
      category: 'vehicle',
      description: 'Three-masted galleon pirate ship with curved timber hull, billowing canvas sails, bowsprit, and brass cannons.',
      controlsHint: 'Press E to steer across the arena',
      maxHp: 380,
      physics: { mass: 6800, restitution: 0.12, friction: 0.8, collider: 'box', halfExtents: [2.0, 2.4, 4.4], radius: 3.6, isStatic: false, isDrivable: true, maxSpeed: 18, turnRate: 1.5, jumpImpulse: 4 },
      animation: { idleMode: 'bob', speed: 0.9, amplitude: 0.22 },
      audio: { engineType: 'synth_pad', baseFreq: 68, modRate: 1.6, volume: 0.12 },
      script: `on interact {\n  spawnSpark(14)\n}`,
      parts: [
        part('hull', 'Timber Galleon Hull', 'hull_smooth', [3.2, 2.2, 8.6], [0, 1.25, 0], [0, 0, 0], 0),
        part('deck', 'Upper Deck', 'extrude_bevel', [2.6, 0.22, 6.2], [0, 2.05, 0], [0, 0, 0], 2),
        part('stern', 'Quarterdeck Cabin', 'extrude_bevel', [2.4, 1.45, 2.1], [0, 2.8, 2.4], [0, 0, 0], 0),
        part('lantern', 'Stern Lantern', 'sphere', [0.24, 0.28, 0.24], [0, 3.65, 3.35], [0, 0, 0], 6),
        part('bowsprit', 'Bowsprit', 'cylinder', [0.08, 0.16, 3.2], [0, 2.55, -4.4], [1.28, 0, 0], 2),
        part('mast_f', 'Fore Mast', 'cylinder', [0.12, 0.18, 5.2], [0, 4.4, -1.6], [0, 0, 0], 1),
        part('mast_m', 'Main Mast', 'cylinder', [0.14, 0.22, 6.4], [0, 5.0, 0.25], [0, 0, 0], 1),
        part('sail_f', 'Fore Sail', 'box', [2.9, 2.4, 0.1], [0, 4.7, -1.78], [0, 0, 0], 5),
        part('sail_m', 'Main Sail', 'box', [3.6, 3.2, 0.1], [0, 5.25, 0.04], [0, 0, 0], 5),
        part('flag', 'Jolly Flag', 'box', [1.1, 0.55, 0.06], [0.55, 8.0, 0.25], [0, 0, 0], 2, 'wing_r'),
        part('can_l1', 'Broadside Cannon L1', 'cylinder', [0.12, 0.16, 0.8], [-1.55, 1.9, -0.8], [0, 0, Math.PI / 2], 1),
        part('can_r1', 'Broadside Cannon R1', 'cylinder', [0.12, 0.16, 0.8], [1.55, 1.9, -0.8], [0, 0, Math.PI / 2], 1),
      ],
    };
  }
  return {
    category: 'vehicle',
    description: 'Sleek luxury speed yacht with sculpted curved hull, tinted wraparound bridge, radar mast, and twin jet drives.',
    controlsHint: 'Press E to pilot · Shift hydro-boost',
    maxHp: 240,
    physics: { mass: 3600, restitution: 0.18, friction: 0.78, collider: 'box', halfExtents: [1.8, 1.2, 3.8], radius: 2.9, isStatic: false, isDrivable: true, maxSpeed: 28, turnRate: 2.0, jumpImpulse: 6 },
    animation: { idleMode: 'bob', speed: 1.0, amplitude: 0.18 },
    audio: { engineType: 'turbine', baseFreq: 110, modRate: 5, volume: 0.14 },
    script: `on interact {\n  spawnSpark(10)\n}`,
    parts: [
      part('hull', 'Hydro Hull', 'hull_smooth', [2.6, 1.25, 7.6], [0, 0.82, 0], [0, 0, 0], 0),
      part('deck', 'Teak Foredeck', 'extrude_bevel', [2.2, 0.18, 5.4], [0, 1.32, 0.2], [0, 0, 0], 2),
      part('cabin', 'Bridge Superstructure', 'car_canopy', [1.85, 0.95, 3.4], [0, 1.82, 0.45], [0, 0, 0], 3),
      part('roof', 'Flybridge Canopy', 'armor_plate', [1.7, 0.16, 2.2], [0, 2.38, 0.55], [0, 0, 0], 0),
      part('radar_mast', 'Radar Arch', 'cylinder', [0.06, 0.08, 1.1], [0, 2.95, 0.7], [0, 0, 0], 1, 'radar'),
      part('radar_bar', 'Nav Scanner', 'box', [1.1, 0.12, 0.22], [0, 3.45, 0.7], [0, 0, 0], 5, 'radar'),
      part('strip_l', 'Hull Light L', 'box', [0.1, 0.08, 3.2], [-1.18, 0.96, -0.4], [0, 0, 0], 6),
      part('strip_r', 'Hull Light R', 'box', [0.1, 0.08, 3.2], [1.18, 0.96, -0.4], [0, 0, 0], 6),
      part('jet_l', 'Jet Drive L', 'lathe_bell', [0.28, 0.22, 0.55], [-0.5, 0.65, 3.55], [Math.PI / 2, 0, 0], 1, 'thruster'),
      part('jet_r', 'Jet Drive R', 'lathe_bell', [0.28, 0.22, 0.55], [0.5, 0.65, 3.55], [Math.PI / 2, 0, 0], 1, 'thruster'),
    ],
  };
}

function buildTrain(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Armored diesel-electric bullet locomotive with beveled cab, cowcatcher plow, smokestack, and flanged steel wheels.',
    controlsHint: 'Press E to drive heavy locomotive',
    maxHp: 480,
    physics: { mass: 12000, restitution: 0.08, friction: 0.9, collider: 'box', halfExtents: [1.6, 1.9, 4.4], radius: 3.4, isStatic: false, isDrivable: true, maxSpeed: 24, turnRate: 1.35, jumpImpulse: 4 },
    animation: { idleMode: 'none', speed: 1, amplitude: 0.1 },
    audio: { engineType: 'mech_heavy', baseFreq: 52, modRate: 8, volume: 0.22 },
    script: `on interact {\n  playTone(180, 0.5)\n}`,
    parts: [
      part('bogie', 'Steel Chassis Frame', 'extrude_bevel', [2.4, 0.55, 8.2], [0, 0.72, 0], [0, 0, 0], 1),
      part('body', 'Locomotive Hull', 'extrude_bevel', [2.35, 1.95, 7.6], [0, 1.95, 0.15], [0, 0, 0], 0),
      part('nose', 'Aero Nose Cone', 'hull_smooth', [2.2, 1.65, 2.4], [0, 1.78, -3.55], [0, 0, 0], 0),
      part('cab_glass', 'Engineer Windshield', 'box', [1.95, 0.68, 0.12], [0, 2.58, -2.55], [-0.28, 0, 0], 3),
      part('plow', 'Track Cowcatcher', 'wedge', [2.4, 0.85, 0.95], [0, 0.52, -4.35], [0, Math.PI, 0], 5),
      part('headlight', 'Cyclops Lamp', 'cylinder', [0.32, 0.32, 0.24], [0, 2.15, -4.65], [Math.PI / 2, 0, 0], 6),
      part('stack', 'Exhaust Stack', 'cylinder', [0.34, 0.42, 0.95], [0, 3.25, -0.5], [0, 0, 0], 1),
      part('stripe', 'Livery Stripe', 'box', [2.42, 0.28, 7.4], [0, 1.65, 0.15], [0, 0, 0], 5),
      part('w_fl', 'Wheel FL', 'wheel_spoke', [0.46, 0.28, 0.3], [-1.2, 0.46, -2.8], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_fr', 'Wheel FR', 'wheel_spoke', [0.46, 0.28, 0.3], [1.2, 0.46, -2.8], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('w_ml', 'Wheel ML', 'wheel_spoke', [0.46, 0.28, 0.3], [-1.2, 0.46, 0], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('w_mr', 'Wheel MR', 'wheel_spoke', [0.46, 0.28, 0.3], [1.2, 0.46, 0], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('w_bl', 'Wheel BL', 'wheel_spoke', [0.46, 0.28, 0.3], [-1.2, 0.46, 2.8], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('w_br', 'Wheel BR', 'wheel_spoke', [0.46, 0.28, 0.3], [1.2, 0.46, 2.8], [0, 0, Math.PI / 2], 4, 'wheel'),
    ],
  };
}

function buildExcavator(): ArchetypeBuildResult {
  return {
    category: 'machine',
    description: 'Heavy hydraulic excavator with tracked undercarriage, rotating cab, articulated boom arm, and digging bucket.',
    controlsHint: 'Press E to drive · Operate to swing turret',
    maxHp: 380,
    physics: { mass: 8500, restitution: 0.08, friction: 0.94, collider: 'box', halfExtents: [2.0, 2.0, 2.8], radius: 2.6, isStatic: false, isDrivable: true, maxSpeed: 12, turnRate: 1.5, jumpImpulse: 0 },
    animation: { idleMode: 'radar', speed: 0.6, amplitude: 0.45 },
    audio: { engineType: 'mech_heavy', baseFreq: 56, modRate: 5, volume: 0.18 },
    script: `on interact {\n  spawnSpark(12)\n}`,
    parts: [
      part('track_l', 'Crawler Track L', 'extrude_bevel', [0.68, 0.85, 4.2], [-1.18, 0.44, 0], [0, 0, 0], 4),
      part('track_r', 'Crawler Track R', 'extrude_bevel', [0.68, 0.85, 4.2], [1.18, 0.44, 0], [0, 0, 0], 4),
      part('base', 'Slewing Chassis', 'cylinder', [1.1, 1.15, 0.55], [0, 0.88, 0], [0, 0, 0], 1),
      part('house', 'Engine House', 'extrude_bevel', [2.2, 1.25, 3.0], [0, 1.72, 0.25], [0, 0, 0], 5, 'turret_yaw'),
      part('cab', 'Operator Cab', 'extrude_bevel', [0.95, 1.45, 1.45], [-0.72, 1.95, -0.58], [0, 0, 0], 3, 'static', 'house'),
      part('counterweight', 'Rear Counterweight', 'armor_plate', [2.15, 1.15, 0.72], [0, 1.72, 1.72], [0, 0, 0], 1, 'static', 'house'),
      part('boom', 'Main Boom Arm', 'mech_leg_seg', [0.46, 3.8, 0.52], [0.22, 3.15, -1.65], [-0.62, 0, 0], 5, 'static', 'house'),
      part('stick', 'Dipper Stick', 'mech_leg_seg', [0.34, 2.8, 0.42], [0.22, 3.25, -3.55], [0.32, 0, 0], 5, 'static', 'house'),
      part('bucket', 'Steel Dig Bucket', 'extrude_bevel', [1.1, 0.9, 1.1], [0.22, 1.55, -4.05], [0.5, 0, 0], 1, 'static', 'house'),
      part('beacon', 'Amber Strobe', 'cylinder', [0.12, 0.14, 0.28], [-0.72, 2.82, -0.35], [0, 0, 0], 6, 'beacon', 'house'),
    ],
  };
}

function buildHelicopter(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Armored attack gunship with spinning rotor assembly, swept stub wings, rocket pods, and tail boom.',
    controlsHint: 'Press E to fly · Shift turbo speed',
    maxHp: 220,
    physics: { mass: 2400, restitution: 0.18, friction: 0.78, collider: 'box', halfExtents: [2.4, 1.4, 3.0], radius: 2.8, isStatic: false, isDrivable: true, maxSpeed: 30, turnRate: 2.3, jumpImpulse: 13 },
    animation: { idleMode: 'hover', speed: 1.5, amplitude: 0.24 },
    audio: { engineType: 'turbine', baseFreq: 130, modRate: 14, volume: 0.15 },
    script: `on tick(dt) {}`,
    parts: [
      part('hull', 'Fuselage Pod', 'hull_smooth', [1.55, 1.2, 3.8], [0, 1.55, -0.25], [0, 0, 0], 0),
      part('cockpit', 'Tandem Cockpit', 'car_canopy', [1.12, 0.72, 1.85], [0, 2.0, -1.0], [0, 0, 0], 3),
      part('boom', 'Tail Boom', 'extrude_bevel', [0.46, 0.56, 3.4], [0, 1.72, 2.4], [0.06, 0, 0], 2),
      part('tail_fin', 'Vertical Tail Fin', 'armor_plate', [0.16, 1.35, 0.9], [0, 2.18, 3.85], [-0.25, 0, 0], 5),
      part('rotor_hub', 'Main Rotor Mast', 'cylinder', [0.24, 0.3, 0.7], [0, 2.55, -0.15], [0, 0, 0], 1, 'rotor'),
      part('blade_1', 'Main Blade A', 'wing_swept', [6.4, 0.08, 0.28], [0, 0.32, 0], [0, 0, 0], 2, 'static', 'rotor_hub'),
      part('blade_2', 'Main Blade B', 'wing_swept', [6.4, 0.08, 0.28], [0, 0.32, 0], [0, Math.PI / 2, 0], 2, 'static', 'rotor_hub'),
      part('stub_l', 'Port Stub Wing', 'wing_swept', [1.35, 0.14, 0.75], [-1.3, 1.48, -0.1], [0, 0, -0.1], 0),
      part('stub_r', 'Starboard Stub Wing', 'wing_swept', [1.35, 0.14, 0.75], [1.3, 1.48, -0.1], [0, Math.PI, 0.1], 0),
      part('pod_l', 'Rocket Pod L', 'cylinder', [0.22, 0.22, 1.1], [-1.65, 1.3, -0.1], [Math.PI / 2, 0, 0], 1),
      part('pod_r', 'Rocket Pod R', 'cylinder', [0.22, 0.22, 1.1], [1.65, 1.3, -0.1], [Math.PI / 2, 0, 0], 1),
      part('sensor', 'FLIR Sensor Ball', 'sphere', [0.26, 0.24, 0.26], [0, 1.08, -1.82], [0, 0, 0], 6),
      part('skid_l', 'Port Skid', 'capsule', [0.09, 3.3, 0.09], [-0.95, 0.24, -0.15], [Math.PI / 2, 0, 0], 1),
      part('skid_r', 'Starboard Skid', 'capsule', [0.09, 3.3, 0.09], [0.95, 0.24, -0.15], [Math.PI / 2, 0, 0], 1),
    ],
  };
}

function buildMotorcycle(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Futuristic plasma street motorcycle with fat multi-spoke wheels, sculpted fairing, and twin exhausts.',
    controlsHint: 'Press E to ride · High-speed agile handling',
    maxHp: 140,
    physics: { mass: 360, restitution: 0.24, friction: 0.85, collider: 'box', halfExtents: [0.65, 0.95, 1.45], radius: 1.4, isStatic: false, isDrivable: true, maxSpeed: 38, turnRate: 3.0, jumpImpulse: 10 },
    animation: { idleMode: 'none', speed: 1, amplitude: 0.1 },
    audio: { engineType: 'car_v8', baseFreq: 160, modRate: 12, volume: 0.16 },
    script: `on collide {\n  spawnSpark(10)\n}`,
    parts: [
      part('wheel_f', 'Front Spoke Wheel', 'wheel_spoke', [0.54, 0.24, 0.34], [0, 0.54, -1.08], [0, 0, Math.PI / 2], 4, 'steer_wheel'),
      part('wheel_r', 'Rear Spoke Wheel', 'wheel_spoke', [0.58, 0.34, 0.36], [0, 0.58, 1.05], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('chassis', 'Spine Chassis', 'armor_plate', [0.46, 0.62, 1.75], [0, 0.96, 0.02], [0.06, 0, 0], 1),
      part('fairing', 'Aero Front Fairing', 'hull_smooth', [0.68, 0.62, 1.85], [0, 1.18, -0.45], [0.16, 0, 0], 0),
      part('windscreen', 'Tinted Visor', 'car_canopy', [0.48, 0.42, 0.72], [0, 1.52, -0.68], [-0.35, 0, 0], 3),
      part('fork_l', 'Fork L', 'cylinder', [0.055, 0.055, 0.95], [-0.2, 0.96, -0.88], [0.35, 0, 0], 1),
      part('fork_r', 'Fork R', 'cylinder', [0.055, 0.055, 0.95], [0.2, 0.96, -0.88], [0.35, 0, 0], 1),
      part('handlebars', 'Clip-on Bars', 'cylinder', [0.035, 0.035, 0.92], [0, 1.42, -0.54], [0, 0, Math.PI / 2], 2),
      part('seat', 'Rider Saddle', 'extrude_bevel', [0.42, 0.16, 0.78], [0, 1.14, 0.35], [-0.08, 0, 0], 4),
      part('tail', 'Tail Cowl', 'armor_plate', [0.44, 0.24, 0.85], [0, 1.24, 0.95], [-0.28, 0, 0], 5),
      part('exhaust_l', 'Exhaust L', 'cylinder', [0.075, 0.095, 0.95], [-0.3, 0.72, 0.88], [Math.PI / 2 - 0.15, 0, 0], 1, 'thruster'),
      part('exhaust_r', 'Exhaust R', 'cylinder', [0.075, 0.095, 0.95], [0.3, 0.72, 0.88], [Math.PI / 2 - 0.15, 0, 0], 1, 'thruster'),
      part('headlight', 'Laser Headlight', 'box', [0.38, 0.12, 0.12], [0, 1.18, -1.24], [0, 0, 0], 6),
      part('taillight', 'LED Tail Strip', 'box', [0.36, 0.08, 0.08], [0, 1.28, 1.32], [0, 0, 0], 6),
    ],
  };
}

function buildTank(): ArchetypeBuildResult {
  return {
    category: 'vehicle',
    description: 'Heavy tracked main battle tank with sloped reactive armor, rotating turret, and smoothbore rail-cannon.',
    controlsHint: 'Press E to drive · Heavy armor',
    maxHp: 460,
    physics: { mass: 9200, restitution: 0.08, friction: 0.92, collider: 'box', halfExtents: [2.1, 1.4, 2.8], radius: 2.7, isStatic: false, isDrivable: true, maxSpeed: 18, turnRate: 1.6, jumpImpulse: 6 },
    animation: { idleMode: 'none', speed: 1, amplitude: 0.1 },
    audio: { engineType: 'mech_heavy', baseFreq: 72, modRate: 6, volume: 0.18 },
    script: `on interact {\n  spawnSpark(20)\n  playTone(95, 0.25)\n}`,
    parts: [
      part('hull', 'Sloped Armored Hull', 'armor_plate', [2.55, 0.88, 4.9], [0, 1.05, 0], [0, 0, 0], 0),
      part('glacis', 'Front Reactive Plate', 'wedge', [2.5, 0.72, 1.2], [0, 1.02, -2.55], [0, Math.PI, 0], 5),
      part('track_l', 'Left Track Pod', 'extrude_bevel', [0.76, 0.95, 5.1], [-1.52, 0.62, 0], [0, 0, 0], 1),
      part('track_r', 'Right Track Pod', 'extrude_bevel', [0.76, 0.95, 5.1], [1.52, 0.62, 0], [0, 0, 0], 1),
      part('road_fl', 'Wheel FL', 'tire', [0.42, 0.5, 0.34], [-1.52, 0.42, -1.8], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('road_fr', 'Wheel FR', 'tire', [0.42, 0.5, 0.34], [1.52, 0.42, -1.8], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('road_ml', 'Wheel ML', 'tire', [0.42, 0.5, 0.34], [-1.52, 0.42, 0], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('road_mr', 'Wheel MR', 'tire', [0.42, 0.5, 0.34], [1.52, 0.42, 0], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('road_bl', 'Wheel BL', 'tire', [0.42, 0.5, 0.34], [-1.52, 0.42, 1.8], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('road_br', 'Wheel BR', 'tire', [0.42, 0.5, 0.34], [1.52, 0.42, 1.8], [0, 0, Math.PI / 2], 4, 'wheel'),
      part('turret', 'Composite Turret', 'extrude_bevel', [2.15, 0.82, 2.55], [0, 1.82, 0.15], [0, 0, 0], 0, 'turret_yaw'),
      part('barrel', '120mm Rail-Cannon', 'cylinder', [0.13, 0.16, 3.6], [0, 0.05, -2.55], [Math.PI / 2, 0, 0], 1, 'barrel_pitch', 'turret'),
      part('muzzle', 'Muzzle Brake', 'box', [0.38, 0.34, 0.52], [0, 0.05, -4.2], [0, 0, 0], 2, 'static', 'turret'),
      part('optic', 'Thermal Sight', 'box', [0.45, 0.32, 0.45], [0.55, 0.55, -0.55], [0, 0, 0], 6, 'eye_scan', 'turret'),
      part('vent_l', 'Engine Vent L', 'box', [0.65, 0.14, 0.95], [-0.62, 1.54, 1.95], [0, 0, 0], 6),
      part('vent_r', 'Engine Vent R', 'box', [0.65, 0.14, 0.95], [0.62, 1.54, 1.95], [0, 0, 0], 6),
    ],
  };
}

// ---------- CREATURES ----------

function buildDragon(): ArchetypeBuildResult {
  return {
    category: 'creature',
    description: 'Sculpted armored dragon with smooth lofted chest, curved horned skull, glowing elemental core, and sweeping tapered wings.',
    controlsHint: 'Click Operate → Rail Barrage or shoot with F',
    maxHp: 440,
    physics: { mass: 6400, restitution: 0.14, friction: 0.82, collider: 'box', halfExtents: [2.8, 2.4, 3.6], radius: 3.4, isStatic: false, isDrivable: false, maxSpeed: 16, turnRate: 1.5, jumpImpulse: 12 },
    animation: { idleMode: 'stalk', speed: 1.0, amplitude: 0.28 },
    audio: { engineType: 'creature_bass', baseFreq: 64, modRate: 2.8, volume: 0.18 },
    script: `on interact {\n  spawnSpark(24)\n  playTone(110, 0.35)\n  setStatus("Elemental Breath Charged")\n}`,
    parts: [
      part('torso', 'Sculpted Torso', 'hull_smooth', [1.55, 1.38, 3.8], [0, 1.92, 0], [-0.1, 0, 0], 0),
      part('belly_core', 'Elemental Core', 'sphere', [0.58, 0.44, 0.72], [0, 1.62, -0.58], [0, 0, 0], 6, 'beacon'),
      part('neck_1', 'Neck Base', 'hull_smooth', [0.95, 0.92, 2.15], [0, 2.62, -1.52], [0.52, 0, 0], 0),
      part('head', 'Sculpted Skull', 'hull_smooth', [0.85, 0.62, 1.65], [0, 3.35, -2.42], [0.06, 0, 0], 0, 'jaw'),
      part('snout', 'Snout Crest', 'cone', [0.3, 0.95, 0.3], [0, 3.32, -3.28], [-Math.PI / 2, 0, 0], 0),
      part('eye_l', 'Glowing Eye L', 'sphere', [0.12, 0.1, 0.12], [-0.32, 3.52, -2.68], [0, 0, 0], 6, 'eye_scan'),
      part('eye_r', 'Glowing Eye R', 'sphere', [0.12, 0.1, 0.12], [0.32, 3.52, -2.68], [0, 0, 0], 6, 'eye_scan'),
      part('horn_l', 'Swept Horn L', 'crystal_shard', [0.14, 1.25, 0.14], [-0.3, 3.85, -1.92], [-0.95, 0, 0.2], 5),
      part('horn_r', 'Swept Horn R', 'crystal_shard', [0.14, 1.25, 0.14], [0.3, 3.85, -1.92], [-0.95, 0, -0.2], 5),
      part('wing_l', 'Port Swept Wing', 'wing_swept', [4.2, 0.11, 2.05], [-2.5, 2.55, 0.05], [0.18, 0.22, 0.28], 0, 'wing_l'),
      part('wing_r', 'Starboard Swept Wing', 'wing_swept', [4.2, 0.11, 2.05], [2.5, 2.55, 0.05], [0.18, Math.PI - 0.22, -0.28], 0, 'wing_r'),
      part('spar_l', 'Wing Bone L', 'capsule', [0.12, 3.5, 0.12], [-2.05, 2.95, -0.35], [0, 0.22, 1.28], 5),
      part('spar_r', 'Wing Bone R', 'capsule', [0.12, 3.5, 0.12], [2.05, 2.95, -0.35], [0, -0.22, -1.28], 5),
      part('tail_1', 'Tail Segment A', 'hull_smooth', [0.85, 0.78, 2.45], [0, 1.52, 1.85], [0.22, 0, 0], 0),
      part('tail_2', 'Tail Segment B', 'hull_smooth', [0.55, 0.5, 2.25], [0, 1.05, 3.45], [0.14, 0, 0], 0),
      part('tail_tip', 'Tail Fin', 'crystal_shard', [0.26, 1.1, 0.26], [0, 0.88, 4.55], [Math.PI / 2, 0, 0], 5),
      part('leg_fl', 'Front Leg L', 'mech_leg_seg', [0.38, 1.78, 0.38], [-0.62, 0.92, -0.82], [0.12, 0, -0.08], 0, 'leg_fl'),
      part('leg_fr', 'Front Leg R', 'mech_leg_seg', [0.38, 1.78, 0.38], [0.62, 0.92, -0.82], [0.12, 0, 0.08], 0, 'leg_fr'),
      part('leg_bl', 'Hind Leg L', 'mech_leg_seg', [0.46, 1.85, 0.46], [-0.68, 0.94, 0.88], [-0.14, 0, -0.08], 0, 'leg_bl'),
      part('leg_br', 'Hind Leg R', 'mech_leg_seg', [0.46, 1.85, 0.46], [0.68, 0.94, 0.88], [-0.14, 0, 0.08], 0, 'leg_br'),
    ],
  };
}

function buildSpiderMech(): ArchetypeBuildResult {
  const legs: BlueprintPart[] = [];
  const roles: Array<[BlueprintPart['role'], number, number, number]> = [
    ['leg_fl', -1, -1.35, -0.52], ['leg_fr', 1, -1.35, 0.52],
    ['leg_ml', -1, 0, 0], ['leg_mr', 1, 0, 0],
    ['leg_bl', -1, 1.35, 0.52], ['leg_br', 1, 1.35, -0.52],
  ];
  roles.forEach(([role, side, zOff, yaw], idx) => {
    legs.push(
      part(`femur_${idx}`, `Femur ${idx + 1}`, 'mech_leg_seg', [0.38, 2.6, 0.38], [side * 2.25, 3.0, zOff], [0, yaw, side * -1.1], 1, role),
      part(`knee_${idx}`, `Knee Servo ${idx + 1}`, 'cylinder', [0.36, 0.36, 0.42], [side * 3.35, 3.45, zOff], [Math.PI / 2, 0, 0], 5, role),
      part(`tibia_${idx}`, `Lower Strut ${idx + 1}`, 'mech_leg_seg', [0.26, 3.6, 0.26], [side * 3.85, 1.72, zOff], [0, yaw, side * 0.22], 0, role),
      part(`foot_${idx}`, `Foot Pad ${idx + 1}`, 'cylinder', [0.38, 0.54, 0.22], [side * 4.2, 0.11, zOff], [0, 0, 0], 2, role)
    );
  });
  return {
    category: 'creature',
    description: 'Armored six-legged autonomous war strider with scanning plasma optic, dorsal radar, and hydraulic piston legs.',
    controlsHint: 'Operate tab → Rail Barrage · Shoot with F',
    maxHp: 520,
    physics: { mass: 11800, restitution: 0.08, friction: 0.9, collider: 'cylinder', halfExtents: [3.2, 2.8, 3.2], radius: 3.2, isStatic: false, isDrivable: false, maxSpeed: 12, turnRate: 1.2, jumpImpulse: 0 },
    animation: { idleMode: 'stalk', speed: 1.0, amplitude: 0.3 },
    audio: { engineType: 'mech_heavy', baseFreq: 56, modRate: 2.2, volume: 0.18 },
    script: `on interact {\n  spawnSpark(22)\n  playTone(130, 0.25)\n}`,
    parts: [
      part('carapace', 'Armored Carapace', 'lathe_dome', [2.25, 1.55, 2.25], [0, 2.95, 0], [0, 0, 0], 0),
      part('ring_mid', 'Reactor Collar', 'ring', [2.05, 0.14, 2.05], [0, 2.85, 0], [0, 0, 0], 1),
      part('core_vent', 'Belly Reactor', 'sphere', [0.95, 0.55, 0.95], [0, 2.38, 0], [0, 0, 0], 6, 'beacon'),
      part('visor', 'Scan Visor', 'armor_plate', [1.9, 0.44, 0.6], [0, 3.45, -1.85], [0, 0, 0], 1),
      part('eye', 'Plasma Optic', 'sphere', [0.34, 0.26, 0.3], [0, 3.45, -2.14], [0, 0, 0], 6, 'eye_scan'),
      part('turret', 'Top Weapon Pod', 'armor_plate', [1.15, 0.55, 1.4], [0, 4.7, 0.2], [0, 0, 0], 2, 'turret_yaw'),
      part('radar', 'Telemetry Array', 'wing_swept', [2.1, 0.12, 0.35], [0, 0.55, 0], [0, 0, 0], 5, 'radar', 'turret'),
      ...legs,
    ],
  };
}

function buildBipedMech(): ArchetypeBuildResult {
  return {
    category: 'creature',
    description: 'Heavy bipedal combat mech with armored torso, glowing cockpit visor, rail-arm, and articulated stride.',
    controlsHint: 'Operate tab → Rail Barrage · Shoot with F',
    maxHp: 380,
    physics: { mass: 7600, restitution: 0.1, friction: 0.88, collider: 'box', halfExtents: [1.9, 2.8, 1.6], radius: 2.3, isStatic: false, isDrivable: false, maxSpeed: 13, turnRate: 1.5, jumpImpulse: 8 },
    animation: { idleMode: 'stalk', speed: 1.0, amplitude: 0.22 },
    audio: { engineType: 'mech_heavy', baseFreq: 68, modRate: 2.6, volume: 0.16 },
    script: `on interact {\n  spawnSpark(18)\n}`,
    parts: [
      part('pelvis', 'Hip Chassis', 'extrude_bevel', [1.85, 0.65, 1.25], [0, 2.45, 0], [0, 0, 0], 1),
      part('torso', 'Armored Torso', 'armor_plate', [2.45, 1.85, 1.75], [0, 3.65, -0.05], [0.06, 0, 0], 0),
      part('chest_core', 'Arc Core', 'cylinder', [0.38, 0.38, 0.25], [0, 3.68, -0.92], [Math.PI / 2, 0, 0], 6, 'beacon'),
      part('head', 'Sensor Head', 'extrude_bevel', [0.85, 0.62, 0.92], [0, 4.92, -0.15], [0, 0, 0], 0, 'turret_yaw'),
      part('visor', 'Visor Strip', 'box', [0.76, 0.16, 0.14], [0, 0.02, -0.45], [0, 0, 0], 6, 'eye_scan', 'head'),
      part('sh_l', 'Pauldron L', 'armor_plate', [1.05, 0.95, 1.4], [-1.72, 4.18, 0], [0, 0, 0.2], 5),
      part('sh_r', 'Pauldron R', 'armor_plate', [1.05, 0.95, 1.4], [1.72, 4.18, 0], [0, 0, -0.2], 5),
      part('arm_l', 'Forearm L', 'mech_leg_seg', [0.42, 1.75, 0.42], [-1.88, 2.85, -0.25], [0.35, 0, 0], 2),
      part('arm_r', 'Rail-Arm R', 'mech_leg_seg', [0.42, 1.75, 0.42], [1.88, 2.85, -0.25], [0.48, 0, 0], 2),
      part('gun_r', 'Autocannon', 'cylinder', [0.14, 0.16, 1.85], [1.88, 2.55, -1.35], [Math.PI / 2, 0, 0], 1),
      part('leg_l', 'Thigh L', 'mech_leg_seg', [0.54, 1.35, 0.54], [-0.72, 1.72, 0], [-0.08, 0, 0], 0, 'leg_fl'),
      part('leg_r', 'Thigh R', 'mech_leg_seg', [0.54, 1.35, 0.54], [0.72, 1.72, 0], [0.08, 0, 0], 0, 'leg_fr'),
      part('shin_l', 'Shin L', 'mech_leg_seg', [0.48, 1.25, 0.52], [-0.72, 0.72, 0.1], [0.08, 0, 0], 1, 'leg_fl'),
      part('shin_r', 'Shin R', 'mech_leg_seg', [0.48, 1.25, 0.52], [0.72, 0.72, -0.1], [-0.08, 0, 0], 1, 'leg_fr'),
      part('foot_l', 'Foot L', 'extrude_bevel', [0.74, 0.24, 1.25], [-0.72, 0.12, -0.18], [0, 0, 0], 2),
      part('foot_r', 'Foot R', 'extrude_bevel', [0.74, 0.24, 1.25], [0.72, 0.12, -0.18], [0, 0, 0], 2),
    ],
  };
}

function buildQuadruped(prompt: string): ArchetypeBuildResult {
  const isCat = /\b(cat|kitty|kitten|tiger|lion|panther|leopard)\b/i.test(prompt);
  const isHorse = /\b(horse|stallion|unicorn|pony)\b/i.test(prompt);
  const neckY = isHorse ? 2.15 : 1.52;
  const neckLen = isHorse ? 1.5 : 0.8;
  return {
    category: 'creature',
    description: isHorse ? 'Sculpted graceful horse with flowing mane, long legs, and raised neck.' : 'Sculpted agile quadruped creature with pointed ears, snout, articulated legs, and sweeping tail.',
    controlsHint: 'Click to inspect · Edit scale or animate in Script tab',
    maxHp: 180,
    physics: { mass: isHorse ? 520 : 60, restitution: 0.2, friction: 0.85, collider: 'box', halfExtents: [0.65, 0.9, 1.25], radius: 1.25, isStatic: false, isDrivable: false, maxSpeed: 12, turnRate: 2.0, jumpImpulse: 8 },
    animation: { idleMode: 'stalk', speed: 1.2, amplitude: 0.16 },
    audio: { engineType: 'creature_bass', baseFreq: 140, modRate: 2, volume: 0.08 },
    script: `on interact {\n  spawnSpark(6)\n}`,
    parts: [
      part('torso', 'Sculpted Body', 'hull_smooth', [0.95, 0.88, isHorse ? 2.8 : 2.1], [0, isHorse ? 1.55 : 1.15, 0], [0, 0, 0], 0),
      part('neck', 'Neck', 'hull_smooth', [0.55, 0.55, neckLen], [0, neckY - 0.15, isHorse ? -1.2 : -0.95], [isHorse ? 0.72 : 0.45, 0, 0], 0),
      part('head', 'Head', 'hull_smooth', [0.58, 0.52, isHorse ? 1.1 : 0.82], [0, isHorse ? 2.55 : 1.65, isHorse ? -1.62 : -1.28], [0.18, 0, 0], 0, 'jaw'),
      part('snout', 'Snout', 'cone', [0.22, isHorse ? 0.55 : 0.32, 0.22], [0, isHorse ? 2.42 : 1.6, isHorse ? -2.18 : -1.68], [-Math.PI / 2 - 0.2, 0, 0], 2),
      part('ear_l', 'Ear L', 'cone', [0.11, isCat ? 0.3 : 0.36, 0.11], [-0.22, isHorse ? 2.95 : 2.02, isHorse ? -1.45 : -1.18], [-0.2, 0, 0.22], 5),
      part('ear_r', 'Ear R', 'cone', [0.11, isCat ? 0.3 : 0.36, 0.11], [0.22, isHorse ? 2.95 : 2.02, isHorse ? -1.45 : -1.18], [-0.2, 0, -0.22], 5),
      part('eye_l', 'Eye L', 'sphere', [0.06, 0.06, 0.06], [-0.2, isHorse ? 2.68 : 1.74, isHorse ? -1.85 : -1.5], [0, 0, 0], 6, 'eye_scan'),
      part('eye_r', 'Eye R', 'sphere', [0.06, 0.06, 0.06], [0.2, isHorse ? 2.68 : 1.74, isHorse ? -1.85 : -1.5], [0, 0, 0], 6, 'eye_scan'),
      part('leg_fl', 'Leg FL', 'capsule', [0.14, isHorse ? 1.45 : 1.0, 0.14], [-0.34, isHorse ? 0.72 : 0.5, -0.78], [0, 0, 0], 0, 'leg_fl'),
      part('leg_fr', 'Leg FR', 'capsule', [0.14, isHorse ? 1.45 : 1.0, 0.14], [0.34, isHorse ? 0.72 : 0.5, -0.78], [0, 0, 0], 0, 'leg_fr'),
      part('leg_bl', 'Leg BL', 'capsule', [0.15, isHorse ? 1.45 : 1.0, 0.15], [-0.34, isHorse ? 0.72 : 0.5, 0.78], [0, 0, 0], 0, 'leg_bl'),
      part('leg_br', 'Leg BR', 'capsule', [0.15, isHorse ? 1.45 : 1.0, 0.15], [0.34, isHorse ? 0.72 : 0.5, 0.78], [0, 0, 0], 0, 'leg_br'),
      part('tail', 'Tail', 'capsule', [0.1, isHorse ? 1.4 : 1.15, 0.1], [0, isHorse ? 1.25 : 1.32, isHorse ? 1.5 : 1.22], [isCat ? -0.45 : 0.7, 0, 0], 5, 'wing_r'),
    ],
  };
}

function buildShark(): ArchetypeBuildResult {
  return {
    category: 'creature',
    description: 'Hydrodynamic apex shark with smooth streamlined body, iconic dorsal fin, pectoral wings, and crescent tail.',
    controlsHint: 'Hovers & patrols seamlessly across the proving pad',
    maxHp: 220,
    physics: { mass: 1200, restitution: 0.2, friction: 0.75, collider: 'box', halfExtents: [1.1, 0.9, 2.8], radius: 2.3, isStatic: false, isDrivable: false, maxSpeed: 18, turnRate: 2.0, jumpImpulse: 8 },
    animation: { idleMode: 'hover', speed: 1.4, amplitude: 0.3 },
    audio: { engineType: 'creature_bass', baseFreq: 52, modRate: 1.8, volume: 0.1 },
    script: `on tick(dt) {\n  rotate(0, dt * 0.35, 0)\n}`,
    parts: [
      part('body', 'Hydrodynamic Torso', 'hull_smooth', [1.55, 1.3, 5.4], [0, 2.1, 0], [0, 0, 0], 0),
      part('dorsal', 'Dorsal Fin', 'wing_swept', [1.25, 0.14, 0.95], [0, 3.05, 0.25], [0, -Math.PI / 2, Math.PI / 2 - 0.18], 0),
      part('pec_l', 'Pectoral Fin L', 'wing_swept', [1.85, 0.12, 0.95], [-1.15, 1.82, -0.35], [0, 0.2, -0.25], 2, 'wing_l'),
      part('pec_r', 'Pectoral Fin R', 'wing_swept', [1.85, 0.12, 0.95], [1.15, 1.82, -0.35], [0, Math.PI - 0.2, 0.25], 2, 'wing_r'),
      part('tail_up', 'Tail Fluke Upper', 'wing_swept', [1.55, 0.12, 0.72], [0, 2.6, 2.75], [0, -Math.PI / 2, Math.PI / 2 - 0.25], 0),
      part('tail_lo', 'Tail Fluke Lower', 'wing_swept', [1.05, 0.1, 0.55], [0, 1.72, 2.68], [0, Math.PI / 2, -Math.PI / 2 + 0.35], 0),
      part('eye_l', 'Eye L', 'sphere', [0.09, 0.09, 0.09], [-0.46, 2.25, -1.75], [0, 0, 0], 6),
      part('eye_r', 'Eye R', 'sphere', [0.09, 0.09, 0.09], [0.46, 2.25, -1.75], [0, 0, 0], 6),
    ],
  };
}

function buildDinosaur(): ArchetypeBuildResult {
  return {
    category: 'creature',
    description: 'Apex T-Rex predator with massive jawed skull, counter-balance tail, clawed forearms, and thunderous hind legs.',
    controlsHint: 'Operate tab → Rail Barrage · Shoot with F',
    maxHp: 460,
    physics: { mass: 7800, restitution: 0.1, friction: 0.88, collider: 'box', halfExtents: [1.8, 2.8, 3.2], radius: 2.8, isStatic: false, isDrivable: false, maxSpeed: 14, turnRate: 1.4, jumpImpulse: 8 },
    animation: { idleMode: 'stalk', speed: 0.95, amplitude: 0.24 },
    audio: { engineType: 'creature_bass', baseFreq: 48, modRate: 1.9, volume: 0.22 },
    script: `on interact {\n  spawnSpark(16)\n  playTone(72, 0.45)\n}`,
    parts: [
      part('torso', 'Barrel Torso', 'hull_smooth', [1.7, 1.55, 3.4], [0, 2.75, 0], [-0.28, 0, 0], 0),
      part('neck', 'Thick Neck', 'hull_smooth', [0.98, 1.05, 1.65], [0, 3.5, -1.45], [0.45, 0, 0], 0),
      part('skull', 'Apex Skull', 'extrude_bevel', [1.05, 0.82, 1.95], [0, 4.18, -2.35], [0.1, 0, 0], 0, 'jaw'),
      part('jaw', 'Lower Jaw', 'extrude_bevel', [0.85, 0.36, 1.65], [0, 3.72, -2.28], [0.22, 0, 0], 2, 'jaw'),
      part('eye_l', 'Eye L', 'sphere', [0.11, 0.1, 0.11], [-0.48, 4.35, -2.25], [0, 0, 0], 6, 'eye_scan'),
      part('eye_r', 'Eye R', 'sphere', [0.11, 0.1, 0.11], [0.48, 4.35, -2.25], [0, 0, 0], 6, 'eye_scan'),
      part('tail', 'Heavy Tail', 'hull_smooth', [1.0, 0.9, 4.2], [0, 2.52, 2.75], [0.12, 0, 0], 0),
      part('arm_l', 'Forearm L', 'capsule', [0.12, 0.72, 0.12], [-0.7, 2.45, -1.25], [0.75, 0, 0], 2),
      part('arm_r', 'Forearm R', 'capsule', [0.12, 0.72, 0.12], [0.7, 2.45, -1.25], [0.75, 0, 0], 2),
      part('leg_l', 'Thigh L', 'mech_leg_seg', [0.68, 2.45, 0.72], [-0.78, 1.38, 0.15], [0.06, 0, 0], 0, 'leg_fl'),
      part('leg_r', 'Thigh R', 'mech_leg_seg', [0.68, 2.45, 0.72], [0.78, 1.38, 0.15], [-0.06, 0, 0], 0, 'leg_fr'),
      part('foot_l', 'Claw Foot L', 'extrude_bevel', [0.78, 0.28, 1.25], [-0.78, 0.14, -0.18], [0, 0, 0], 2),
      part('foot_r', 'Claw Foot R', 'extrude_bevel', [0.78, 0.28, 1.25], [0.78, 0.14, -0.18], [0, 0, 0], 2),
    ],
  };
}

function buildBird(): ArchetypeBuildResult {
  return {
    category: 'creature',
    description: 'Majestic soaring raptor with smooth streamlined body, golden hooked beak, fan tail, and wide swept wings.',
    controlsHint: 'Hovers & glides smoothly above the arena',
    maxHp: 140,
    physics: { mass: 120, restitution: 0.25, friction: 0.6, collider: 'box', halfExtents: [2.2, 0.8, 1.4], radius: 1.9, isStatic: false, isDrivable: false, maxSpeed: 24, turnRate: 2.5, jumpImpulse: 12 },
    animation: { idleMode: 'hover', speed: 1.6, amplitude: 0.35 },
    audio: { engineType: 'synth_pad', baseFreq: 420, modRate: 3, volume: 0.08 },
    script: `on tick(dt) {}`,
    parts: [
      part('body', 'Avian Body', 'hull_smooth', [0.85, 0.78, 2.1], [0, 2.8, 0], [0.18, 0, 0], 0),
      part('head', 'Head', 'sphere', [0.36, 0.36, 0.42], [0, 3.18, -0.95], [0, 0, 0], 0),
      part('beak', 'Hooked Beak', 'cone', [0.14, 0.48, 0.14], [0, 3.1, -1.32], [-Math.PI / 2 - 0.35, 0, 0], 5),
      part('wing_l', 'Wing L', 'wing_swept', [3.2, 0.1, 1.35], [-1.75, 2.95, 0.05], [0.1, 0.12, 0.16], 2, 'wing_l'),
      part('wing_r', 'Wing R', 'wing_swept', [3.2, 0.1, 1.35], [1.75, 2.95, 0.05], [0.1, Math.PI - 0.12, -0.16], 2, 'wing_r'),
      part('tail', 'Tail Fan', 'wing_swept', [1.3, 0.08, 1.15], [0, 2.65, 1.25], [0, Math.PI / 2, 0], 5),
      part('eye_l', 'Eye L', 'sphere', [0.06, 0.06, 0.06], [-0.24, 3.24, -1.16], [0, 0, 0], 6),
      part('eye_r', 'Eye R', 'sphere', [0.06, 0.06, 0.06], [0.24, 3.24, -1.16], [0, 0, 0], 6),
    ],
  };
}

// ---------- WEAPONS / TECH / MUSIC ----------

function buildSword(prompt: string): ArchetypeBuildResult {
  const isAxe = /\b(axe|halberd|hammer|mjolnir)\b/i.test(prompt);
  return {
    category: 'weapon',
    description: isAxe ? 'Sculpted mythic battle-axe with beveled twin blades, wrapped grip, and glowing rune core.' : 'Legendary forged blade with diamond-beveled steel edge, ornate crossguard, wrapped hilt, and glowing fuller core.',
    controlsHint: 'Click to inspect, scale, or duplicate',
    maxHp: 220,
    physics: { mass: 45, restitution: 0.25, friction: 0.72, collider: 'box', halfExtents: [0.9, 2.8, 0.4], radius: 1.5, isStatic: false, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'bob', speed: 1.1, amplitude: 0.18 },
    audio: { engineType: 'synth_pad', baseFreq: 320, modRate: 2, volume: 0.08 },
    script: `on interact {\n  spawnSpark(22)\n  playTone(880, 0.22)\n}`,
    parts: [
      part('pedestal', 'Display Pedestal', 'cylinder', [1.1, 1.35, 0.45], [0, 0.22, 0], [0, 0, 0], 2),
      part('hilt', 'Wrapped Grip', 'cylinder', [0.1, 0.11, 1.15], [0, 1.25, 0], [0, 0, 0], 4),
      part('pommel', 'Balanced Pommel', 'sphere', [0.22, 0.2, 0.22], [0, 0.65, 0], [0, 0, 0], 5),
      ...(isAxe
        ? [
            part('shaft', 'Forged Haft', 'cylinder', [0.09, 0.1, 3.2], [0, 2.1, 0], [0, 0, 0], 1),
            part('blade_l', 'Axe Edge L', 'wing_swept', [1.35, 0.14, 1.55], [-0.68, 3.3, 0], [Math.PI / 2, 0, Math.PI], 0),
            part('blade_r', 'Axe Edge R', 'wing_swept', [1.35, 0.14, 1.55], [0.68, 3.3, 0], [Math.PI / 2, 0, 0], 0),
            part('core', 'Rune Core', 'sphere', [0.24, 0.24, 0.24], [0, 3.3, 0], [0, 0, 0], 6, 'beacon'),
            part('spike', 'Crown Spike', 'crystal_shard', [0.16, 0.9, 0.16], [0, 4.1, 0], [0, 0, 0], 5),
          ]
        : [
            part('guard', 'Ornate Crossguard', 'armor_plate', [1.55, 0.22, 0.34], [0, 1.88, 0], [0, 0, 0], 5),
            part('gem', 'Guard Core', 'sphere', [0.14, 0.14, 0.18], [0, 1.88, 0], [0, 0, 0], 6, 'beacon'),
            part('blade', 'Beveled Steel Blade', 'armor_plate', [0.36, 3.2, 0.08], [0, 3.55, 0], [0, 0, 0], 0),
            part('fuller', 'Energy Fuller', 'box', [0.07, 2.6, 0.11], [0, 3.35, 0], [0, 0, 0], 6),
            part('tip', 'Forged Blade Tip', 'crystal_shard', [0.22, 0.95, 0.08], [0, 5.5, 0], [0, 0, 0], 0),
            part('quillon_l', 'Quillon L', 'cone', [0.1, 0.42, 0.1], [-0.88, 1.98, 0], [0, 0, 1.25], 5),
            part('quillon_r', 'Quillon R', 'cone', [0.1, 0.42, 0.1], [0.88, 1.98, 0], [0, 0, -1.25], 5),
          ]),
    ],
  };
}

function buildGamingPC(): ArchetypeBuildResult {
  return {
    category: 'machine',
    description: 'Full custom battlestation gaming PC with tempered-glass RGB tower, dual curved displays, desk, mechanical keyboard, and glowing fans.',
    controlsHint: 'Click to inspect · Glowing live screen & RGB fan cores',
    maxHp: 140,
    physics: { mass: 85, restitution: 0.1, friction: 0.9, collider: 'box', halfExtents: [2.1, 1.3, 1.1], radius: 1.9, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'pulse', speed: 1.5, amplitude: 0.15 },
    audio: { engineType: 'synth_pad', baseFreq: 180, modRate: 6, volume: 0.08 },
    script: `on interact {\n  spawnSpark(8)\n  playTone(540, 0.12)\n}`,
    parts: [
      part('desk', 'Carbon Gaming Desk', 'extrude_bevel', [4.2, 0.14, 1.75], [0, 1.32, 0], [0, 0, 0], 2),
      part('leg_l', 'Desk Frame L', 'box', [0.14, 1.3, 1.4], [-1.85, 0.65, 0], [0, 0, 0], 1),
      part('leg_r', 'Desk Frame R', 'box', [0.14, 1.3, 1.4], [1.85, 0.65, 0], [0, 0, 0], 1),
      part('rgb_edge', 'Desk Neon Strip', 'box', [4.1, 0.05, 0.06], [0, 1.31, 0.88], [0, 0, 0], 6),
      // Glass PC Tower with visible glowing GPU & 3 RGB intake fans
      part('case_body', 'Full-Tower Chassis', 'extrude_bevel', [0.68, 1.38, 1.25], [1.45, 2.08, -0.08], [0, 0, 0], 1),
      part('case_glass', 'Tempered Glass', 'box', [0.05, 1.18, 1.06], [1.1, 2.08, -0.08], [0, 0, 0], 3),
      part('fan_1', 'RGB Fan Top', 'ring', [0.16, 0.03, 0.16], [1.45, 2.45, 0.56], [0, 0, 0], 6, 'rotor'),
      part('fan_2', 'RGB Fan Mid', 'ring', [0.16, 0.03, 0.16], [1.45, 2.08, 0.56], [0, 0, 0], 6, 'rotor'),
      part('fan_3', 'RGB Fan Bot', 'ring', [0.16, 0.03, 0.16], [1.45, 1.71, 0.56], [0, 0, 0], 6, 'rotor'),
      part('gpu', 'RTX GPU Block', 'box', [0.34, 0.14, 0.72], [1.38, 1.98, -0.05], [0, 0, 0], 5),
      // Dual curved ultrawide monitors
      part('stand_m', 'Monitor Arm', 'cylinder', [0.06, 0.08, 0.72], [-0.45, 1.75, -0.48], [0, 0, 0], 1),
      part('mon_l', 'Ultrawide Display', 'box', [1.95, 0.92, 0.08], [-0.45, 2.22, -0.42], [0, 0.06, 0], 1),
      part('scr_l', 'Live Display Panel', 'box', [1.82, 0.8, 0.04], [-0.45, 2.22, -0.37], [0, 0.06, 0], 6),
      part('mon_r', 'Vertical Side Monitor', 'box', [0.76, 1.24, 0.08], [-1.72, 2.28, -0.18], [0, 0.36, 0], 1),
      part('scr_r', 'Side Stream Screen', 'box', [0.66, 1.12, 0.04], [-1.7, 2.28, -0.13], [0, 0.36, 0], 6),
      // Peripherals
      part('keyboard', 'RGB Mechanical KB', 'box', [1.05, 0.08, 0.36], [-0.45, 1.43, 0.32], [0, 0, 0], 2),
      part('mouse', 'Wireless Mouse', 'hull_smooth', [0.18, 0.1, 0.28], [0.42, 1.43, 0.34], [0, 0, 0], 6),
      part('headset', 'Headset Stand', 'torus', [0.16, 0.03, 0.16], [0.75, 1.72, -0.25], [0, 0, 0], 5),
    ],
  };
}

function buildGuitar(): ArchetypeBuildResult {
  return {
    category: 'prop',
    description: 'Sculpted electric guitar with contoured double-cutaway body, humbucker pickups, fretted neck, headstock, and glowing LED trim.',
    controlsHint: 'Click to inspect · Interact to strum chord',
    maxHp: 90,
    physics: { mass: 12, restitution: 0.25, friction: 0.7, collider: 'box', halfExtents: [0.8, 2.1, 0.4], radius: 1.2, isStatic: false, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'bob', speed: 1.1, amplitude: 0.14 },
    audio: { engineType: 'synth_pad', baseFreq: 220, modRate: 4, volume: 0.14 },
    script: `on interact {\n  playTone(330, 0.35)\n  spawnSpark(8)\n}`,
    parts: [
      part('stand', 'Floor Stand', 'cylinder', [0.75, 0.9, 0.16], [0, 0.08, 0], [0, 0, 0], 1),
      part('body_lo', 'Lower Body Bout', 'extrude_bevel', [1.45, 0.24, 1.25], [0, 1.15, 0], [Math.PI / 2, 0, 0], 0),
      part('body_hi', 'Upper Cutaway', 'hull_smooth', [1.18, 0.28, 1.18], [0, 1.85, 0], [Math.PI / 2, 0, 0], 0),
      part('pickguard', 'Pickguard Plate', 'armor_plate', [0.95, 0.08, 1.1], [0.1, 1.35, 0.14], [Math.PI / 2, 0, 0], 5),
      part('bridge', 'Bridge Pickup', 'box', [0.56, 0.18, 0.08], [0, 1.05, 0.18], [0, 0, 0], 1),
      part('neck_pu', 'Neck Pickup', 'box', [0.56, 0.18, 0.08], [0, 1.55, 0.18], [0, 0, 0], 1),
      part('neck', 'Maple Fretboard', 'box', [0.28, 2.55, 0.1], [0, 3.2, 0.06], [0, 0, 0], 2),
      part('headstock', 'Angled Headstock', 'armor_plate', [0.46, 0.72, 0.12], [0.06, 4.72, 0.04], [-0.14, 0, -0.1], 0),
      part('knob_1', 'Tone Knob', 'cylinder', [0.07, 0.07, 0.1], [0.48, 0.88, 0.18], [Math.PI / 2, 0, 0], 6),
      part('knob_2', 'Vol Knob', 'cylinder', [0.07, 0.07, 0.1], [0.34, 0.74, 0.18], [Math.PI / 2, 0, 0], 6),
      part('strings', 'Glow Accent Strip', 'box', [0.06, 3.6, 0.05], [0, 2.75, 0.15], [0, 0, 0], 6),
    ],
  };
}

function buildTurret(): ArchetypeBuildResult {
  return {
    category: 'weapon',
    description: 'Automated point-defense railgun turret with twin accelerator barrels, tracking optic, and reinforced tripod.',
    controlsHint: 'Click to inspect · Operate → Fire',
    maxHp: 260,
    physics: { mass: 2200, restitution: 0.08, friction: 0.92, collider: 'cylinder', halfExtents: [1.5, 1.6, 1.5], radius: 1.5, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'radar', speed: 1.2, amplitude: 0.5 },
    audio: { engineType: 'synth_pad', baseFreq: 160, modRate: 6, volume: 0.12 },
    script: `on interact {\n  spawnSpark(20)\n  playTone(740, 0.16)\n}`,
    parts: [
      part('pad', 'Base Plinth', 'cylinder', [1.45, 1.72, 0.36], [0, 0.18, 0], [0, 0, 0], 2),
      part('pedestal', 'Armor Pedestal', 'cylinder', [0.75, 1.05, 1.25], [0, 0.96, 0], [0, 0, 0], 1),
      part('ring', 'Yaw Bearing', 'ring', [0.92, 0.14, 0.92], [0, 1.62, 0], [0, 0, 0], 5),
      part('head', 'Turret Housing', 'armor_plate', [1.55, 0.85, 1.85], [0, 2.08, 0.1], [0, 0, 0], 0, 'turret_yaw'),
      part('rail_l', 'Rail Barrel L', 'box', [0.16, 0.22, 2.8], [-0.42, 0.04, -1.75], [0, 0, 0], 1, 'static', 'head'),
      part('rail_r', 'Rail Barrel R', 'box', [0.16, 0.22, 2.8], [0.42, 0.04, -1.75], [0, 0, 0], 1, 'static', 'head'),
      part('plasma_l', 'Coil Strip L', 'box', [0.06, 0.1, 2.3], [-0.32, 0.04, -1.75], [0, 0, 0], 6, 'static', 'head'),
      part('plasma_r', 'Coil Strip R', 'box', [0.06, 0.1, 2.3], [0.32, 0.04, -1.75], [0, 0, 0], 6, 'static', 'head'),
      part('optic', 'Tracking Sensor', 'sphere', [0.24, 0.22, 0.24], [0, 0.54, -0.58], [0, 0, 0], 6, 'eye_scan', 'head'),
      part('leg_a', 'Anchor Strut A', 'mech_leg_seg', [0.26, 1.25, 0.26], [0, 0.6, -1.25], [0.58, 0, 0], 1),
      part('leg_b', 'Anchor Strut B', 'mech_leg_seg', [0.26, 1.25, 0.26], [-1.08, 0.6, 0.62], [-0.35, 0, -0.52], 1),
      part('leg_c', 'Anchor Strut C', 'mech_leg_seg', [0.26, 1.25, 0.26], [1.08, 0.6, 0.62], [-0.35, 0, 0.52], 1),
    ],
  };
}

// ---------- MACHINES / STRUCTURES / NATURE / PROPS ----------

function buildIndustrialMachine(): ArchetypeBuildResult {
  return {
    category: 'machine',
    description: 'Working 3-axis CNC machining center with moving gantry bridge, spinning carbide spindle, billet, and live screen.',
    controlsHint: 'Operate tab → Toggle live toolpath',
    maxHp: 300,
    physics: { mass: 4800, restitution: 0.08, friction: 0.94, collider: 'box', halfExtents: [2.1, 1.8, 1.8], radius: 2.2, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'cnc_cut', speed: 1.0, amplitude: 0.55 },
    audio: { engineType: 'cnc_spindle', baseFreq: 210, modRate: 12, volume: 0.14 },
    script: `on interact {\n  spawnSpark(16)\n  playTone(520, 0.18)\n}`,
    parts: [
      part('base', 'Cast Iron Bed', 'extrude_bevel', [3.8, 0.72, 3.0], [0, 0.36, 0], [0, 0, 0], 1),
      part('deck', 'T-Slot Worktable', 'box', [2.6, 0.16, 1.9], [0, 0.82, 0], [0, 0, 0], 2, 'gantry_y'),
      part('billet', 'Machined Billet', 'extrude_bevel', [1.1, 0.42, 0.95], [0, 1.1, 0], [0, 0, 0], 0, 'workpiece'),
      part('col_l', 'Gantry Column L', 'extrude_bevel', [0.46, 2.75, 0.72], [-1.62, 2.08, -0.35], [0, 0, 0], 0),
      part('col_r', 'Gantry Column R', 'extrude_bevel', [0.46, 2.75, 0.72], [1.62, 2.08, -0.35], [0, 0, 0], 0),
      part('bridge', 'Crossbeam Rail', 'extrude_bevel', [3.65, 0.52, 0.62], [0, 3.22, -0.35], [0, 0, 0], 1),
      part('carriage', 'X-Axis Carriage', 'box', [0.76, 0.72, 0.88], [0, 2.95, 0.08], [0, 0, 0], 5, 'gantry_x'),
      part('spindle', 'High-Speed Spindle', 'cylinder', [0.16, 0.14, 0.88], [0, 2.15, 0.08], [0, 0, 0], 1, 'spindle_z'),
      part('tool', 'Carbide Endmill', 'cone', [0.06, 0.46, 0.06], [0, 1.54, 0.08], [Math.PI, 0, 0], 6, 'spindle_z'),
      part('glass', 'Safety Shield', 'box', [2.8, 1.45, 0.06], [0, 1.75, 1.42], [0, 0, 0], 3),
      part('hmi', 'Control Console', 'extrude_bevel', [0.72, 0.95, 0.34], [2.12, 1.85, 0.65], [0, -0.25, 0], 2),
      part('screen', 'HMI Display', 'box', [0.58, 0.42, 0.05], [2.1, 2.02, 0.84], [0, -0.25, 0], 6),
      part('beacon', 'Stack Light', 'cylinder', [0.09, 0.09, 0.35], [1.62, 3.68, -0.35], [0, 0, 0], 6, 'beacon'),
    ],
  };
}

function buildReactorOrPortal(): ArchetypeBuildResult {
  return {
    category: 'machine',
    description: 'High-energy containment ring with floating magnetic plasma core, rotating field coils, and armored anchor pylons.',
    controlsHint: 'Operate tab → Pulse core',
    maxHp: 380,
    physics: { mass: 6800, restitution: 0.1, friction: 0.9, collider: 'cylinder', halfExtents: [2.6, 2.8, 2.6], radius: 2.6, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'spin', speed: 1.0, amplitude: 0.9 },
    audio: { engineType: 'synth_pad', baseFreq: 96, modRate: 5, volume: 0.16 },
    script: `on interact {\n  spawnSpark(26)\n  playTone(360, 0.3)\n}`,
    parts: [
      part('base', 'Containment Plinth', 'cylinder', [2.5, 2.95, 0.48], [0, 0.24, 0], [0, 0, 0], 2),
      part('ring_outer', 'Outer Stator Ring', 'torus', [2.35, 0.28, 2.35], [0, 2.95, 0], [0, 0, 0], 1, 'rotor'),
      part('ring_glow', 'Plasma Conduit', 'torus', [2.1, 0.12, 2.1], [0, 2.95, 0], [0, 0, 0], 6, 'beacon'),
      part('core', 'Containment Core', 'sphere', [0.85, 0.85, 0.85], [0, 2.95, 0], [0, 0, 0], 6),
      part('pylon_l', 'Anchor Pylon L', 'armor_plate', [0.62, 2.4, 1.1], [-2.55, 1.55, 0], [0, 0, -0.18], 0),
      part('pylon_r', 'Anchor Pylon R', 'armor_plate', [0.62, 2.4, 1.1], [2.55, 1.55, 0], [0, 0, 0.18], 0),
      part('cap_l', 'Coil Emitter L', 'cone', [0.36, 0.72, 0.36], [-2.25, 2.75, 0], [0, 0, -Math.PI / 2], 5),
      part('cap_r', 'Coil Emitter R', 'cone', [0.36, 0.72, 0.36], [2.25, 2.75, 0], [0, 0, Math.PI / 2], 5),
      part('dish', 'Crown Resonator', 'lathe_bell', [0.72, 0.42, 0.58], [0, 5.45, 0], [Math.PI, 0, 0], 2),
      part('top_tip', 'Top Beacon', 'sphere', [0.22, 0.22, 0.22], [0, 5.8, 0], [0, 0, 0], 6),
    ],
  };
}

function buildArchitecture(prompt: string): ArchetypeBuildResult {
  if (/\b(pyramid|egypt|obelisk)\b/i.test(prompt)) {
    return {
      category: 'structure',
      description: 'Monumental stepped pyramid with gilded capstone, glowing entrance gate, and flanking obelisks.',
      controlsHint: 'Static monument · Use Edit tab to scale or arrange',
      maxHp: 950,
      physics: { mass: 45000, restitution: 0.05, friction: 0.95, collider: 'box', halfExtents: [4.2, 3.2, 4.2], radius: 4.5, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
      animation: { idleMode: 'pulse', speed: 0.8, amplitude: 0.1 },
      audio: { engineType: 'none', baseFreq: 80, modRate: 1, volume: 0 },
      script: `on interact { spawnSpark(16) }`,
      parts: [
        part('tier1', 'Lower Tier', 'extrude_bevel', [7.8, 1.1, 7.8], [0, 0.55, 0], [0, 0, 0], 0),
        part('tier2', 'Tier 2', 'extrude_bevel', [6.2, 1.1, 6.2], [0, 1.65, 0], [0, 0, 0], 0),
        part('tier3', 'Tier 3', 'extrude_bevel', [4.6, 1.1, 4.6], [0, 2.75, 0], [0, 0, 0], 0),
        part('tier4', 'Tier 4', 'extrude_bevel', [3.0, 1.1, 3.0], [0, 3.85, 0], [0, 0, 0], 2),
        part('cap', 'Gilded Capstone', 'cone', [1.65, 1.85, 1.65], [0, 5.25, 0], [0, Math.PI / 4, 0], 5),
        part('gate', 'Portal Gate', 'box', [1.4, 1.65, 0.3], [0, 0.85, 3.92], [0, 0, 0], 6),
        part('ob_l', 'Obelisk L', 'crystal_shard', [0.38, 3.2, 0.38], [-3.8, 1.6, 4.2], [0, 0, 0], 5),
        part('ob_r', 'Obelisk R', 'crystal_shard', [0.38, 3.2, 0.38], [3.8, 1.6, 4.2], [0, 0, 0], 5),
      ],
    };
  }
  if (/\b(building|skyscraper|tower|highrise|city)\b/i.test(prompt)) {
    return {
      category: 'structure',
      description: 'Modern glass skyscraper tower with stepped setbacks, illuminated floor bands, and rooftop spire beacon.',
      controlsHint: 'Static tower landmark',
      maxHp: 900,
      physics: { mass: 38000, restitution: 0.05, friction: 0.95, collider: 'box', halfExtents: [2.4, 6.0, 2.4], radius: 3.0, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
      animation: { idleMode: 'pulse', speed: 0.8, amplitude: 0.1 },
      audio: { engineType: 'none', baseFreq: 80, modRate: 1, volume: 0 },
      script: `on interact { spawnSpark(12) }`,
      parts: [
        ...Array.from({length:9},(_,i)=>{
          const upper=i>=5;
          const width=upper?2.97:3.76;
          const y=upper?7.68+(i-5)*.99:2.28+i*.97;
          return part('floor_'+i,'Floor slab '+(i+1),'box',[width,.16,width],[0,y,0],[0,0,0],2);
        }),
        ...[-1,1].flatMap(side=>[-1,0,1].map((line,i)=>
          part('mullion_'+side+'_'+i,'Vertical mullion','box',[.065,5.18,.09],[side*1.81,4.4,line*.97],[0,0,0],1)
        )),
        part('podium', 'Lobby Podium', 'extrude_bevel', [4.8, 1.8, 4.8], [0, 0.9, 0], [0, 0, 0], 2),
        part('shaft_1', 'Lower Curtain Wall', 'extrude_bevel', [3.6, 5.2, 3.6], [0, 4.4, 0], [0, 0, 0], 3),
        part('band_1', 'Sky Lobby Band', 'armor_plate', [3.85, 0.35, 3.85], [0, 7.05, 0], [0, 0, 0], 0),
        part('shaft_2', 'Upper Tower', 'extrude_bevel', [2.8, 4.4, 2.8], [0, 9.4, 0], [0, 0, 0], 3),
        part('crown', 'Mechanical Crown', 'armor_plate', [2.95, 0.8, 2.95], [0, 11.95, 0], [0, 0, 0], 1),
        part('spire', 'Antenna Spire', 'cylinder', [0.06, 0.18, 3.6], [0, 14.1, 0], [0, 0, 0], 5),
        part('beacon', 'Aviation Strobe', 'sphere', [0.22, 0.22, 0.22], [0, 15.95, 0], [0, 0, 0], 6, 'beacon'),
        part('fin_f', 'Rib F', 'box', [0.18, 9.8, 0.24], [0, 6.8, -1.84], [0, 0, 0], 1),
        part('fin_b', 'Rib B', 'box', [0.18, 9.8, 0.24], [0, 6.8, 1.84], [0, 0, 0], 1),
      ],
    };
  }
  if (/\b(house|cabin|villa|mansion|home)\b/i.test(prompt)) {
    return {
      category: 'structure',
      description: 'Modern architectural villa with cantilevered roof, panoramic glass walls, timber porch, and warm interior lights.',
      controlsHint: 'Static architectural structure',
      maxHp: 600,
      physics: { mass: 22000, restitution: 0.05, friction: 0.95, collider: 'box', halfExtents: [3.2, 2.2, 2.6], radius: 3.4, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
      animation: { idleMode: 'none', speed: 0, amplitude: 0 },
      audio: { engineType: 'none', baseFreq: 0, modRate: 0, volume: 0 },
      script: `on interact { log("Villa lights toggled") }`,
      parts: [
        part('slab', 'Deck Foundation', 'extrude_bevel', [6.8, 0.35, 5.4], [0, 0.18, 0], [0, 0, 0], 2),
        part('ground_wall', 'Main Structure', 'extrude_bevel', [5.6, 2.4, 4.0], [-0.2, 1.55, -0.2], [0, 0, 0], 0),
        part('glass_front', 'Panoramic Glass', 'box', [3.2, 2.0, 0.1], [-0.2, 1.45, 1.82], [0, 0, 0], 3),
        part('glow_inside', 'Warm Interior Core', 'box', [2.8, 1.4, 0.2], [-0.2, 1.35, 1.45], [0, 0, 0], 6),
        part('roof_1', 'Cantilever Roof', 'armor_plate', [6.8, 0.28, 5.1], [0.2, 2.86, 0.1], [0, 0, 0], 1),
        part('upper', 'Upper Loft Suite', 'extrude_bevel', [3.8, 1.9, 3.2], [0.85, 3.92, -0.35], [0, 0, 0], 0),
        part('roof_2', 'Upper Flat Roof', 'armor_plate', [4.5, 0.22, 3.9], [0.85, 4.96, -0.2], [0, 0, 0], 5),
        part('door', 'Entry Door', 'box', [0.95, 2.05, 0.14], [1.9, 1.35, 1.84], [0, 0, 0], 5),
        part('pillar', 'Steel Column', 'cylinder', [0.1, 0.1, 2.5], [-3.0, 1.6, 2.15], [0, 0, 0], 1),
      ],
    };
  }
  return {
    category: 'structure',
    description: 'Fortified armored outpost with sloped bunker walls, corner watch towers, illuminated gatehouse, and rooftop comms.',
    controlsHint: 'Static world structure · Duplicate & build',
    maxHp: 650,
    physics: { mass: 24000, restitution: 0.05, friction: 0.95, collider: 'box', halfExtents: [3.2, 2.8, 3.0], radius: 3.6, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'radar', speed: 0.9, amplitude: 0.5 },
    audio: { engineType: 'none', baseFreq: 80, modRate: 1, volume: 0 },
    script: `on interact {\n  playTone(220, 0.2)\n}`,
    parts: [
      part('plinth', 'Foundation Pad', 'extrude_bevel', [6.2, 0.55, 5.4], [0, 0.28, 0], [0, 0, 0], 2),
      part('keep', 'Central Citadel', 'extrude_bevel', [4.2, 3.3, 3.6], [0, 2.2, 0.25], [0, 0, 0], 0),
      part('tower_fl', 'Tower FL', 'cylinder', [0.76, 0.92, 4.6], [-2.55, 2.55, -1.95], [0, 0, 0], 0),
      part('tower_fr', 'Tower FR', 'cylinder', [0.76, 0.92, 4.6], [2.55, 2.55, -1.95], [0, 0, 0], 0),
      part('tower_bl', 'Tower BL', 'cylinder', [0.76, 0.92, 4.2], [-2.55, 2.35, 1.95], [0, 0, 0], 2),
      part('tower_br', 'Tower BR', 'cylinder', [0.76, 0.92, 4.2], [2.55, 2.35, 1.95], [0, 0, 0], 2),
      part('roof_fl', 'Turret Cap FL', 'cone', [0.95, 1.25, 0.95], [-2.55, 5.4, -1.95], [0, 0, 0], 5),
      part('roof_fr', 'Turret Cap FR', 'cone', [0.95, 1.25, 0.95], [2.55, 5.4, -1.95], [0, 0, 0], 5),
      part('gate', 'Armored Gate', 'box', [1.4, 2.1, 0.28], [0, 1.55, -1.65], [0, 0, 0], 1),
      part('gate_glow', 'Entry Strip', 'box', [1.62, 0.14, 0.34], [0, 2.7, -1.68], [0, 0, 0], 6),
      part('parapet', 'Roof Parapet', 'armor_plate', [4.55, 0.42, 3.9], [0, 4.0, 0.25], [0, 0, 0], 1),
      part('mast', 'Comms Spire', 'cylinder', [0.06, 0.12, 2.8], [0, 5.55, 0.4], [0, 0, 0], 1),
      part('dish', 'Radar Bar', 'wing_swept', [1.9, 0.12, 0.32], [0, 6.45, 0.4], [0, 0, 0], 5, 'radar'),
      part('beacon', 'Aviation Light', 'sphere', [0.16, 0.16, 0.16], [0, 7.02, 0.4], [0, 0, 0], 6, 'beacon'),
    ],
  };
}

function buildCrystalOrNature(prompt: string): ArchetypeBuildResult {
  if (/\bpalm\b/i.test(prompt)) {
    const fronds: BlueprintPart[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      fronds.push(part(`frond_${i}`, `Palm Frond ${i + 1}`, 'wing_swept', [2.6, 0.08, 0.72], [Math.cos(a) * 1.15, 5.2, Math.sin(a) * 1.15], [0.22, -a, -0.35], 5, 'wing_r'));
    }
    return {
      category: 'prop',
      description: 'Sunlit coastal palm tree with curved segmented trunk and radiating wind-swayed fronds.',
      controlsHint: 'Click to duplicate and scatter',
      maxHp: 120,
      physics: { mass: 800, restitution: 0.1, friction: 0.9, collider: 'cylinder', halfExtents: [1.4, 2.8, 1.4], radius: 1.4, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
      animation: { idleMode: 'sway', speed: 1.1, amplitude: 0.08 },
      audio: { engineType: 'none', baseFreq: 80, modRate: 1, volume: 0 },
      script: `on interact { spawnSpark(6) }`,
      parts: [
        part('trunk_1', 'Trunk Lower', 'cylinder', [0.28, 0.42, 2.0], [0, 1.0, 0], [0.08, 0, 0.12], 0),
        part('trunk_2', 'Trunk Mid', 'cylinder', [0.22, 0.28, 2.0], [0.24, 2.8, 0.14], [0.04, 0, 0.06], 0),
        part('trunk_3', 'Trunk Top', 'cylinder', [0.18, 0.22, 1.6], [0.3, 4.5, 0.18], [0, 0, 0], 0),
        part('crown', 'Crown Hub', 'sphere', [0.36, 0.3, 0.36], [0.3, 5.3, 0.18], [0, 0, 0], 2),
        ...fronds,
      ],
    };
  }
  if (/\b(tree|pine|oak|forest|plant|flora|bush|bonsai)\b/i.test(prompt)) {
    return {
      category: 'prop',
      description: 'Stylized conifer tree with tapered trunk, flared roots, and layered wind-swept canopy tiers.',
      controlsHint: 'Click to duplicate and scatter across the terrain',
      maxHp: 120,
      physics: { mass: 900, restitution: 0.1, friction: 0.9, collider: 'cylinder', halfExtents: [1.4, 2.6, 1.4], radius: 1.4, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
      animation: { idleMode: 'sway', speed: 0.9, amplitude: 0.08 },
      audio: { engineType: 'none', baseFreq: 80, modRate: 1, volume: 0 },
      script: `on interact { spawnSpark(6) }`,
      parts: [
        part('trunk', 'Main Trunk', 'cylinder', [0.24, 0.46, 3.2], [0, 1.6, 0], [0, 0, 0], 2),
        part('tier1', 'Lower Canopy', 'cone', [2.1, 2.2, 2.1], [0, 2.75, 0], [0, 0.2, 0], 0),
        part('tier2', 'Mid Canopy', 'cone', [1.62, 2.0, 1.62], [0, 4.05, 0], [0, 0.8, 0], 0),
        part('tier3', 'Upper Canopy', 'cone', [1.14, 1.85, 1.14], [0, 5.25, 0], [0, 1.5, 0], 0),
        part('tier4', 'Crown Tip', 'cone', [0.64, 1.45, 0.64], [0, 6.28, 0], [0, 2.1, 0], 5),
        part('root1', 'Root Flare A', 'mech_leg_seg', [0.2, 0.85, 0.2], [0.45, 0.28, 0], [0, 0, -0.78], 2),
        part('root2', 'Root Flare B', 'mech_leg_seg', [0.2, 0.85, 0.2], [-0.45, 0.28, 0], [0, 0, 0.78], 2),
        part('root3', 'Root Flare C', 'mech_leg_seg', [0.2, 0.85, 0.2], [0, 0.28, 0.45], [0.78, 0, 0], 2),
        part('root4', 'Root Flare D', 'mech_leg_seg', [0.2, 0.85, 0.2], [0, 0.28, -0.45], [-0.78, 0, 0], 2),
      ],
    };
  }
  return {
    category: 'prop',
    description: 'Resonant floating crystal cluster with faceted hexagonal shards, gyroscopic brass rings, and stone plinth.',
    controlsHint: 'Click to inspect · Trigger resonance in Operate tab',
    maxHp: 220,
    physics: { mass: 2100, restitution: 0.2, friction: 0.85, collider: 'cylinder', halfExtents: [1.5, 2.6, 1.5], radius: 1.5, isStatic: true, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'bob', speed: 1.2, amplitude: 0.28 },
    audio: { engineType: 'synth_pad', baseFreq: 220, modRate: 2.5, volume: 0.14 },
    script: `on interact {\n  spawnSpark(20)\n  playTone(660, 0.25)\n}`,
    parts: [
      part('base', 'Stone Pedestal', 'cylinder', [1.4, 1.75, 0.55], [0, 0.28, 0], [0, 0, 0], 2),
      part('spire_main', 'Main Crystal Shard', 'crystal_shard', [0.78, 4.1, 0.78], [0, 3.05, 0], [0, 0.4, 0], 6),
      part('spire_l', 'Side Shard L', 'crystal_shard', [0.46, 2.6, 0.46], [-0.92, 1.85, 0.25], [0.12, 0, 0.36], 0),
      part('spire_r', 'Side Shard R', 'crystal_shard', [0.46, 2.4, 0.46], [0.88, 1.75, -0.3], [-0.15, 0, -0.38], 0),
      part('spire_f', 'Front Shard', 'crystal_shard', [0.36, 1.9, 0.36], [0.22, 1.45, -0.85], [-0.36, 0, 0.1], 5),
      part('ring_a', 'Gyro Ring A', 'torus', [1.52, 0.08, 1.52], [0, 2.95, 0], [0.5, 0, 0.3], 1, 'rotor'),
      part('ring_b', 'Gyro Ring B', 'torus', [1.22, 0.06, 1.22], [0, 2.95, 0], [-0.6, 0.4, -0.2], 5, 'rotor'),
      part('crown', 'Apex Node', 'sphere', [0.26, 0.26, 0.26], [0, 5.4, 0], [0, 0, 0], 6, 'beacon'),
    ],
  };
}

function buildTrophyOrCrown(): ArchetypeBuildResult {
  return {
    category: 'prop',
    description: 'Sculpted championship trophy cup with pedestal plinth, twin curved handles, halo crest, and glowing gem core.',
    controlsHint: 'Click to inspect or duplicate',
    maxHp: 120,
    physics: { mass: 40, restitution: 0.25, friction: 0.75, collider: 'cylinder', halfExtents: [1.0, 1.8, 1.0], radius: 1.2, isStatic: false, isDrivable: false, maxSpeed: 0, turnRate: 0, jumpImpulse: 0 },
    animation: { idleMode: 'spin', speed: 0.8, amplitude: 0.5 },
    audio: { engineType: 'synth_pad', baseFreq: 440, modRate: 2, volume: 0.08 },
    script: `on interact { spawnSpark(28) }`,
    parts: [
      part('plinth', 'Marble Plinth', 'extrude_bevel', [1.6, 0.72, 1.6], [0, 0.36, 0], [0, 0, 0], 2),
      part('collar', 'Step Collar', 'cylinder', [0.7, 0.92, 0.26], [0, 0.85, 0], [0, 0, 0], 5),
      part('stem', 'Trophy Stem', 'cylinder', [0.2, 0.34, 0.95], [0, 1.45, 0], [0, 0, 0], 5),
      part('cup', 'Chalice Cup', 'lathe_bell', [0.98, 1.35, 0.98], [0, 2.55, 0], [0, 0, 0], 5),
      part('rim', 'Cup Rim Ring', 'ring', [0.98, 0.08, 0.98], [0, 3.2, 0], [Math.PI / 2, 0, 0], 0),
      part('handle_l', 'Handle L', 'torus', [0.46, 0.07, 0.46], [-1.05, 2.58, 0], [0, 0, 0.25], 5),
      part('handle_r', 'Handle R', 'torus', [0.46, 0.07, 0.46], [1.05, 2.58, 0], [0, 0, -0.25], 5),
      part('gem', 'Crown Core', 'crystal_shard', [0.3, 0.85, 0.3], [0, 3.72, 0], [0, 0, 0], 6, 'beacon'),
    ],
  };
}

function buildUniversalForgeUnit(): ArchetypeBuildResult {
  return {
    category: 'custom',
    description: 'Sculpted autonomous hover-craft unit — automatically upgraded with custom AI geometry in background.',
    controlsHint: 'Press E to pilot · F to fire plasma',
    maxHp: 220,
    physics: { mass: 1850, restitution: 0.22, friction: 0.82, collider: 'box', halfExtents: [1.5, 1.5, 1.6], radius: 1.7, isStatic: false, isDrivable: true, maxSpeed: 24, turnRate: 2.2, jumpImpulse: 10 },
    animation: { idleMode: 'hover', speed: 1.25, amplitude: 0.28 },
    audio: { engineType: 'turbine', baseFreq: 145, modRate: 6, volume: 0.12 },
    script: `on interact {\n  spawnSpark(16)\n  playTone(480, 0.18)\n}`,
    parts: [
      part('hull', 'Primary Shell', 'hull_smooth', [1.8, 0.92, 2.85], [0, 1.65, 0], [0, 0, 0], 0),
      part('dome', 'Sensor Dome', 'lathe_dome', [0.88, 0.58, 0.88], [0, 2.15, -0.15], [0, 0, 0], 3),
      part('ring', 'Stabilizer Ring', 'ring', [1.65, 0.12, 1.65], [0, 1.28, 0], [0, 0, 0], 1),
      part('glow_ring', 'Thruster Glow', 'torus', [1.52, 0.08, 1.52], [0, 1.22, 0], [0, 0, 0], 6, 'beacon'),
      part('wing_l', 'Fin L', 'wing_swept', [1.35, 0.12, 1.0], [-1.35, 1.72, 0.25], [0, 0.15, -0.12], 2),
      part('wing_r', 'Fin R', 'wing_swept', [1.35, 0.12, 1.0], [1.35, 1.72, 0.25], [0, Math.PI - 0.15, 0.12], 2),
      part('visor', 'Optic Bar', 'box', [1.05, 0.16, 0.14], [0, 1.72, -1.32], [0, 0, 0], 6, 'eye_scan'),
      part('thruster_l', 'Thruster L', 'lathe_bell', [0.28, 0.22, 0.48], [-0.5, 1.48, 1.38], [Math.PI / 2, 0, 0], 1, 'thruster'),
      part('thruster_r', 'Thruster R', 'lathe_bell', [0.28, 0.22, 0.48], [0.5, 1.48, 1.38], [Math.PI / 2, 0, 0], 1, 'thruster'),
    ],
  };
}

/**
 * Modular hybrid enhancer: attaches real sculpted wings, cannons, spikes, or hover rings
 * if requested in the prompt and not already present on the base archetype.
 */
export function applyModularAttachments(promptLower: string, parts: BlueprintPart[]): BlueprintPart[] {
  const out = [...parts];
  const hasPart = (re: RegExp) => out.some((p) => re.test(p.id) || re.test(p.name));

  if (/\b(with\s+wings|winged|wings)\b/.test(promptLower) && !hasPart(/wing/i)) {
    out.push(
      part('mod_wing_l', 'Added Wing L', 'wing_swept', [2.8, 0.12, 1.5], [-2.1, 2.0, 0.1], [0, 0.18, 0.16], 5, 'wing_l'),
      part('mod_wing_r', 'Added Wing R', 'wing_swept', [2.8, 0.12, 1.5], [2.1, 2.0, 0.1], [0, Math.PI - 0.18, -0.16], 5, 'wing_r')
    );
  }
  if (/\b(cannon|cannons|gun|guns|blaster|turret|missile|armed)\b/.test(promptLower) && !hasPart(/cannon|rail|turret|gun/i)) {
    out.push(
      part('mod_gun_l', 'Added Autocannon L', 'cylinder', [0.1, 0.12, 1.6], [-1.15, 1.85, -1.0], [Math.PI / 2, 0, 0], 1),
      part('mod_gun_r', 'Added Autocannon R', 'cylinder', [0.1, 0.12, 1.6], [1.15, 1.85, -1.0], [Math.PI / 2, 0, 0], 1),
      part('mod_muzzle_l', 'Muzzle Glow L', 'sphere', [0.12, 0.12, 0.12], [-1.15, 1.85, -1.82], [0, 0, 0], 6),
      part('mod_muzzle_r', 'Muzzle Glow R', 'sphere', [0.12, 0.12, 0.12], [1.15, 1.85, -1.82], [0, 0, 0], 6)
    );
  }
  if (/\b(spike|spiked|spikes|horned)\b/.test(promptLower) && !hasPart(/horn|spike/i)) {
    out.push(
      part('mod_spike_l', 'Armor Spike L', 'crystal_shard', [0.14, 0.9, 0.14], [-0.7, 2.45, 0], [0, 0, 0.38], 5),
      part('mod_spike_r', 'Armor Spike R', 'crystal_shard', [0.14, 0.9, 0.14], [0.7, 2.45, 0], [0, 0, -0.38], 5)
    );
  }
  if (/\b(hover|hovering|floating|flying)\b/.test(promptLower) && !hasPart(/glow_ring|thruster_ring/i)) {
    out.push(
      part('mod_hover_ring', 'Gravitic Hover Ring', 'torus', [1.45, 0.07, 1.45], [0, 0.28, 0], [Math.PI / 2, 0, 0], 6, 'beacon')
    );
  }
  return out;
}

/**
 * Zero-latency (<3ms) semantic parametric 3D synthesizer.
 * Supports 25+ recognizable base silhouettes + modular keyword attachments + color/material extraction.
 */
export function compileInstantBlueprint(rawPrompt: string): EntityBlueprint {
  const prompt = rawPrompt.trim().slice(0, 360);
  const p = prompt.toLowerCase().replace(/\b(?:jet|rocket)[ -](?:engines?|boosters?|motors?)\b/g,'propulsion');
  const theme = extractTheme(prompt.split(/\bwith\b/i)[0]);
  const name = titleFromPrompt(prompt.split(/\b(?:with|featuring|equipped)\b/i)[0].replace(/\s+at\s*$/i,''));

  let built: ArchetypeBuildResult;
  const materialPalette = buildPalette(theme);
  const subject=identifyArchetype(prompt);
  if (subject==='chair'||subject==='table'||subject==='padded') {
    built = furnishing(p,materialPalette);
  } else if(subject==='drone') {
    built = drone(p);
  } else if(subject==='rover') {
    built = rover(p,materialPalette);
  } else if (subject === 'vtol') {
    built = buildLiftcraft(prompt, materialPalette);
  } else if (/\b(formula\s*1|f1|indy\s*car|open\s*wheel|grand\s*prix)\b/.test(p)) {
    built = buildFormula1();
  } else if (/\b(jet|fighter|plane|aircraft|bomber|interceptor|stealth|f-22|f-35|x-wing|airplane)\b/.test(p)) {
    built = buildFighterJet();
  } else if (/\b(spaceship|starship|cruiser|shuttle|ufo|saucer|rocket|falcon|spacecraft|enterprise|xwing)\b/.test(p)) {
    built = buildSpaceship();
  } else if (/\b(pirate\s*ship|galleon|sailboat|frigate|ship)\b/.test(p)) {
    built = buildBoatOrShip(true);
  } else if (/\b(boat|yacht|speedboat|vessel|jetski|cruiser\s*boat)\b/.test(p)) {
    built = buildBoatOrShip(false);
  } else if (/\b(train|locomotive|subway|railcar|bullet\s*train)\b/.test(p)) {
    built = buildTrain();
  } else if (/\b(excavator|bulldozer|digger|crane|backhoe|loader|forklift)\b/.test(p)) {
    built = buildExcavator();
  } else if (/\b(helicopter|chopper|gunship|vtol|osprey|drone|quadcopter|uav)\b/.test(p)) {
    built = buildHelicopter();
  } else if (/\b(motorcycle|motorbike|bike|speeder|scooter|moto|cycle|chopper\s*bike)\b/.test(p)) {
    built = buildMotorcycle();
  } else if (/\b(tank|panzer|apc|howitzer|tracked|halftrack|armored\s*vehicle)\b/.test(p)) {
    built = buildTank();
  } else if (/\b(truck|pickup|suv|jeep|hummer|cybertruck|van|bus|monster\s*truck|rover)\b/.test(p)) {
    built = buildTruckOrSUV();
  } else if (/\b(car|supercar|hypercar|coupe|sedan|ferrari|porsche|lambo|lamborghini|mustang|buggy|race|racing)\b/.test(p)) {
    built = buildSportsCar();
  } else if (/\b(dragon|wyvern|wyrm|drake)\b/.test(p)) {
    built = buildDragon();
  } else if (/\b(queen|spider|hexapod|scorpion|crab|arachnid|walker|strider|at-at|beetle)\b/.test(p)) {
    built = buildSpiderMech();
  } else if (/\b(dinosaur|dino|t-?rex|trex|raptor|godzilla|kaiju)\b/.test(p)) {
    built = buildDinosaur();
  } else if (/\b(shark|whale|dolphin|orca|fish)\b/.test(p)) {
    built = buildShark();
  } else if (/\b(bird|eagle|hawk|falcon|owl|phoenix|raven|griffin)\b/.test(p)) {
    built = buildBird();
  } else if (/\b(cat|dog|wolf|horse|lion|tiger|panther|puppy|kitten|fox|bear|unicorn|stallion)\b/.test(p)) {
    built = buildQuadruped(prompt);
  } else if (/\b(mech|titan|gundam|robot|cyborg|android|bot|golem|monster|beast)\b/.test(p) && !/\b(tree|crystal|castle|tower|fort)\b/.test(p)) {
    built = buildBipedMech();
  } else if (/\b(sword|katana|blade|excalibur|dagger|sabre|saber|lightsaber|axe|halberd|hammer|mjolnir)\b/.test(p)) {
    built = buildSword(prompt);
  } else if (/\b(gaming\s*pc|computer|pc\s*setup|battlestation|workstation|monitor|desktop|laptop|server\s*rack)\b/.test(p)) {
    built = buildGamingPC();
  } else if (/\b(guitar|bass\s*guitar|electric\s*guitar|instrument)\b/.test(p)) {
    built = buildGuitar();
  } else if (/\b(turret|railgun|cannon|laser|artillery|flak|mortar|sentry|gun|weapon|blaster|rifle)\b/.test(p)) {
    built = buildTurret();
  } else if (/\b(cnc|mill|milling|lathe|router|press|printer|welder|machine|industrial|factory)\b/.test(p)) {
    built = buildIndustrialMachine();
  } else if (/\b(reactor|core|portal|gate|stargate|generator|turbine|windmill|forge|beacon|tesla|coil)\b/.test(p)) {
    built = buildReactorOrPortal();
  } else if (/\b(castle|fort|fortress|tower|bunker|hangar|building|skyscraper|house|cabin|villa|temple|pyramid|bridge|citadel|outpost|base)\b/.test(p)) {
    built = buildArchitecture(prompt);
  } else if (/\b(trophy|crown|cup|goblet|award|chalice)\b/.test(p)) {
    built = buildTrophyOrCrown();
  } else if (/\b(tree|pine|oak|forest|plant|palm|flora|bush|bonsai|crystal|gem|obelisk|monolith|diamond)\b/.test(p)) {
    built = buildCrystalOrNature(prompt);
  } else {
    built = buildUniversalForgeUnit();
  }

  const parts = applyModularAttachments(p, built.parts);

  let scale = built.baseScale ?? 1.0;
  if (/\b(giant|huge|massive|colossal|titan|mega|enormous)\b/.test(p)) scale *= 1.38;
  else if (/\b(tiny|mini|micro|small|compact|pocket)\b/.test(p)) scale *= 0.68;

  return {
    id: `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    category: built.category,
    description: built.description,
    prompt,
    source: 'ai',
    scale: Math.round(scale * 100) / 100,
    maxHp: built.maxHp,
    controlsHint: built.controlsHint,
    materialPalette,
    parts,
    physics: built.physics,
    animation: built.animation,
    audio: built.audio,
    script: built.script,
  };
}
