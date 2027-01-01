import type { BlueprintMaterialDef, BlueprintPart, PartShape, Vec3 } from './types.ts';

export interface WorldBox {
  cx: number;
  cy: number;
  cz: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  hx: number;
  hy: number;
  hz: number;
}

export interface SpatialAuditReport {
  floatingCount: number;
  weldedCount: number;
  swallowedWheelFixes: number;
  axleOverhangFixes: number;
  phantomGapFixes: number;
  dephasedCount: number;
  outliersRemoved: number;
  componentCount: number;
  hasInvalidNumbers: boolean;
}

/**
 * Estimates local axis-aligned half-extents [hx, hy, hz] for any CAD part shape.
 */
export function estimateHalfExtents(part: {
  shape: PartShape;
  dims: Vec3;
  pts?: number[][];
  rotation?: Vec3;
}): Vec3 {
  const [w, h, d] = part.dims;
  let hx = Math.max(0.015, Math.abs(w) * 0.5);
  let hy = Math.max(0.015, Math.abs(h) * 0.5);
  let hz = Math.max(0.015, Math.abs(d) * 0.5);

  switch (part.shape) {
    case 'wheel_spoke':
    case 'tire':
      hx = Math.max(0.04, Math.abs(h) * 0.5);
      hy = Math.max(0.08, Math.abs(w));
      hz = Math.max(0.08, Math.abs(w));
      break;
    case 'cylinder':
      hx = Math.max(0.02, Math.abs(w), Math.abs(h));
      hy = Math.max(0.02, Math.abs(d) * 0.5);
      hz = hx;
      break;
    case 'sphere':
      hx = Math.max(0.02, Math.abs(w));
      hy = Math.max(0.02, Math.abs(h) > 0.05 ? Math.abs(h) : Math.abs(w));
      hz = Math.max(0.02, Math.abs(d) > 0.05 ? Math.abs(d) : Math.abs(w));
      break;
    case 'cone':
    case 'capsule':
    case 'crystal_shard':
    case 'lathe_bell':
      hx = Math.max(0.02, Math.abs(w));
      hy = Math.max(0.02, Math.abs(h) * 0.5);
      hz = hx;
      break;
    case 'lathe_dome': {
      const isNoseCone =
        Boolean(part.rotation && Math.abs(part.rotation[0]) > 1.0) &&
        d > w * 1.8 &&
        h <= w * 1.25;
      hx = Math.max(0.02, Math.abs(w));
      hy = Math.max(0.02, (isNoseCone ? Math.abs(d) : Math.abs(h)) * 0.5);
      hz = isNoseCone ? hx : Math.max(0.02, Math.abs(d));
      break;
    }
    case 'wing_swept':
      hx = Math.max(0.05, Math.abs(w) * 0.5);
      hy = Math.max(0.02, Math.abs(h) * 0.5);
      hz = Math.max(0.05, Math.abs(d) * 0.5);
      break;
    case 'torus':
    case 'ring':
      hx = Math.max(0.04, Math.abs(w) + Math.abs(h));
      hy = hx;
      hz = Math.max(0.02, Math.abs(h));
      break;
    case 'tube': {
      if (part.pts && part.pts.length >= 2) {
        let minX = Infinity, maxX = -Infinity;
        let minY = Infinity, maxY = -Infinity;
        let minZ = Infinity, maxZ = -Infinity;
        for (const pt of part.pts) {
          const x = pt[0] ?? 0, y = pt[1] ?? 0, z = pt[2] ?? 0;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
        }
        const r = Math.max(0.02, Math.abs(w));
        hx = (maxX - minX) * 0.5 + r;
        hy = (maxY - minY) * 0.5 + r;
        hz = (maxZ - minZ) * 0.5 + r;
      }
      break;
    }
    case 'lathe_custom': {
      if (part.pts && part.pts.length >= 2) {
        let maxR = 0.05;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const pt of part.pts) {
          maxR = Math.max(maxR, Math.abs(pt[0] ?? 0));
          minY = Math.min(minY, pt[1] ?? 0);
          maxY = Math.max(maxY, pt[1] ?? 0);
        }
        hx = maxR;
        hz = maxR;
        hy = Math.max(0.04, (maxY - minY) * 0.5);
      }
      break;
    }
    case 'poly_extrude': {
      if (part.pts && part.pts.length >= 3) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const pt of part.pts) {
          minX = Math.min(minX, pt[0] ?? 0);
          maxX = Math.max(maxX, pt[0] ?? 0);
          minY = Math.min(minY, pt[1] ?? 0);
          maxY = Math.max(maxY, pt[1] ?? 0);
        }
        hx = Math.max(0.025, (maxX - minX) * 0.5);
        hy = Math.max(0.025, (maxY - minY) * 0.5);
        hz = Math.max(0.02, Math.abs(d) * 0.5);
      }
      break;
    }
    case 'loft': {
      if (part.pts && part.pts.length >= 2) {
        let maxW = 0.12;
        let maxH = 0.12;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const pt of part.pts) {
          maxW = Math.max(maxW, Math.abs(pt[0] ?? 0));
          maxH = Math.max(maxH, Math.abs(pt[1] ?? 0));
          minZ = Math.min(minZ, pt[2] ?? 0);
          maxZ = Math.max(maxZ, pt[2] ?? 0);
        }
        hx = maxW * 0.5;
        hy = maxH * 0.5;
        hz = Math.max(0.08, (maxZ - minZ) * 0.5);
      }
      break;
    }
    default:
      break;
  }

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

  return [Math.max(0.02, hx), Math.max(0.02, hy), Math.max(0.02, hz)];
}

/**
 * Rotates a local offset vector by Euler XYZ (matches Three.js default Euler order).
 */
function rotateEulerXYZ(v: Vec3, r: Vec3): Vec3 {
  let [x, y, z] = v;
  // Rx
  const cx = Math.cos(r[0]), sx = Math.sin(r[0]);
  const y1 = y * cx - z * sx;
  const z1 = y * sx + z * cx;
  y = y1; z = z1;
  // Ry
  const cy = Math.cos(r[1]), sy = Math.sin(r[1]);
  const x2 = x * cy + z * sy;
  const z2 = -x * sy + z * cy;
  x = x2; z = z2;
  // Rz
  const cz = Math.cos(r[2]), sz = Math.sin(r[2]);
  const x3 = x * cz - y * sz;
  const y3 = x * sz + y * cz;
  return [x3, y3, z];
}

/**
 * Computes TRUE geometry center offset relative to part.position.
 * Handles wing_swept (root at x=0) AND asymmetric pts on tube, poly_extrude, loft, and lathe_custom!
 */
export function getLocalCenterOffset(part: BlueprintPart, half: Vec3): Vec3 {
  if (part.shape === 'wing_swept') {
    const base: Vec3 = [part.mirrorX ? -half[0] : half[0], 0, 0];
    const r = part.rotation;
    if (r && (Math.abs(r[0]) > 0.01 || Math.abs(r[1]) > 0.01 || Math.abs(r[2]) > 0.01)) {
      return rotateEulerXYZ(base, r);
    }
    return base;
  }
  if (part.pts && part.pts.length >= 2) {
    let ox = 0, oy = 0, oz = 0;
    if (part.shape === 'tube') {
      let minX = Infinity, maxX = -Infinity;
      let minY = Infinity, maxY = -Infinity;
      let minZ = Infinity, maxZ = -Infinity;
      for (const pt of part.pts) {
        const x = pt[0] ?? 0, y = pt[1] ?? 0, z = pt[2] ?? 0;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
      ox = (minX + maxX) * 0.5;
      oy = (minY + maxY) * 0.5;
      oz = (minZ + maxZ) * 0.5;
    } else if (part.shape === 'poly_extrude' && part.pts.length >= 3) {
      let minX = Infinity, maxX = -Infinity;
      let minY = Infinity, maxY = -Infinity;
      for (const pt of part.pts) {
        const x = pt[0] ?? 0, y = pt[1] ?? 0;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      ox = (minX + maxX) * 0.5;
      oy = (minY + maxY) * 0.5;
    } else if (part.shape === 'loft') {
      let minZ = Infinity, maxZ = -Infinity;
      for (const pt of part.pts) {
        const z = pt[2] ?? 0;
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      }
      oz = (minZ + maxZ) * 0.5;
    } else if (part.shape === 'lathe_custom') {
      let minY = Infinity, maxY = -Infinity;
      for (const pt of part.pts) {
        const y = pt[1] ?? 0;
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      oy = (minY + maxY) * 0.5;
    }
    if (part.mirrorX) ox = -ox;
    if (Math.abs(ox) > 0.005 || Math.abs(oy) > 0.005 || Math.abs(oz) > 0.005) {
      return rotateEulerXYZ([ox, oy, oz], part.rotation ?? [0, 0, 0]);
    }
  }
  return [0, 0, 0];
}

export function makeWorldBox(part: BlueprintPart, worldPos: Vec3): WorldBox {
  const half = estimateHalfExtents(part);
  const off = getLocalCenterOffset(part, half);
  const cx = worldPos[0] + off[0];
  const cy = worldPos[1] + off[1];
  const cz = worldPos[2] + off[2];
  return {
    cx,
    cy,
    cz,
    minX: cx - half[0],
    maxX: cx + half[0],
    minY: cy - half[1],
    maxY: cy + half[1],
    minZ: cz - half[2],
    maxZ: cz + half[2],
    hx: half[0],
    hy: half[1],
    hz: half[2],
  };
}

export function aabbGap(a: WorldBox, b: WorldBox): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
  const dz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  return Math.hypot(dx, dy, dz);
}

/**
 * Shortest translation vector moving box `a` so it welds into box `b` with `overlap` inset.
 */
export function computeWeldDelta(a: WorldBox, b: WorldBox, overlap = 0.055): Vec3 {
  // Find signed gap along each axis
  let dx = 0;
  if (a.minX > b.maxX) dx = (b.maxX - overlap) - a.minX;
  else if (b.minX > a.maxX) dx = (b.minX + overlap) - a.maxX;

  let dy = 0;
  if (a.minY > b.maxY) dy = (b.maxY - overlap) - a.minY;
  else if (b.minY > a.maxY) dy = (b.minY + overlap) - a.maxY;

  let dz = 0;
  if (a.minZ > b.maxZ) dz = (b.maxZ - overlap) - a.minZ;
  else if (b.minZ > a.maxZ) dz = (b.minZ + overlap) - a.maxZ;

  // If already touching along all 3 axes, zero delta
  if (dx === 0 && dy === 0 && dz === 0) return [0, 0, 0];
  return [dx, dy, dz];
}

/**
 * Determines whether a raw child position `authoredPos` was written in WORLD coordinates
 * rather than PARENT-LOCAL coordinates by measuring surface contact with the parent AABB.
 * Eliminates the classic LLM bug where Three.js double/triple-adds parent positions!
 */
export function isChildPositionWorldSpace(
  childPart: { shape: PartShape; dims: Vec3; pts?: number[][]; rotation?: Vec3; mirrorX?: boolean },
  authoredPos: Vec3,
  parentPart: BlueprintPart,
  parentWorldPos: Vec3
): boolean {
  const parentBox = makeWorldBox(parentPart, parentWorldPos);
  const fakeChild: BlueprintPart = {
    id: '_probe',
    name: '_probe',
    shape: childPart.shape,
    dims: childPart.dims,
    position: authoredPos,
    rotation: childPart.rotation ?? [0, 0, 0],
    materialIndex: 0,
    pts: childPart.pts,
    mirrorX: childPart.mirrorX,
  };

  // Candidate 1: authoredPos interpreted as parent-local => world = parentWorld + authoredPos
  const localAsWorld: Vec3 = [
    parentWorldPos[0] + authoredPos[0],
    parentWorldPos[1] + authoredPos[1],
    parentWorldPos[2] + authoredPos[2],
  ];
  const gapIfLocal = aabbGap(makeWorldBox(fakeChild, localAsWorld), parentBox);

  // Candidate 2: authoredPos interpreted as already world-space
  const gapIfWorld = aabbGap(makeWorldBox(fakeChild, authoredPos), parentBox);

  // Check distance to parent center (handles nested interiors like cockpit_rim inside canopy)
  const distLocal = Math.hypot(authoredPos[0], authoredPos[1], authoredPos[2]);
  const distWorldToParent = Math.hypot(
    authoredPos[0] - parentWorldPos[0],
    authoredPos[1] - parentWorldPos[1],
    authoredPos[2] - parentWorldPos[2]
  );

  // Strongly prefer local ONLY when parent is far from origin AND local fits flush with parent
  // while world would drop the child far away or at origin.
  const parentFromOrigin = Math.hypot(parentWorldPos[0], parentWorldPos[1], parentWorldPos[2]);
  if (parentFromOrigin < 0.15) return true; // parent near origin => identical

  // Clear local offset (e.g. cockpit_rim p=[0,-0.45,0], jaw p=[0,-0.05,-0.4])
  if (gapIfLocal <= 0.08 && gapIfWorld > gapIfLocal + 0.35) return false;
  // Clear world coord (e.g. tail_rotor_hub p=[0.25,3.3,8.2] on tail_fin_v at [0,3.2,7.8])
  if (gapIfWorld <= 0.35 && gapIfLocal > gapIfWorld + 0.45) return true;
  if (distWorldToParent < distLocal * 0.72) return true;
  if (distLocal < 0.85 && parentFromOrigin > 1.2) return false;
  return gapIfWorld <= gapIfLocal;
}

/**
 * Computes true world positions for all parts, flattening any corrupted parent chains
 * and resolving world-vs-local ambiguity cleanly while preserving articulated kinematic groups.
 */
function resolveAllWorldPositions(parts: BlueprintPart[]): Map<string, Vec3> {
  const byId = new Map<string, BlueprintPart>();
  for (const p of parts) byId.set(p.id, p);

  const resolved = new Map<string, Vec3>();
  const visiting = new Set<string>();

  const solve = (p: BlueprintPart): Vec3 => {
    const cached = resolved.get(p.id);
    if (cached) return cached;
    if (visiting.has(p.id)) {
      resolved.set(p.id, [...p.position]);
      return p.position;
    }
    visiting.add(p.id);
    let pos: Vec3 = [
      Number.isFinite(p.position[0]) ? p.position[0] : 0,
      Number.isFinite(p.position[1]) ? p.position[1] : 0.5,
      Number.isFinite(p.position[2]) ? p.position[2] : 0,
    ];
    if (p.parentId && byId.has(p.parentId) && p.parentId !== p.id) {
      const parent = byId.get(p.parentId)!;
      const pWorld = solve(parent);
      pos = [pWorld[0] + pos[0], pWorld[1] + pos[1], pWorld[2] + pos[2]];
    }
    visiting.delete(p.id);
    resolved.set(p.id, pos);
    return pos;
  };

  for (const p of parts) solve(p);
  return resolved;
}

const KINEMATIC_CHILD_ROLES = new Set([
  'barrel_pitch',
  'spindle_z',
  'gantry_y',
  'jaw',
  'eye_scan',
]);

/**
 * Full 2058 Deterministic 3D Spatial Coherence Solver:
 * 1. Sanitizes NaN / degenerate dims & positions.
 * 2. Strips giant translucent bubbles engulfing vehicles/tanks & faraway stray debris.
 * 3. Flattens non-kinematic parent chains into true world coordinates (zero triple-offset explosions!).
 * 4. Enforces ground-vehicle wheel clearance outside widest central chassis.
 * 5. Runs 3D Connected-Component Graph BFS & auto-welds EVERY floating island flush onto the hero assembly.
 * 6. Resolves gross phasing collisions between solid non-interior hero parts (e.g. box piercing glass canopy).
 * 7. Re-expresses kinematic children cleanly in parent-local space.
 */
export function solveSpatialCoherence(
  inputParts: BlueprintPart[],
  materials: BlueprintMaterialDef[],
  opts: { isVehicle?: boolean; hasWheels?: boolean; hasWings?: boolean } = {}
): { parts: BlueprintPart[]; audit: SpatialAuditReport } {
  const audit: SpatialAuditReport = {
    floatingCount: 0,
    weldedCount: 0,
    swallowedWheelFixes: 0,
    axleOverhangFixes: 0,
    phantomGapFixes: 0,
    dephasedCount: 0,
    outliersRemoved: 0,
    componentCount: 1,
    hasInvalidNumbers: false,
  };

  if (inputParts.length === 0) {
    return { parts: [], audit };
  }

  // Step 1: Deep clone & sanitize numeric safety
  let parts: BlueprintPart[] = inputParts.map((p) => {
    const cleanVec = (v: Vec3, fallback: Vec3): Vec3 => [
      Number.isFinite(v[0]) ? v[0] : ((audit.hasInvalidNumbers = true), fallback[0]),
      Number.isFinite(v[1]) ? v[1] : ((audit.hasInvalidNumbers = true), fallback[1]),
      Number.isFinite(v[2]) ? v[2] : ((audit.hasInvalidNumbers = true), fallback[2]),
    ];
    return {
      ...p,
      dims: cleanVec(p.dims, [0.4, 0.4, 0.4]).map((x) => Math.max(0.025, Math.min(14, Math.abs(x)))) as Vec3,
      position: cleanVec(p.position, [0, 0.5, 0]),
      rotation: cleanVec(p.rotation, [0, 0, 0]),
    };
  });

  // Step 2: Strip stray oversized translucent bubbles engulfing vehicles/tanks
  const hasTank = parts.some((p) => p.shape === 'hollow_tank');
  const hasWheels = opts.hasWheels ?? parts.some((p) => p.shape === 'wheel_spoke' || p.shape === 'tire' || p.role === 'wheel' || p.role === 'steer_wheel');
  const hasWings = opts.hasWings ?? parts.some((p) => p.shape === 'wing_swept' || p.shape === 'wing_airfoil' || p.role === 'wing_l' || p.role === 'wing_r');

  if (hasTank || hasWheels) {
    const filtered = parts.filter((p) => {
      if (p.shape !== 'sphere' && p.shape !== 'lathe_dome' && p.shape !== 'lathe_bell') return true;
      const mat = materials[p.materialIndex];
      const isTranslucent = (mat?.opacity ?? 1) < 0.78 || mat?.textureType === 'water' || mat?.textureType === 'glass';
      if (!isTranslucent) return true;
      const r = Math.max(p.dims[0], p.dims[2]);
      if (r > 1.75) {
        audit.outliersRemoved += 1;
        return false;
      }
      return true;
    });
    if (filtered.length > 0) parts = filtered;
  }

  // Step 3: Resolve true world positions & flatten static parent chains to eliminate additive explosion
  const worldPositions = resolveAllWorldPositions(parts);
  const kinematicLinks = new Map<string, string>();
  const byId = new Map<string, BlueprintPart>();
  for (const p of parts) {
    byId.set(p.id, p);
    if (p.parentId && byId.has(p.parentId) && p.role && KINEMATIC_CHILD_ROLES.has(p.role)) {
      kinematicLinks.set(p.id, p.parentId);
    }
  }
  // Also catch reverse-ordered kinematic links
  for (const p of parts) {
    if (!kinematicLinks.has(p.id) && p.parentId && byId.has(p.parentId) && p.role && KINEMATIC_CHILD_ROLES.has(p.role)) {
      kinematicLinks.set(p.id, p.parentId);
    }
  }

  for (const p of parts) {
    const wp = worldPositions.get(p.id)!;
    p.position = [wp[0], wp[1], wp[2]];
    delete p.parentId;
  }

  // Step 4: Find core hero seed (largest solid part nearest origin)
  const getBox = (p: BlueprintPart) => makeWorldBox(p, p.position);
  let seedIdx = 0;
  let bestScore = -Infinity;
  parts.forEach((p, i) => {
    const b = getBox(p);
    const vol = Math.min(80, 8 * b.hx * b.hy * b.hz);
    const centerPenalty = Math.hypot(b.cx, b.cz) * 0.45;
    const isStructural = p.shape === 'loft' || p.shape === 'car_chassis' || p.shape === 'hollow_tank' || p.shape === 'hull_smooth' || p.shape === 'box' || p.shape === 'extrude_bevel';
    const score = vol * (isStructural ? 1.8 : 0.7) - centerPenalty;
    if (score > bestScore) {
      bestScore = score;
      seedIdx = i;
    }
  });

  // Step 5: Remove extreme unreachable outliers (> 8.5m away from hero core box AND tiny/isolated)
  const seedBox = getBox(parts[seedIdx]);
  const keepAfterOutliers = parts.filter((p, i) => {
    if (i === seedIdx) return true;
    const b = getBox(p);
    const gap = aabbGap(b, seedBox);
    const vol = 8 * b.hx * b.hy * b.hz;
    if (gap > 8.5 && vol < 1.5 && p.role !== 'wheel' && p.role !== 'steer_wheel' && p.role !== 'rotor') {
      audit.outliersRemoved += 1;
      return false;
    }
    return true;
  });
  if (keepAfterOutliers.length > 0 && keepAfterOutliers.length < parts.length) {
    parts = keepAfterOutliers;
    // Re-locate seedIdx
    seedIdx = 0;
    bestScore = -Infinity;
    parts.forEach((p, i) => {
      const b = getBox(p);
      const vol = Math.min(80, 8 * b.hx * b.hy * b.hz);
      const score = vol - Math.hypot(b.cx, b.cz) * 0.45;
      if (score > bestScore) {
        bestScore = score;
        seedIdx = i;
      }
    });
  }

  // Step 6: Ground-vehicle wheel clearance + realistic solid axle strut bridges (never swallow wheels!)
  let boxes = parts.map((p) => getBox(p));

  if (hasWheels && !hasWings) {
    const wheels = parts.filter(
      (p) =>
        (p.shape === 'wheel_spoke' || p.shape === 'tire' || p.role === 'wheel' || p.role === 'steer_wheel') &&
        Math.abs(p.position[0]) > 0.15
    );
    if (wheels.length >= 2) {
      let wheelBottom = Infinity;
      let wheelTop = -Infinity;
      for (const w of wheels) {
        const b = getBox(w);
        wheelBottom = Math.min(wheelBottom, b.minY);
        wheelTop = Math.max(wheelTop, b.maxY);
      }
      let bodyHalfW = 0;
      let chassisPart: BlueprintPart | null = null;
      for (const p of parts) {
        if (p.shape === 'wheel_spoke' || p.shape === 'tire' || p.role === 'wheel' || p.role === 'steer_wheel') continue;
        if (Math.abs(p.position[0]) > 0.7) continue;
        if (p.shape === 'tube' || p.shape === 'poly_extrude' || p.role === 'beacon') continue;
        const b = getBox(p);
        if (b.minY < wheelTop - 0.08 && b.maxY > wheelBottom + 0.12 && b.hx > 0.4 && b.hx < 3.6) {
          if (b.hx > bodyHalfW) {
            bodyHalfW = b.hx;
            chassisPart = p;
          }
        }
      }
      if (bodyHalfW > 0.4) {
        for (const w of wheels) {
          const b = getBox(w);
          const minCenterX = bodyHalfW + b.hx + 0.08;
          if (Math.abs(w.position[0]) < minCenterX) {
            w.position[0] = (w.position[0] < 0 ? -1 : 1) * minCenterX;
            audit.swallowedWheelFixes += 1;
          }
        }
      }
      // Recompute boxes after widening wheels, then add solid axles bridging every outer wheel to chassis
      boxes = parts.map((p) => getBox(p));
      if (chassisPart) {
        const cb = getBox(chassisPart);
        const alreadyHasAxle = (wz: number) =>
          parts.some(
            (p) =>
              (p.shape === 'cylinder' || p.shape === 'box') &&
              Math.abs(p.position[2] - wz) < 0.35 &&
              Math.abs(p.position[1] - (cb.minY - 0.1)) < 0.9 &&
              getBox(p).hx >= bodyHalfW + 0.15
          );
        const uniqueZs: number[] = [];
        for (const w of wheels) {
          if (!uniqueZs.some((z) => Math.abs(z - w.position[2]) < 0.35)) {
            uniqueZs.push(w.position[2]);
          }
        }
        for (const wz of uniqueZs) {
          if (alreadyHasAxle(wz)) continue;
          const axleWheels = wheels.filter((w) => Math.abs(w.position[2] - wz) < 0.35);
          const maxAbsX = Math.max(...axleWheels.map((w) => Math.abs(w.position[0])));
          const avgHalfW = axleWheels.reduce((s, w) => s + getBox(w).hx, 0) / Math.max(1, axleWheels.length);
          // Recess axle beam strictly inside wheel hubs so steel rods never protrude beyond outer rims
          const spanX = Math.max(0.8, (maxAbsX - Math.min(0.18, avgHalfW * 0.45)) * 2);
          const axleY = axleWheels.reduce((s, w) => s + w.position[1], 0) / axleWheels.length;
          parts.push({
            id: `auto_axle_${uniqueZs.indexOf(wz) + 1}`,
            name: 'Axle Beam',
            shape: 'cylinder',
            dims: [0.09, 0.09, spanX],
            position: [0, axleY, wz],
            rotation: [0, 0, Math.PI / 2],
            materialIndex: Math.max(0, parts[seedIdx].materialIndex),
            role: 'static',
          });
          audit.axleOverhangFixes += 1;
        }
        boxes = parts.map((p) => getBox(p));
      }
    }
  }

  // Step 7: Anti-phasing check BEFORE welding so de-phased blocks stay cleanly connected
  const canopies = parts.filter((p) => p.shape === 'car_canopy');
  for (const canopy of canopies) {
    const cb = getBox(canopy);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p === canopy || p.shape === 'loft' || p.shape === 'hull_smooth' || p.shape === 'car_chassis') continue;
      const mat = materials[p.materialIndex];
      if ((mat?.opacity ?? 1) < 0.85) continue;
      if (p.shape !== 'box' && p.shape !== 'extrude_bevel' && p.shape !== 'armor_plate') continue;
      const pb = boxes[i];
      // Allow cockpit seat/HUD strictly INSIDE canopy
      const insideX = pb.minX >= cb.minX + 0.04 && pb.maxX <= cb.maxX - 0.04;
      const insideZ = pb.minZ >= cb.minZ + 0.04 && pb.maxZ <= cb.maxZ - 0.04;
      const insideY = pb.minY >= cb.minY - 0.15 && pb.maxY <= cb.maxY - 0.04;
      if (insideX && insideZ && insideY) continue;
      const ox = Math.min(pb.maxX, cb.maxX) - Math.max(pb.minX, cb.minX);
      const oy = Math.min(pb.maxY, cb.maxY) - Math.max(pb.minY, cb.minY);
      const oz = Math.min(pb.maxZ, cb.maxZ) - Math.max(pb.minZ, cb.minZ);
      if (ox > 0.18 && oy > 0.22 && oz > 0.25 && pb.maxY > cb.maxY - 0.05) {
        if (Math.abs(pb.cx - cb.cx) < 0.25) {
          p.position[2] = cb.maxZ + pb.hz - 0.06;
        } else {
          const pushSign = pb.cx < cb.cx ? -1 : 1;
          p.position[0] += pushSign * (ox + 0.06);
        }
        boxes[i] = getBox(p);
        audit.dephasedCount += 1;
      }
    }
  }

  // Step 8: 3D Connected-Component Contact Graph & Auto-Weld Floating Islands
  const connected = new Set<number>([seedIdx]);
  const weldGapTolerance = 0.075;
  const maxWeldDist = 9.0;

  const expandConnected = () => {
    const queue = Array.from(connected);
    while (queue.length > 0) {
      const i = queue.shift()!;
      for (let j = 0; j < parts.length; j++) {
        if (connected.has(j)) continue;
        if (aabbGap(boxes[i], boxes[j]) <= weldGapTolerance) {
          connected.add(j);
          queue.push(j);
        }
      }
    }
  };

  expandConnected();
  audit.floatingCount = parts.length - connected.size;

  // Map mirror twins so welded pairs move symmetrically when possible
  const twinIndex = new Map<number, number>();
  for (let i = 0; i < parts.length; i++) {
    const id = parts[i].id;
    if (id.endsWith('_l')) {
      const rIdx = parts.findIndex((q) => q.id === id.slice(0, -2) + '_r');
      if (rIdx >= 0) {
        twinIndex.set(i, rIdx);
        twinIndex.set(rIdx, i);
      }
    }
  }

  const hasCenterlineBody = parts.some(
    (p) => Math.abs(p.position[0]) < 0.35 && !twinIndex.has(parts.indexOf(p))
  );

  let guard = 0;
  while (connected.size < parts.length && guard++ < parts.length + 12) {
    let bestFloat = -1;
    let bestTarget = -1;
    let bestGap = Infinity;

    for (let f = 0; f < parts.length; f++) {
      if (connected.has(f)) continue;
      for (const c of connected) {
        const oppositeSide =
          Math.abs(parts[f].position[0]) > 0.35 &&
          Math.abs(parts[c].position[0]) > 0.35 &&
          Math.sign(parts[f].position[0]) === -Math.sign(parts[c].position[0]);
        if (oppositeSide && (!hasCenterlineBody || twinIndex.get(f) === c)) {
          // Never collapse symmetric left/right limbs straight onto each other across the centerline
          continue;
        }
        const g = aabbGap(boxes[f], boxes[c]);
        if (g < bestGap) {
          bestGap = g;
          bestFloat = f;
          bestTarget = c;
        }
      }
    }

    if (bestFloat < 0 || bestTarget < 0 || bestGap > maxWeldDist) {
      break;
    }

    const pf = parts[bestFloat];
    const ptTarget = parts[bestTarget];
    const isWheel = pf.shape === 'wheel_spoke' || pf.shape === 'tire' || pf.role === 'wheel' || pf.role === 'steer_wheel';
    const bTarget = boxes[bestTarget];
    const targetIsWheel =
      ptTarget.shape === 'wheel_spoke' ||
      ptTarget.shape === 'tire' ||
      ptTarget.role === 'wheel' ||
      ptTarget.role === 'steer_wheel';
    const targetIsChassis =
      !targetIsWheel &&
      ptTarget.role !== 'beacon' &&
      Math.max(bTarget.hx, bTarget.hy, bTarget.hz) >= 0.35;

    // NEVER pull cleared ground wheels back inside the chassis! Add a real suspension strut + arm bridging wheel and chassis.
    if (isWheel && !hasWings && targetIsChassis) {
      const bW = boxes[bestFloat];
      const bT = bTarget;
      const side = bW.cx < bT.cx ? -1 : 1;
      const chassisEdgeX = side < 0 ? bT.minX : bT.maxX;
      const wheelEdgeX = side < 0 ? bW.maxX : bW.minX;
      const anchorZ = Math.max(bT.minZ + 0.08, Math.min(bT.maxZ - 0.08, bW.cz));
      const anchorY = Math.max(bT.minY + 0.1, Math.min(bT.maxY - 0.08, bW.cy));
      const armStartX = wheelEdgeX - side * 0.08;
      const armEndX = chassisEdgeX + side * 0.08;
      const armLen = Math.max(0.25, Math.abs(armStartX - armEndX));
      const armCenterX = (armStartX + armEndX) * 0.5;
      const armZSpan = Math.max(0.08, Math.abs(bW.cz - anchorZ));

      // Horizontal suspension arm bridging wheel hub X to chassis edge X
      const armPart: BlueprintPart = {
        id: `auto_strut_${pf.id}`.slice(0, 24),
        name: `${pf.name} Control Arm`,
        shape: 'box',
        dims: [armLen, 0.12, armZSpan + 0.14],
        position: [armCenterX, bW.cy, (bW.cz + anchorZ) * 0.5],
        rotation: [0, 0, 0],
        materialIndex: Math.max(0, parts[seedIdx].materialIndex),
        role: 'static',
      };
      parts.push(armPart);
      boxes.push(getBox(armPart));
      const armIdx = parts.length - 1;

      // If chassis sits higher than wheel hub, add a vertical coilover strut connecting arm to chassis underside
      const yGap = bT.minY - (bW.cy + 0.06);
      if (yGap > -0.05) {
        const strutBot = bW.cy;
        const strutTop = bT.minY + 0.12;
        const strutH = Math.max(0.2, strutTop - strutBot);
        const strutX = Math.max(bT.minX + 0.12, Math.min(bT.maxX - 0.12, chassisEdgeX - side * 0.18));
        const strutPart: BlueprintPart = {
          id: `auto_coil_${pf.id}`.slice(0, 24),
          name: `${pf.name} Strut`,
          shape: 'cylinder',
          dims: [0.075, 0.075, strutH],
          position: [strutX, (strutBot + strutTop) * 0.5, anchorZ],
          rotation: [0, 0, 0],
          materialIndex: Math.max(0, parts[seedIdx].materialIndex),
          role: 'static',
        };
        parts.push(strutPart);
        boxes.push(getBox(strutPart));
        connected.add(parts.length - 1);
      } else if (Math.abs(anchorY - bW.cy) > 0.08) {
        armPart.position[1] = (anchorY + bW.cy) * 0.5;
        armPart.dims[1] = Math.abs(anchorY - bW.cy) + 0.16;
        boxes[armIdx] = getBox(armPart);
      }

      connected.add(armIdx);
      connected.add(bestFloat);
      audit.weldedCount += 1;
      expandConnected();
      continue;
    }

    const [dx, dy, dz] = computeWeldDelta(boxes[bestFloat], boxes[bestTarget], 0.055);
    pf.position[0] += dx;
    pf.position[1] += dy;
    pf.position[2] += dz;
    boxes[bestFloat] = getBox(pf);
    connected.add(bestFloat);
    audit.weldedCount += 1;

    const twin = twinIndex.get(bestFloat);
    if (twin !== undefined && !connected.has(twin)) {
      const pt = parts[twin];
      const origX = pt.position[0];
      const origY = pt.position[1];
      const origZ = pt.position[2];
      pt.position[0] += -dx;
      pt.position[1] += dy;
      pt.position[2] += dz;
      const twinBox = getBox(pt);
      let twinTouches = false;
      for (const c of connected) {
        if (aabbGap(twinBox, boxes[c]) <= weldGapTolerance) {
          twinTouches = true;
          break;
        }
      }
      if (twinTouches) {
        boxes[twin] = twinBox;
        connected.add(twin);
        audit.weldedCount += 1;
      } else {
        // Restore so twin welds cleanly onto its own closest target on the next iteration
        pt.position[0] = origX;
        pt.position[1] = origY;
        pt.position[2] = origZ;
      }
    }

    expandConnected();
  }

  // Step 9: Re-establish valid kinematic parent chains in EXACT parent-local space
  const finalById = new Map(parts.map((p) => [p.id, p]));
  for (const [childId, parentId] of kinematicLinks.entries()) {
    const child = finalById.get(childId);
    const parent = finalById.get(parentId);
    if (!child || !parent || child === parent) continue;
    child.parentId = parentId;
    child.position = [
      child.position[0] - parent.position[0],
      child.position[1] - parent.position[1],
      child.position[2] - parent.position[2],
    ];
  }

  // Final component count check
  const finalWorld = resolveAllWorldPositions(parts);
  const fBoxes = parts.map((p) => makeWorldBox(p, finalWorld.get(p.id)!));
  const fSeen = new Set<number>([0]);
  const fQ = [0];
  while (fQ.length > 0) {
    const cur = fQ.shift()!;
    for (let j = 0; j < parts.length; j++) {
      if (fSeen.has(j)) continue;
      if (aabbGap(fBoxes[cur], fBoxes[j]) <= 0.14) {
        fSeen.add(j);
        fQ.push(j);
      }
    }
  }
  let comps = 1;
  while (fSeen.size < parts.length) {
    let next = -1;
    for (let i = 0; i < parts.length; i++) if (!fSeen.has(i)) { next = i; break; }
    if (next < 0) break;
    comps += 1;
    fSeen.add(next);
    const q = [next];
    while (q.length > 0) {
      const cur = q.shift()!;
      for (let j = 0; j < parts.length; j++) {
        if (fSeen.has(j)) continue;
        if (aabbGap(fBoxes[cur], fBoxes[j]) <= 0.14) {
          fSeen.add(j);
          q.push(j);
        }
      }
    }
  }
  audit.componentCount = comps;

  return { parts, audit };
}
