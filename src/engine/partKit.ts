import type { BlueprintPart, EntityBlueprint, Vec3 } from '../shared/types.ts';

export type Assembly = Pick<EntityBlueprint,
  'category' | 'description' | 'parts' | 'physics' | 'animation' | 'audio' | 'script' | 'controlsHint' | 'maxHp'
> & { baseScale?: number };

export const halfPi = Math.PI / 2;
export const sides = [[-1, 'l'], [1, 'r']] as const;

/** Local metres. The ground is Y=0, the nose is -Z. Children use parent-local poses. */
export class PartKit {
  readonly parts: BlueprintPart[] = [];

  add(id: string, shape: BlueprintPart['shape'], dims: Vec3, position: Vec3, mat: number,
      rotation: Vec3 = [0, 0, 0], extra: Partial<BlueprintPart> = {}): BlueprintPart {
    const p: BlueprintPart = {
      id, name: id.replaceAll('_', ' '), shape, dims, position, rotation,
      materialIndex: mat, role: 'static', ...extra,
    };
    this.parts.push(p);
    return p;
  }

  box(id: string, dims: Vec3, pos: Vec3, mat: number, rot?: Vec3, bevel?: number) {
    return this.add(id, 'box', dims, pos, mat, rot, { bevel });
  }

  /** Orient the local Y axis of a cylinder exactly from a to b, including oblique joints. */
  rod(id: string, a: Vec3, b: Vec3, radius: number, mat: number, endRadius = radius) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    return this.add(id, 'cylinder', [endRadius, radius, Math.hypot(x, y, z)],
      [a[0] + x / 2, a[1] + y / 2, a[2] + z / 2], mat,
      [Math.atan2(z, y), 0, Math.atan2(-x, Math.hypot(y, z))]);
  }

  tube(id: string, pts: Vec3[], r: number, mat: number) {
    const pos = pts[0];
    return this.add(id, 'tube', [r, r, r], [...pos], mat, undefined, {
      pts: pts.map(p => p.map((v, axis) => v - pos[axis])),
    });
  }

  loft(id: string, pos: Vec3, stations: Vec3[], mat: number, rot?: Vec3) {
    const w = Math.max(...stations.map(p => p[0]));
    const h = Math.max(...stations.map(p => p[1]));
    return this.add(id, 'loft', [w, h, stations[stations.length - 1][2] - stations[0][2]],
      pos, mat, rot, { pts: stations });
  }

  lathe(id: string, pos: Vec3, profile: number[][], mat: number, rot?: Vec3) {
    const r = Math.max(...profile.map(p => p[0]));
    const heights = profile.map(p => p[1]);
    return this.add(id, 'lathe_custom', [r, Math.max(...heights) - Math.min(...heights), r],
      pos, mat, rot, { pts: profile });
  }

  plate(id: string, pos: Vec3, outline: number[][], thickness: number, mat: number,
        rot: Vec3 = [0, 0, 0], bevel = 0.012) {
    const width = (k: number) => {
      const a = outline.map(p => p[k]);
      return Math.max(...a) - Math.min(...a);
    };
    return this.add(id, 'poly_extrude', [width(0), width(1), thickness], pos, mat, rot, {
      pts: outline, bevel,
    });
  }
}
