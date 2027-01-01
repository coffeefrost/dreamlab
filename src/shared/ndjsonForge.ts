import type {
  BlueprintMaterialDef,
  BlueprintPart,
  EntityBlueprint,
  EntityCategory,
  MaterialTextureType,
  PartRole,
  PartShape,
  Vec3,
} from './types.ts';
import { isChildPositionWorldSpace, solveSpatialCoherence } from './spatialSolver.ts';

const VALID_SHAPES = new Set<PartShape>([
  'box',
  'cylinder',
  'sphere',
  'cone',
  'torus',
  'capsule',
  'wedge',
  'extrude_bevel',
  'lathe_dome',
  'lathe_bell',
  'ring',
  'car_chassis',
  'car_canopy',
  'armor_plate',
  'mech_leg_seg',
  'wing_airfoil',
  'tire',
  'wheel_spoke',
  'wing_swept',
  'hull_smooth',
  'crystal_shard',
  'tube',
  'lathe_custom',
  'poly_extrude',
  'hollow_tank',
  'loft',
]);

const VALID_ROLES = new Set<PartRole>([
  'static',
  'wheel',
  'steer_wheel',
  'gantry_x',
  'gantry_y',
  'spindle_z',
  'workpiece',
  'turret_yaw',
  'barrel_pitch',
  'leg_fl',
  'leg_fr',
  'leg_ml',
  'leg_mr',
  'leg_bl',
  'leg_br',
  'eye_scan',
  'jaw',
  'wing_l',
  'wing_r',
  'rotor',
  'piston',
  'beacon',
  'door',
  'thruster',
  'radar',
  'hook',
]);

const VALID_CATEGORIES = new Set<EntityCategory>([
  'vehicle',
  'machine',
  'creature',
  'structure',
  'weapon',
  'prop',
  'custom',
]);

const VALID_IDLE = new Set<EntityBlueprint['animation']['idleMode']>([
  'none',
  'bob',
  'spin',
  'breathe',
  'stalk',
  'patrol',
  'cnc_cut',
  'hover',
  'pulse',
  'radar',
  'sway',
]);

const VALID_TEX = new Set<MaterialTextureType>([
  'brushed_metal',
  'painted',
  'concrete',
  'carbon',
  'rubber',
  'glass',
  'water',
  'leather',
  'velvet',
  'scales',
  'gold',
  'copper',
  'chitin',
  'wood',
  'ceramic',
  'hazard',
  'screen',
  'energy',
]);

export type AttachFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right' | 'center';

export interface AttachConstraint {
  to: string;
  face: AttachFace;
  offset: Vec3;
  inset: number;
}

export interface RepeatSpec {
  count: number;
  axis: 'x' | 'y' | 'z' | 'ring';
  span: number;
  radius: number;
  startAngle: number;
}

export interface StreamedMeta {
  name: string;
  category: EntityCategory;
  drivable: boolean;
  maxSpeed: number;
  idleMode: EntityBlueprint['animation']['idleMode'];
  controlsHint: string;
  scale: number;
}

export interface StreamedPartData {
  id: string;
  name: string;
  parentId?: string;
  shape: PartShape;
  dims: Vec3;
  position: Vec3;
  rotation: Vec3;
  role: PartRole;
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
  emissive?: string;
  textureType: MaterialTextureType;
  pts?: number[][];
  bevel?: number;
  attach?: AttachConstraint;
  mirror?: boolean;
  repeat?: RepeatSpec;
}

export type ParsedNdjsonEvent =
  | { kind: 'meta'; data: StreamedMeta }
  | { kind: 'part'; data: StreamedPartData };

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function safeVec3(raw: unknown, min: number, max: number, fallback: Vec3): Vec3 {
  if (!Array.isArray(raw) || raw.length < 3) return fallback;
  return [
    clamp(raw[0], min, max, fallback[0]),
    clamp(raw[1], min, max, fallback[1]),
    clamp(raw[2], min, max, fallback[2]),
  ];
}

function safeHex(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function sanitizePts(raw: unknown): number[][] | undefined {
  if (!Array.isArray(raw) || raw.length < 2) return undefined;
  const out: number[][] = [];
  for (const pt of raw.slice(0, 24)) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const nums = pt.slice(0, 3).map((v) => clamp(v, -12, 12, 0));
    out.push(nums);
  }
  return out.length >= 2 ? out : undefined;
}

function inferTextureType(
  explicit: unknown,
  metalness: number,
  roughness: number,
  opacity: number,
  emissive?: string
): MaterialTextureType {
  if (typeof explicit === 'string') {
    const norm = explicit.toLowerCase().trim() as MaterialTextureType;
    if (VALID_TEX.has(norm)) return norm;
  }
  if (opacity < 0.88) return 'glass';
  if (emissive) return 'energy';
  if (metalness >= 0.65) return 'brushed_metal';
  if (roughness >= 0.82 && metalness < 0.2) return 'rubber';
  return 'painted';
}

function sanitizeAttach(raw: unknown): AttachConstraint | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const a = raw as Record<string, unknown>;
  const to = String(a.to ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  if (!to) return undefined;
  const fRaw = String(a.f ?? a.face ?? 'top').toLowerCase();
  const validFaces: AttachFace[] = ['top', 'bottom', 'front', 'back', 'left', 'right', 'center'];
  const face: AttachFace = validFaces.includes(fRaw as AttachFace) ? (fRaw as AttachFace) : 'top';
  const offset = safeVec3(a.off ?? a.offset, -8, 8, [0, 0, 0]);
  const inset = clamp(a.in ?? a.inset, -1, 1, 0);
  return { to, face, offset, inset };
}

function sanitizeRepeat(raw: unknown): RepeatSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const count = Math.round(clamp(r.n ?? r.count, 2, 16, 2));
  const axRaw = String(r.ax ?? r.axis ?? 'x').toLowerCase();
  const axis: RepeatSpec['axis'] = axRaw === 'y' || axRaw === 'z' || axRaw === 'ring' ? axRaw : 'x';
  const span = clamp(r.span, 0.05, 14, 1.5);
  const radius = clamp(r.r ?? r.radius, 0.05, 8, 0.7);
  const startAngle = clamp(r.ang ?? r.startAngle, -Math.PI * 2, Math.PI * 2, 0);
  return { count, axis, span, radius, startAngle };
}

function mirrorRole(role: PartRole, side: 'l' | 'r'): PartRole {
  if (side === 'l') {
    if (role === 'wing_r') return 'wing_l';
    if (role === 'leg_fr') return 'leg_fl';
    if (role === 'leg_mr') return 'leg_ml';
    if (role === 'leg_br') return 'leg_bl';
  } else {
    if (role === 'wing_l') return 'wing_r';
    if (role === 'leg_fl') return 'leg_fr';
    if (role === 'leg_ml') return 'leg_mr';
    if (role === 'leg_bl') return 'leg_br';
  }
  return role;
}

/**
 * Estimates local axis-aligned half-extents [hx, hy, hz] of a part before world placement.
 */
export function estimatePartHalfSize(part: { shape: PartShape; dims: Vec3; pts?: number[][]; rotation?: Vec3 }): Vec3 {
  const [w, h, d] = part.dims;
  let hx = w * 0.5;
  let hy = h * 0.5;
  let hz = d * 0.5;

  switch (part.shape) {
    case 'wheel_spoke':
    case 'tire':
      // Unrotated wheel axis is Y, outerR=w, width=h; rotated [0,0,PI/2] puts axle along X
      hx = h * 0.5;
      hy = w;
      hz = w;
      break;
    case 'cylinder':
      hx = Math.max(w, h);
      hy = d * 0.5;
      hz = Math.max(w, h);
      break;
    case 'sphere':
      hx = w;
      hy = h > 0.05 ? h : w;
      hz = d > 0.05 ? d : w;
      break;
    case 'cone':
    case 'capsule':
    case 'crystal_shard':
    case 'lathe_dome': {
      const isNoseCone = part.rotation && Math.abs(part.rotation[0]) > 1.0 && d > w * 1.8 && h <= w * 1.25;
      hx = w;
      hy = (isNoseCone ? d : h) * 0.5;
      hz = isNoseCone ? w : d;
      break;
    }
    case 'wing_swept':
      // Root is at local x=0, tip at +span (x in [0, w])
      hx = w * 0.5;
      hy = h * 0.5;
      hz = d * 0.5;
      break;
    case 'lathe_bell':
      hx = w;
      hy = h * 0.5;
      hz = w;
      break;
    case 'ring':
      hx = w + h;
      hy = w + h;
      hz = h;
      break;
    case 'tube': {
      if (part.pts && part.pts.length >= 2) {
        let maxX = 0.08;
        let maxY = 0.08;
        let maxZ = 0.08;
        for (const p of part.pts) {
          maxX = Math.max(maxX, Math.abs(p[0] ?? 0));
          maxY = Math.max(maxY, Math.abs(p[1] ?? 0));
          maxZ = Math.max(maxZ, Math.abs(p[2] ?? 0));
        }
        const r = Math.max(0.03, w);
        hx = maxX + r;
        hy = maxY + r;
        hz = maxZ + r;
      }
      break;
    }
    case 'lathe_custom': {
      if (part.pts && part.pts.length >= 2) {
        let maxR = 0.1;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of part.pts) {
          maxR = Math.max(maxR, Math.abs(p[0] ?? 0));
          minY = Math.min(minY, p[1] ?? 0);
          maxY = Math.max(maxY, p[1] ?? 0);
        }
        hx = maxR;
        hz = maxR;
        hy = Math.max(0.08, (maxY - minY) * 0.5);
      }
      break;
    }
    case 'poly_extrude': {
      if (part.pts && part.pts.length >= 3) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of part.pts) {
          minX = Math.min(minX, p[0] ?? 0);
          maxX = Math.max(maxX, p[0] ?? 0);
          minY = Math.min(minY, p[1] ?? 0);
          maxY = Math.max(maxY, p[1] ?? 0);
        }
        hx = Math.max(0.05, (maxX - minX) * 0.5);
        hy = Math.max(0.05, (maxY - minY) * 0.5);
        hz = Math.max(0.03, d * 0.5);
      }
      break;
    }
    case 'loft': {
      if (part.pts && part.pts.length >= 2) {
        let maxW = 0.2, maxH = 0.2, minZ = Infinity, maxZ = -Infinity;
        for (const p of part.pts) {
          maxW = Math.max(maxW, Math.abs(p[0] ?? 0));
          maxH = Math.max(maxH, Math.abs(p[1] ?? 0));
          minZ = Math.min(minZ, p[2] ?? 0);
          maxZ = Math.max(maxZ, p[2] ?? 0);
        }
        hx = maxW * 0.5;
        hy = maxH * 0.5;
        hz = Math.max(0.1, (maxZ - minZ) * 0.5);
      }
      break;
    }
    default:
      break;
  }

  // Approximate 90° X/Y/Z swaps for cylinders, cones, lathes, and poly_extrude wings/fins
  const r = part.rotation;
  if (r && part.shape !== 'wheel_spoke' && part.shape !== 'tire') {
    const rx = Math.abs(Math.sin(r[0]));
    const ry = Math.abs(Math.sin(r[1]));
    const rz = Math.abs(Math.sin(r[2]));
    if (rx > 0.72) {
      const tmp = hy;
      hy = hz;
      hz = tmp;
    }
    if (rz > 0.72) {
      const tmp = hy;
      hy = hx;
      hx = tmp;
    }
    if (ry > 0.72) {
      const tmp = hx;
      hx = hz;
      hz = tmp;
    }
  }

  return [Math.max(0.03, hx), Math.max(0.03, hy), Math.max(0.03, hz)];
}

export function parseNdjsonLine(rawLine: string, fallbackIndex = 0): ParsedNdjsonEvent | null {
  let line = rawLine.trim();
  if (!line || line === '[' || line === ']') return null;
  line = line.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '').trim();
  if (!line) return null;
  if (line.endsWith(',')) line = line.slice(0, -1).trim();
  const braceStart = line.indexOf('{');
  const braceEnd = line.lastIndexOf('}');
  if (braceStart < 0 || braceEnd <= braceStart) return null;
  line = line.slice(braceStart, braceEnd + 1);

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;

  if (obj.meta === true || (typeof obj.name === 'string' && !obj.s && !obj.shape)) {
    const cat = String(obj.category || 'custom').toLowerCase() as EntityCategory;
    const idle = String(obj.idleMode || 'none').toLowerCase() as EntityBlueprint['animation']['idleMode'];
    const drivable = Boolean(obj.drivable);
    return {
      kind: 'meta',
      data: {
        name: String(obj.name || 'Custom Creation').trim().slice(0, 48) || 'Custom Creation',
        category: VALID_CATEGORIES.has(cat) ? cat : 'custom',
        drivable,
        maxSpeed: drivable ? clamp(obj.maxSpeed, 8, 48, 30) : 0,
        idleMode: VALID_IDLE.has(idle) ? idle : drivable ? 'none' : 'bob',
        controlsHint: String(
          obj.controlsHint || (drivable ? 'Press E to drive · F fire · WASD move' : 'Click to inspect, modify, or polish')
        ).slice(0, 96),
        scale: clamp(obj.scale, 0.35, 2.2, 1.0),
      },
    };
  }

  const rawShape = String(obj.s ?? obj.shape ?? 'box').toLowerCase() as PartShape;
  const shape: PartShape = VALID_SHAPES.has(rawShape) ? rawShape : 'box';
  const rawRole = String(obj.role ?? 'static').toLowerCase() as PartRole;
  const role: PartRole = VALID_ROLES.has(rawRole) ? rawRole : 'static';

  const dimsRaw = safeVec3(obj.d ?? obj.dims, 0.03, 12, [1, 1, 1]);
  const dims: Vec3 = [
    Math.max(0.03, Math.abs(dimsRaw[0])),
    Math.max(0.03, Math.abs(dimsRaw[1])),
    Math.max(0.03, Math.abs(dimsRaw[2])),
  ];
  const position = safeVec3(obj.p ?? obj.pos ?? obj.position, -14, 18, [0, 1, 0]);
  const rotation = safeVec3(obj.r ?? obj.rot ?? obj.rotation, -Math.PI * 2, Math.PI * 2, [0, 0, 0]);

  const color = safeHex(obj.c ?? obj.color, '#94A3B8');
  const metalness = clamp(obj.m ?? obj.metalness, 0, 0.98, 0.35);
  const roughness = clamp(obj.rg ?? obj.roughness, 0.04, 0.98, 0.42);
  const opacity = clamp(obj.op ?? obj.opacity, 0.12, 1, 1);
  const emRaw = obj.em ?? obj.emissive;
  const emissive = typeof emRaw === 'string' && /^#[0-9A-Fa-f]{3,6}$/.test(emRaw.trim())
    ? safeHex(emRaw, '#38BDF8')
    : undefined;

  const idClean = String(obj.id || `p_${fallbackIndex}`)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24) || `p_${fallbackIndex}`;
  const label = String(obj.name || idClean.replace(/_/g, ' ')).slice(0, 36);
  const parentClean = typeof (obj.par ?? obj.parentId) === 'string'
    ? String(obj.par ?? obj.parentId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
    : undefined;

  const bevel = obj.bevel !== undefined ? clamp(obj.bevel, 0, 0.35, 0.04) : undefined;
  const pts = sanitizePts(obj.pts);
  const attach = sanitizeAttach(obj.att ?? obj.attach);
  const mirror = obj.mir === 1 || obj.mir === true || obj.mirror === true;
  const repeat = sanitizeRepeat(obj.rep ?? obj.repeat);

  return {
    kind: 'part',
    data: {
      id: idClean,
      name: label,
      parentId: parentClean || undefined,
      shape,
      dims,
      position,
      rotation,
      role,
      color,
      metalness,
      roughness,
      opacity,
      emissive,
      textureType: inferTextureType(obj.tex ?? obj.textureType, metalness, roughness, opacity, emissive),
      pts,
      bevel,
      attach,
      mirror: mirror || undefined,
      repeat,
    },
  };
}

export class StreamingBlueprintBuilder {
  public meta: StreamedMeta;
  public readonly prompt: string;
  public readonly blueprintId: string;
  public readonly materialPalette: BlueprintMaterialDef[] = [];
  public readonly parts: BlueprintPart[] = [];
  private matKeyToIdx = new Map<string, number>();
  private seenIds = new Set<string>();
  private partBoxes = new Map<string, { pos: Vec3; half: Vec3 }>();
  private mirroredPairs = new Map<string, [string, string]>();
  private readonly maxParts = 110;

  constructor(prompt: string, blueprintId?: string) {
    this.prompt = prompt.slice(0, 320);
    this.blueprintId = blueprintId ?? `live_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.meta = {
      name: prompt.trim().slice(0, 40) || 'Custom Creation',
      category: 'custom',
      drivable: false,
      maxSpeed: 0,
      idleMode: 'none',
      controlsHint: 'Building live in 3D...',
      scale: 1,
    };
  }

  public applyMeta(meta: StreamedMeta) {
    this.meta = { ...meta };
  }

  private getOrCreateMaterial(part: StreamedPartData): number {
    const isRefractive = part.textureType === 'glass' || part.textureType === 'water';
    const matKey = `${part.color}|${part.metalness.toFixed(2)}|${part.roughness.toFixed(2)}|${part.opacity.toFixed(2)}|${part.emissive ?? ''}|${part.textureType}`;
    let matIdx = this.matKeyToIdx.get(matKey);
    if (matIdx === undefined) {
      if (this.materialPalette.length < 24) {
        matIdx = this.materialPalette.length;
        this.materialPalette.push({
          name: `Mat ${matIdx + 1}`,
          color: part.color,
          metalness: part.metalness,
          roughness: part.roughness,
          opacity: part.opacity < 0.99 ? part.opacity : undefined,
          transmission: isRefractive ? 0.68 : undefined,
          ior: part.textureType === 'water' ? 1.33 : part.textureType === 'glass' ? 1.5 : undefined,
          emissive: part.emissive,
          emissiveIntensity: part.emissive ? 1.55 : undefined,
          clearcoat:
            part.textureType === 'glass' || part.textureType === 'water'
              ? 1.0
              : part.metalness > 0.35 && part.roughness < 0.32
                ? 0.72
                : part.textureType === 'painted' && part.roughness < 0.35
                  ? 0.85
                  : undefined,
          textureType: part.textureType,
        });
        this.matKeyToIdx.set(matKey, matIdx);
      } else {
        matIdx = 0;
      }
    }
    return matIdx;
  }

  private pushResolved(
    rawId: string,
    name: string,
    shape: PartShape,
    dims: Vec3,
    worldPos: Vec3,
    rot: Vec3,
    matIdx: number,
    role: PartRole,
    parentId?: string,
    pts?: number[][],
    bevel?: number,
    mirrorX?: boolean,
    fromAttach?: boolean
  ): BlueprintPart {
    let id = rawId;
    let suffix = 2;
    while (this.seenIds.has(id)) {
      id = `${rawId.slice(0, 20)}_${suffix++}`;
    }
    this.seenIds.add(id);

    // Smart WORLD-vs-LOCAL parent disambiguation: eliminates 14m-in-the-sky triple-offset explosions!
    const validParent = Boolean(parentId && this.partBoxes.has(parentId));
    let absWorldPos: Vec3 = [...worldPos];
    let storedPos: Vec3 = [...worldPos];
    let keepParentId: string | undefined = undefined;

    if (validParent && parentId) {
      const parentBox = this.partBoxes.get(parentId)!;
      const parentPart = this.parts.find((q) => q.id === parentId);
      const pb = parentBox.pos;

      if (fromAttach) {
        absWorldPos = [...worldPos];
      } else if (parentPart) {
        const isWorld = isChildPositionWorldSpace(
          { shape, dims, pts, rotation: rot, mirrorX },
          worldPos,
          parentPart,
          pb
        );
        absWorldPos = isWorld
          ? [...worldPos]
          : [pb[0] + worldPos[0], pb[1] + worldPos[1], pb[2] + worldPos[2]];
      } else {
        absWorldPos = [...worldPos];
      }

      const isKinematicChild =
        role === 'barrel_pitch' ||
        role === 'spindle_z' ||
        role === 'gantry_y' ||
        role === 'jaw' ||
        role === 'eye_scan';
      if (isKinematicChild) {
        keepParentId = parentId;
        storedPos = [absWorldPos[0] - pb[0], absWorldPos[1] - pb[1], absWorldPos[2] - pb[2]];
      } else {
        // Flatten static/structural parts into exact world coordinates so Three.js never compounds offsets
        keepParentId = undefined;
        storedPos = [...absWorldPos];
      }
    }

    const bpPart: BlueprintPart = {
      id,
      name,
      shape,
      dims: [...dims],
      position: storedPos,
      rotation: [...rot],
      materialIndex: matIdx,
      role,
    };
    if (keepParentId) {
      bpPart.parentId = keepParentId;
    }
    if (pts && pts.length >= 2) {
      bpPart.pts = pts.map((pt) => [...pt]);
    }
    if (bevel !== undefined) {
      bpPart.bevel = bevel;
    }
    if (mirrorX) {
      bpPart.mirrorX = true;
    }
    this.parts.push(bpPart);

    const half = estimatePartHalfSize({ shape, dims, pts, rotation: rot });
    this.partBoxes.set(id, { pos: absWorldPos, half });
    return bpPart;
  }

  private normalizeCustomPart(part: StreamedPartData): StreamedPartData {
    if (!part.pts || part.pts.length < 2) return part;

    if (part.shape === 'tube') {
      // Compute bounding center of spline pts to eliminate world-pos double-offsetting!
      let minX = Infinity, maxX = -Infinity;
      let minY = Infinity, maxY = -Infinity;
      let minZ = Infinity, maxZ = -Infinity;
      for (const p of part.pts) {
        minX = Math.min(minX, p[0] ?? 0);
        maxX = Math.max(maxX, p[0] ?? 0);
        minY = Math.min(minY, p[1] ?? 0);
        maxY = Math.max(maxY, p[1] ?? 0);
        minZ = Math.min(minZ, p[2] ?? 0);
        maxZ = Math.max(maxZ, p[2] ?? 0);
      }
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const cLen = Math.hypot(cx, cy, cz);
      const localPts = part.pts.map((p) => [
        clamp((p[0] ?? 0) - cx, -4.2, 4.2, 0),
        clamp((p[1] ?? 0) - cy, -3.5, 3.5, 0),
        clamp((p[2] ?? 0) - cz, -4.8, 4.8, 0),
      ]);
      // If Gemini authored world coords inside pts AND left p near 0 OR duplicated p ~= c,
      // place the centered tube at its own centroid instead of adding p on top of pts!
      const pLen = Math.hypot(part.position[0], part.position[1], part.position[2]);
      const duplicated = Math.hypot(part.position[0] - cx, part.position[1] - cy, part.position[2] - cz) < Math.max(0.85, cLen * 0.5);
      if (cLen > 0.35 && !part.attach && (pLen < 0.35 || duplicated || part.position[1] > 0.1)) {
        return {
          ...part,
          pts: localPts,
          position: [cx, cy, cz],
        };
      }
      // Even when attached, always keep tube geometry centered at (0,0,0) so attach snaps flush!
      if (cLen > 0.25) {
        return {
          ...part,
          pts: localPts,
        };
      }
    }

    if (part.shape === 'lathe_custom') {
      let minY = Infinity, maxY = -Infinity;
      for (const p of part.pts) {
        minY = Math.min(minY, p[1] ?? 0);
        maxY = Math.max(maxY, p[1] ?? 0);
      }
      const midY = (minY + maxY) * 0.5;
      if (Math.abs(midY) > 0.12) {
        return {
          ...part,
          pts: part.pts.map((p) => [p[0] ?? 0.05, (p[1] ?? 0) - midY]),
        };
      }
    }

    if (part.shape === 'loft') {
      let minZ = Infinity, maxZ = -Infinity;
      for (const p of part.pts) {
        minZ = Math.min(minZ, p[2] ?? 0);
        maxZ = Math.max(maxZ, p[2] ?? 0);
      }
      const midZ = (minZ + maxZ) * 0.5;
      if (Math.abs(midZ) > 0.25) {
        return {
          ...part,
          pts: part.pts.map((p) => [p[0] ?? 0.2, p[1] ?? 0.2, (p[2] ?? 0) - midZ]),
          position: part.attach
            ? part.position
            : [part.position[0], part.position[1], part.position[2] + midZ],
        };
      }
    }

    return part;
  }

  private resolveAttachedWorldPos(part: StreamedPartData, half: Vec3, targetId?: string): Vec3 {
    const att = part.attach;
    if (!att) return [...part.position];
    const resolvedTargetId = targetId ?? att.to;
    let target = this.partBoxes.get(resolvedTargetId);
    if (!target) {
      const pair = this.mirroredPairs.get(resolvedTargetId);
      if (pair) {
        target = this.partBoxes.get(part.position[0] < 0 ? pair[0] : pair[1]);
      }
    }
    if (!target) return [...part.position];

    // Calculate world target contact point flush against target face
    const p: Vec3 = [target.pos[0], target.pos[1], target.pos[2]];
    const ins = att.inset;
    switch (att.face) {
      case 'top':
        p[1] = target.pos[1] + target.half[1] + half[1] - ins;
        break;
      case 'bottom':
        p[1] = target.pos[1] - target.half[1] - half[1] + ins;
        break;
      case 'front': // -Z
        p[2] = target.pos[2] - target.half[2] - half[2] + ins;
        break;
      case 'back': // +Z
        p[2] = target.pos[2] + target.half[2] + half[2] - ins;
        break;
      case 'left': // -X
        p[0] = target.pos[0] - target.half[0] - half[0] + ins;
        break;
      case 'right': // +X
        p[0] = target.pos[0] + target.half[0] + half[0] - ins;
        break;
      case 'center':
        break;
    }

    p[0] += att.offset[0];
    p[1] += att.offset[1];
    p[2] += att.offset[2];
    return p;
  }

  private addPartSingle(rawPart: StreamedPartData, matIdx: number, targetIdOverride?: string, idSuffix = ''): BlueprintPart {
    const part = this.normalizeCustomPart(rawPart);
    const half = estimatePartHalfSize(part);
    const basePos = this.resolveAttachedWorldPos(part, half, targetIdOverride);

    // Handle linear / ring array expansion
    if (part.repeat && this.parts.length + part.repeat.count <= this.maxParts) {
      const rep = part.repeat;
      let first: BlueprintPart | null = null;
      for (let i = 0; i < rep.count; i++) {
        const t = rep.count === 1 ? 0.5 : i / (rep.count - 1);
        const pos: Vec3 = [...basePos];
        const rot: Vec3 = [...part.rotation];
        if (rep.axis === 'x') pos[0] += (t - 0.5) * rep.span;
        else if (rep.axis === 'y') pos[1] += (t - 0.5) * rep.span;
        else if (rep.axis === 'z') pos[2] += (t - 0.5) * rep.span;
        else {
          const ang = rep.startAngle + (i / rep.count) * Math.PI * 2;
          pos[0] += Math.cos(ang) * rep.radius;
          pos[2] += Math.sin(ang) * rep.radius;
          rot[1] += -ang;
        }
        const created = this.pushResolved(
          `${part.id}${idSuffix}_${i + 1}`,
          part.name,
          part.shape,
          part.dims,
          pos,
          rot,
          matIdx,
          part.role,
          part.parentId,
          part.pts,
          part.bevel,
          false,
          Boolean(part.attach)
        );
        if (!first) first = created;
      }
      return first!;
    }

    // Handle bilateral X symmetry mirroring (doubles detail cleanly!)
    if (part.mirror && this.parts.length + 2 <= this.maxParts) {
      const authoredLeft = basePos[0] < 0;
      const absX = Math.abs(basePos[0] || 0.01);
      const posL: Vec3 = [-absX, basePos[1], basePos[2]];
      const posR: Vec3 = [absX, basePos[1], basePos[2]];

      if (part.attach && (part.attach.face === 'left' || part.attach.face === 'right')) {
        const tid = targetIdOverride ?? part.attach.to;
        const target = this.partBoxes.get(tid);
        const cx = target ? target.pos[0] : 0;
        const dx = Math.abs(basePos[0] - cx);
        posL[0] = cx - dx;
        posR[0] = cx + dx;
      }

      const isWheel = part.shape === 'wheel_spoke' || part.shape === 'tire';
      const isAsymmetricBuiltin =
        part.shape === 'wing_swept' ||
        part.shape === 'wedge' ||
        part.shape === 'wing_airfoil' ||
        part.shape === 'mech_leg_seg';
      const mirrorPts = (pts?: number[][]) =>
        pts
          ? pts.map((pt) =>
              part.shape === 'tube' || part.shape === 'poly_extrude'
                ? [-pt[0], pt[1], ...(pt.length > 2 ? [pt[2]] : [])]
                : [...pt]
            )
          : undefined;

      // Preserve the author's exact rotation & points on whichever side was authored,
      // and reflect ONLY the opposite twin!
      const rotAuthored: Vec3 = isWheel ? [0, 0, Math.PI / 2] : [part.rotation[0], part.rotation[1], part.rotation[2]];
      const rotMirrored: Vec3 = isWheel
        ? [0, 0, Math.PI / 2]
        : isAsymmetricBuiltin
          ? [part.rotation[0], -part.rotation[1], -part.rotation[2]]
          : [part.rotation[0], -part.rotation[1], -part.rotation[2]];

      const ptsAuthored = part.pts ? part.pts.map((pt) => [...pt]) : undefined;
      const ptsMirrored = mirrorPts(part.pts);

      const rotL = authoredLeft ? rotAuthored : rotMirrored;
      const rotR = authoredLeft ? rotMirrored : rotAuthored;
      const ptsL = authoredLeft ? ptsAuthored : ptsMirrored;
      const ptsR = authoredLeft ? ptsMirrored : ptsAuthored;
      const mirrorXL = !authoredLeft && isAsymmetricBuiltin;
      const mirrorXR = authoredLeft && isAsymmetricBuiltin;

      const parPair = part.parentId ? this.mirroredPairs.get(part.parentId) : undefined;
      const parL = parPair ? parPair[0] : part.parentId;
      const parR = parPair ? parPair[1] : part.parentId;

      const createdL = this.pushResolved(
        `${part.id}_l`,
        `${part.name} L`,
        part.shape,
        part.dims,
        posL,
        rotL,
        matIdx,
        mirrorRole(part.role, 'l'),
        parL,
        ptsL,
        part.bevel,
        mirrorXL,
        Boolean(part.attach)
      );
      const createdR = this.pushResolved(
        `${part.id}_r`,
        `${part.name} R`,
        part.shape,
        part.dims,
        posR,
        rotR,
        matIdx,
        mirrorRole(part.role, 'r'),
        parR,
        ptsR,
        part.bevel,
        mirrorXR,
        Boolean(part.attach)
      );
      this.mirroredPairs.set(part.id, [createdL.id, createdR.id]);
      return createdL;
    }

    const finalRot: Vec3 = part.shape === 'wheel_spoke' || part.shape === 'tire'
      ? [0, 0, Math.PI / 2]
      : part.rotation;

    return this.pushResolved(
      `${part.id}${idSuffix}`,
      part.name,
      part.shape,
      part.dims,
      basePos,
      finalRot,
      matIdx,
      part.role,
      part.parentId,
      part.pts,
      part.bevel,
      false,
      Boolean(part.attach)
    );
  }

  public addPart(part: StreamedPartData): BlueprintPart {
    const matIdx = this.getOrCreateMaterial(part);
    // If attaching a part to a previously mirrored pair (e.g. engine_nacelle -> _l & _r,
    // leg_thigh -> _l & _r), attach cleanly onto BOTH sides — even when child also sets mir:1!
    if (part.attach) {
      const pair = this.mirroredPairs.get(part.attach.to);
      if (pair && this.parts.length + 2 <= this.maxParts) {
        const unmirrored: StreamedPartData = part.mirror ? { ...part, mirror: false } : part;
        const left = this.addPartSingle(unmirrored, matIdx, pair[0], '_l');
        this.addPartSingle(unmirrored, matIdx, pair[1], '_r');
        return left;
      }
    }
    return this.addPartSingle(part, matIdx);
  }

  private enforceVehicleWheelClearance(parts: BlueprintPart[]) {
    const wheelParts = parts.filter(
      (p) => (p.shape === 'wheel_spoke' || p.shape === 'tire' || p.role === 'wheel' || p.role === 'steer_wheel') && Math.abs(p.position[0]) > 0.2
    );
    if (wheelParts.length < 2) return;

    // Only widen wheels for ground vehicles / trucks (skip aircraft tricycle gear with narrow fuselage/high wings)
    const isAircraftLike = parts.some((p) => p.shape === 'wing_swept' || p.shape === 'wing_airfoil' || p.role === 'wing_l' || p.role === 'wing_r');
    if (isAircraftLike) return;

    // Measure widest solid central body/chassis/tank overlapping the wheels vertically
    let bodyHalfW = 0;
    let wheelBottom = Infinity;
    let wheelTop = -Infinity;
    for (const w of wheelParts) {
      const h = estimatePartHalfSize(w);
      wheelBottom = Math.min(wheelBottom, w.position[1] - h[1]);
      wheelTop = Math.max(wheelTop, w.position[1] + h[1]);
    }
    for (const p of parts) {
      if (p.shape === 'wheel_spoke' || p.shape === 'tire' || p.role === 'wheel' || p.role === 'steer_wheel') continue;
      if (Math.abs(p.position[0]) > 0.6) continue;
      if (p.shape === 'tube' || p.shape === 'poly_extrude' || p.role === 'beacon') continue;
      const h = estimatePartHalfSize(p);
      const pBot = p.position[1] - h[1];
      const pTop = p.position[1] + h[1];
      if (pBot < wheelTop - 0.08 && pTop > wheelBottom + 0.15 && h[0] > 0.4 && h[0] < 3.6) {
        bodyHalfW = Math.max(bodyHalfW, h[0]);
      }
    }
    if (bodyHalfW <= 0.4) return;

    for (const w of wheelParts) {
      const h = estimatePartHalfSize(w);
      const minCenterX = bodyHalfW + h[0] + 0.08;
      if (Math.abs(w.position[0]) < minCenterX) {
        w.position[0] = (w.position[0] < 0 ? -1 : 1) * minCenterX;
        const box = this.partBoxes.get(w.id);
        if (box) box.pos[0] = w.position[0];
      }
    }
  }

  public toBlueprint(source: EntityBlueprint['source'] = 'ai'): EntityBlueprint {
    const resolvedParts = this.parts.map((p) => ({
      ...p,
      position: [...p.position] as Vec3,
      rotation: [...p.rotation] as Vec3,
      dims: [...p.dims] as Vec3,
    }));

    const hasWheels = resolvedParts.some(
      (p) => p.role === 'wheel' || p.role === 'steer_wheel' || p.shape === 'wheel_spoke' || p.shape === 'tire'
    );
    const hasWings = resolvedParts.some(
      (p) => p.role === 'wing_l' || p.role === 'wing_r' || p.shape === 'wing_swept' || p.shape === 'wing_airfoil'
    );
    const isDrivable =
      hasWheels ||
      (this.meta.drivable &&
        this.meta.category !== 'creature' &&
        this.meta.category !== 'structure' &&
        this.meta.category !== 'prop');

    // Run deterministic 3D Spatial Coherence Solver ONLY on final assembly (or non-empty partial stream)
    // to weld floating islands, seat swallowed wheels, remove oversized bubbles, and de-phase canopies.
    const palette: BlueprintMaterialDef[] = this.materialPalette.length > 0
      ? [...this.materialPalette]
      : [{ name: 'Default', color: '#94A3B8', metalness: 0.45, roughness: 0.4, textureType: 'painted' }];

    const solved = solveSpatialCoherence(resolvedParts, palette, {
      isVehicle: isDrivable,
      hasWheels,
      hasWings,
    });
    const finalResolved = solved.parts;

    let maxX = 1.2;
    let maxY = 1.2;
    let maxZ = 1.2;
    for (const p of finalResolved) {
      const half = estimatePartHalfSize(p);
      maxX = Math.max(maxX, Math.abs(p.position[0]) + half[0]);
      maxY = Math.max(maxY, Math.abs(p.position[1]) + half[1]);
      maxZ = Math.max(maxZ, Math.abs(p.position[2]) + half[2]);
    }

    const parts: BlueprintPart[] = finalResolved.length > 0
      ? finalResolved
      : [{ id: 'core', name: 'Placeholder', shape: 'sphere', dims: [0.4, 0.4, 0.4], position: [0, 0.6, 0], rotation: [0, 0, 0], materialIndex: 0, role: 'beacon' }];

    const isFlyingVehicle = isDrivable && hasWings && !hasWheels;

    return {
      id: this.blueprintId,
      name: this.meta.name,
      category: this.meta.category,
      description: `Live AI-generated 3D CAD assembly for "${this.prompt}"`,
      prompt: this.prompt,
      source,
      scale: this.meta.scale,
      maxHp: this.meta.category === 'creature' ? 420 : isDrivable ? 240 : 180,
      controlsHint: this.meta.controlsHint,
      materialPalette: palette,
      parts,
      physics: {
        mass: isDrivable ? 1850 : this.meta.category === 'structure' ? 8500 : 480,
        restitution: 0.16,
        friction: 0.88,
        collider: 'box',
        halfExtents: [Math.min(7, maxX), Math.min(7, maxY * 0.5), Math.min(7, maxZ)],
        radius: Math.min(6, Math.max(1.0, Math.hypot(maxX, maxZ) * 0.65)),
        isStatic: this.meta.category === 'structure',
        isDrivable,
        maxSpeed: isDrivable ? Math.max(20, this.meta.maxSpeed || (isFlyingVehicle ? 38 : 30)) : 0,
        turnRate: isDrivable ? 2.4 : 0,
        jumpImpulse: isDrivable ? 7.8 : 0,
      },
      animation: {
        idleMode: isDrivable ? 'none' : this.meta.idleMode,
        speed: 1.1,
        amplitude: 0.18,
      },
      audio: {
        engineType: isFlyingVehicle ? 'turbine' : isDrivable ? 'car_v8' : this.meta.category === 'creature' ? 'creature_bass' : 'synth_pad',
        baseFreq: isDrivable ? 130 : 110,
        modRate: isDrivable ? 12 : 3.5,
        volume: 0.14,
      },
      script: `on interact {\n  spawnSpark(12)\n  playTone(320, 0.2)\n}`,
    };
  }
}

export function serializeEntityPartsForModify(bp: EntityBlueprint): string {
  const metaLine = JSON.stringify({
    meta: true,
    name: bp.name,
    category: bp.category,
    drivable: bp.physics.isDrivable,
    maxSpeed: bp.physics.maxSpeed,
    idleMode: bp.animation.idleMode,
  });
  const partLines = bp.parts.slice(0, 48).map((p) => {
    const mat = bp.materialPalette[p.materialIndex] ?? bp.materialPalette[0];
    const entry: Record<string, unknown> = {
      id: p.id,
      s: p.shape,
      d: p.dims.map((n) => Number(n.toFixed(2))),
      p: p.position.map((n) => Number(n.toFixed(2))),
      r: p.rotation.map((n) => Number(n.toFixed(2))),
      c: mat?.color ?? '#94A3B8',
      m: Number((mat?.metalness ?? 0.3).toFixed(2)),
      rg: Number((mat?.roughness ?? 0.45).toFixed(2)),
      op: Number((mat?.opacity ?? 1).toFixed(2)),
      em: mat?.emissive ?? null,
      tex: mat?.textureType ?? 'painted',
      role: p.role ?? 'static',
    };
    if (p.parentId) entry.par = p.parentId;
    if (p.pts) entry.pts = p.pts;
    if (p.bevel !== undefined) entry.bevel = p.bevel;
    return JSON.stringify(entry);
  });
  return [metaLine, ...partLines].join('\n');
}
