import type {EntityBlueprint, Vec3} from '../shared/types.ts';
import {aabbGap, makeWorldBox, type WorldBox} from '../shared/spatialSolver.ts';
import {ARENA_RADIUS} from './physics.ts';

export interface SceneItem {
  blueprint: EntityBlueprint;
  position: Vec3;
  rotation: Vec3;
  scale: number;
}
type Obstacle = Pick<SceneItem, 'position' | 'blueprint'> & Partial<SceneItem>;
export interface SceneOptions {
  origin?: Vec3;
  yaw?: number;
  maxEntities?: number;
  target?: EntityBlueprint;
  obstacles?: readonly Obstacle[];
}

export type Relation = 'left'|'right'|'front'|'behind'|'above'|'under'|'on'|'beside';
type Bounds = { x: number; z: number; height: number; error?: string };
type Body = Bounds & {position: Vec3};

export function measure({blueprint: bp, rotation, scale = bp.scale}: Obstacle): Bounds {
  const yaw = rotation?.[1] ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
  let x = 0, z = 0, bottom = Infinity, top = -Infinity;
  const positions = new Map<string, Vec3>();
  const boxes: WorldBox[] = [];
  let error: string | undefined;
  for (const p of bp.parts) {
    const parent = p.parentId ? positions.get(p.parentId) : undefined;
    if (positions.has(p.id) || (p.parentId && !parent)) error = 'Check part hierarchy at ' + p.name;
    if (!bp.materialPalette[p.materialIndex] || !p.dims.every(v => v > 0)
        || ![...p.position, ...p.dims, ...p.rotation, ...p.pts?.flat() ?? []].every(Number.isFinite)) {
      error = 'Invalid geometry or material on ' + p.name;
      continue;
    }
    // Conservative layout estimates. Like the spatial solver these use authored
    // local offsets, not the changing pose of articulated joints during play.
    const pos = p.position.map((v,i) => v + (parent?.[i] ?? 0)) as Vec3;
    positions.set(p.id, pos);
    const b = makeWorldBox(p, pos);
    boxes.push(b);
    x = Math.max(x, Math.abs(b.cx*c + b.cz*s) + Math.abs(c)*b.hx + Math.abs(s)*b.hz);
    z = Math.max(z, Math.abs(b.cz*c - b.cx*s) + Math.abs(c)*b.hz + Math.abs(s)*b.hx);
    bottom = Math.min(bottom, b.minY);
    top = Math.max(top, b.maxY);
  }
  if (!boxes.length || !(scale > 0) || ![x,z,top,bottom,scale].every(Number.isFinite)) {
    return {x: 0, z: 0, height: 0, error: 'Empty or invalid geometry'};
  }
  // Flag distant islands, allowing small seams, glows and suspension travel.
  const tolerance = Math.max(0.35, bp.physics.radius * 0.32);
  if (!error && boxes.length < 500) {
    const seen = new Set([0]);
    for (const i of seen) {
      for (let j = 1; j < boxes.length; j++) {
        if (!seen.has(j) && aabbGap(boxes[i], boxes[j]) < tolerance) seen.add(j);
      }
    }
    if (seen.size < boxes.length) error = 'Check attachment of ' + bp.parts[boxes.findIndex((_,i) => !seen.has(i))].name;
  }
  const min = bp.physics.radius * 0.8;
  return {x: Math.max(min,x)*scale, z: Math.max(min,z)*scale, height: (top-bottom)*scale, error};
}

export function overlap(a: Body,b: Body): boolean {
  return Math.abs(a.position[0]-b.position[0]) < a.x + b.x - 0.02
      && Math.abs(a.position[2]-b.position[2]) < a.z + b.z - 0.02
      && a.position[1] < b.position[1] + b.height - 0.02
      && b.position[1] < a.position[1] + a.height - 0.02;
}

export function layout(groups: {items: SceneItem[]; relation?: Relation}[], options: SceneOptions): void {
  const origin = options.origin ?? [0, 0, 0];
  const bodies: Body[] = [];
  let previous: Body | undefined;
  for (const group of groups) {
    if (!group.items.length) continue;
    const bounds = measure(group.items[0]);
    const n = group.items.length;
    const columns = n <= 4 ? n : Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n/columns);
    const w = bounds.x * 2 + 0.65, d = bounds.z * 2 + 0.65;
    const current: Body = {...bounds, x: (columns*w - 0.65)/2, z: (rows*d - 0.65)/2, position: [0,0,0]};
    const p = current.position;
    const rel = group.relation;
    if (previous) {
      const [px, py, pz] = previous.position;
      const dx = current.x + previous.x + 0.8, dz = current.z + previous.z + 0.8;
      p[0] = px;
      p[2] = pz;
      if (rel === 'front' || rel === 'behind') {
        p[2] += rel === 'front' ? -dz : dz;
        p[0] += dx * 0.42; // retain a sight line to the rear subject
      } else if (rel === 'above' || rel === 'on') {
        const lift = current.height + (rel === 'on' ? 0 : 1.2) - py;
        for (const b of bodies) b.position[1] += Math.max(0,lift);
        p[1] = Math.max(0,-lift);
      } else if (rel === 'under') p[1] = py + previous.height + 1.2;
      else p[0] += rel === 'right' ? -dx : dx;
      // Preserve the named axis in a chain that doubles back on itself.
      while (bodies.some(b => overlap(b,current))) p[rel === 'front' || rel === 'behind' ? 0 : 2] += 1;
    }
    for (let i = 0; i < n; i++) {
      const item = group.items[i];
      const row = Math.floor(i/columns), rowSize = Math.min(columns,n-row*columns);
      item.position = [p[0] + (i%columns-(rowSize-1)/2)*w, p[1], p[2]+(row-(rows-1)/2)*d];
      bodies.push({...bounds, position: item.position});
    }
    previous = current;
  }
  if (!bodies.length) return;
  const mid = (axis: 0|2, dim: 'x'|'z') => (Math.max(...bodies.map(b=>b.position[axis]+b[dim]))
    + Math.min(...bodies.map(b=>b.position[axis]-b[dim])))/2;
  const cx = mid(0,'x'), cz = mid(2,'z');
  const obstacles = (options.obstacles ?? []).map(o=>({...measure(o), position:o.position}));
  // Move the entire arrangement as one unit so earlier creations are untouched.
  let dx = origin[0]-cx, dz = origin[2]-cz;
  for (let i=0; i<620; i++) {
    const x = origin[0]-cx + Math.sqrt(i)*2.3*Math.cos(i*2.4);
    const z = origin[2]-cz + Math.sqrt(i)*2.3*Math.sin(i*2.4);
    if (bodies.every(b=>{
      const position: Vec3 = [x+b.position[0], origin[1]+b.position[1],z+b.position[2]];
      return Math.hypot(position[0],position[2]) < ARENA_RADIUS-2 && !obstacles.some(o=>overlap({...b,position},o));
    })) { dx=x; dz=z; break; }
  }
  for (const g of groups) for (const item of g.items) {
    const p = item.position;
    if (p[1]>0) item.blueprint.physics.isStatic = true;
    p[0] += dx; p[1] += origin[1]; p[2] += dz;
  }
}
