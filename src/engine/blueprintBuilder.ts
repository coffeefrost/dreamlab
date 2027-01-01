import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BlueprintMaterialDef, BlueprintPart, EntityBlueprint, WorldEntityInstance } from '../shared/types';
import { rescueStencil, getContactShadowTexture, getGlowHaloTexture, getProceduralTextures } from './proceduralTextures';

export interface BuiltEntityRig {
  root: THREE.Group;
  content: THREE.Group;
  shadowDisc: THREE.Mesh;
  roleMap: Record<string, THREE.Object3D[]>;
  baseRotations: Map<THREE.Object3D, THREE.Euler>;
  basePositions: Map<THREE.Object3D, THREE.Vector3>;
  selectionBox: THREE.LineSegments;
  disposables: Array<{ dispose: () => void }>;
}

function flipGeometryX(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
  }
  const idx = geo.getIndex();
  if (idx) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, x1, y1, z1);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function buildGeometry(part: BlueprintPart): THREE.BufferGeometry {
  const [sx, sy, sz] = part.dims;
  const w = Math.max(0.03, Math.abs(sx));
  const h = Math.max(0.03, Math.abs(sy));
  const d = Math.max(0.03, Math.abs(sz));

  switch (part.shape) {
    case 'cylinder':
      return new THREE.CylinderGeometry(w, h, d, 28);
    case 'sphere': {
      const geo = new THREE.SphereGeometry(w, 28, 22);
      if (Math.abs(sy - sx) > 0.01 || Math.abs(sz - sx) > 0.01) {
        geo.scale(1, h / w, d / w);
      }
      return geo;
    }
    case 'cone':
      return new THREE.ConeGeometry(w, h, 24);
    case 'torus':
      return new THREE.TorusGeometry(w, Math.max(0.02, Math.min(h, 0.45)), 16, 32);
    case 'ring':
      return new THREE.TorusGeometry(w, Math.max(0.04, h), 18, 36);
    case 'capsule':
      return new THREE.CapsuleGeometry(w, Math.max(0.05, h - w * 2), 12, 24);
    case 'crystal_shard': {
      // Faceted hexagonal double-tapered crystal prism
      const geo = new THREE.CylinderGeometry(w * 0.14, w, h, 6, 1);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const x = pos.getX(i);
        const z = pos.getZ(i);
        if (y > h * 0.4) {
          pos.setXYZ(i, x * 0.25, h * 0.56, z * 0.25);
        } else if (y < -h * 0.4) {
          pos.setXYZ(i, x * 0.72, y, z * 0.72);
        }
      }
      geo.computeVertexNormals();
      return geo;
    }
    case 'hull_smooth': {
      // Smooth multi-station lofted fuselage / boat hull / organic dragon torso along Z axis
      const pts: THREE.Vector2[] = [];
      const segs = 16;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs; // 0 (tail) .. 1 (nose)
        const y = (t - 0.5) * d;
        const profile = Math.sin(Math.pow(t, 0.78) * Math.PI);
        const r = Math.max(0.02, profile * 0.5);
        pts.push(new THREE.Vector2(r, y));
      }
      const geo = new THREE.LatheGeometry(pts, 26);
      geo.rotateX(Math.PI / 2); // Align along Z axis
      geo.scale(w, h, 1);
      geo.computeVertexNormals();
      return geo;
    }
    case 'wing_swept': {
      // Tapered swept organic airfoil wing with ROOT at x=0 and TIP at +span
      const span = w;
      const rootChord = d;
      const tipChord = d * 0.34;
      const shape = new THREE.Shape();
      shape.moveTo(0, -rootChord * 0.45);
      shape.quadraticCurveTo(span * 0.5, -rootChord * 0.32, span, -tipChord * 0.7);
      shape.lineTo(span, tipChord * 0.45);
      shape.quadraticCurveTo(span * 0.5, rootChord * 0.48, 0, rootChord * 0.55);
      shape.closePath();

      const thick = Math.max(0.03, h * 0.65);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: thick,
        bevelEnabled: true,
        bevelThickness: Math.min(0.05, h * 0.25),
        bevelSize: Math.min(0.06, rootChord * 0.04),
        bevelSegments: 2,
      });
      geo.translate(0, 0, -thick * 0.5);
      geo.rotateX(-Math.PI / 2);
      // Normalize UVs across wing span & chord so panel/carbon textures never stretch or tile harshly
      geo.computeBoundingBox();
      if (geo.boundingBox && geo.attributes.uv) {
        const bb = geo.boundingBox;
        const posAttr = geo.attributes.position as THREE.BufferAttribute;
        const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
        const rx = Math.max(0.1, bb.max.x - bb.min.x);
        const rz = Math.max(0.1, bb.max.z - bb.min.z);
        for (let i = 0; i < posAttr.count; i++) {
          uvAttr.setXY(i, (posAttr.getX(i) - bb.min.x) / rx, (posAttr.getZ(i) - bb.min.z) / rz);
        }
        uvAttr.needsUpdate = true;
      }
      geo.computeVertexNormals();
      return geo;
    }
    case 'car_chassis': {
      // Sculpted aerodynamic supercar side-profile extruded along width (X), facing -Z
      const hl = d * 0.5;
      const shape = new THREE.Shape();
      shape.moveTo(-hl, -h * 0.42);
      shape.lineTo(hl, -h * 0.42);
      shape.lineTo(hl * 1.03, h * 0.04); // aggressive front splitter nose
      shape.quadraticCurveTo(hl * 0.88, h * 0.36, hl * 0.5, h * 0.43); // sculpted hood
      shape.lineTo(hl * 0.14, h * 0.46); // beltline base
      shape.quadraticCurveTo(-hl * 0.3, h * 0.56, -hl * 0.88, h * 0.46); // muscular rear haunch
      shape.lineTo(-hl * 1.02, h * 0.16); // rear fascia
      shape.lineTo(-hl * 0.94, -h * 0.32); // diffuser kick-up
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.2, w * 0.86),
        bevelEnabled: true,
        bevelThickness: Math.min(0.18, w * 0.09),
        bevelSize: Math.min(0.12, h * 0.15),
        bevelSegments: 4,
      });
      geo.translate(0, 0, -Math.max(0.2, w * 0.86) * 0.5);
      geo.rotateY(Math.PI / 2);
      geo.center();
      return geo;
    }
    case 'car_canopy': {
      const hl = d * 0.5;
      const shape = new THREE.Shape();
      shape.moveTo(-hl, -h * 0.5);
      shape.lineTo(hl, -h * 0.5);
      shape.lineTo(hl * 0.46, h * 0.3);
      shape.quadraticCurveTo(hl * 0.04, h * 0.65, -hl * 0.38, h * 0.46);
      shape.lineTo(-hl * 0.96, -h * 0.18);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.2, w * 0.8),
        bevelEnabled: true,
        bevelThickness: Math.min(0.15, w * 0.11),
        bevelSize: Math.min(0.08, h * 0.13),
        bevelSegments: 4,
      });
      geo.translate(0, 0, -Math.max(0.2, w * 0.8) * 0.5);
      geo.rotateY(Math.PI / 2);
      geo.center();
      return geo;
    }
    case 'armor_plate': {
      const hw = w * 0.5;
      const hd = d * 0.5;
      const ch = Math.min(hw, hd) * 0.34;
      const shape = new THREE.Shape();
      shape.moveTo(-hw + ch, -hd);
      shape.lineTo(hw - ch, -hd);
      shape.lineTo(hw, -hd + ch);
      shape.lineTo(hw, hd - ch * 0.7);
      shape.lineTo(hw - ch * 0.7, hd);
      shape.lineTo(-hw + ch * 0.7, hd);
      shape.lineTo(-hw, hd - ch * 0.7);
      shape.lineTo(-hw, -hd + ch);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.05, h * 0.72),
        bevelEnabled: true,
        bevelThickness: Math.min(0.14, h * 0.22),
        bevelSize: Math.min(0.12, Math.min(hw, hd) * 0.14),
        bevelSegments: 3,
      });
      geo.rotateX(-Math.PI / 2);
      geo.center();
      return geo;
    }
    case 'mech_leg_seg': {
      const hw = w * 0.5;
      const hd = d * 0.5;
      const shape = new THREE.Shape();
      shape.moveTo(-hw * 0.78, -h * 0.5);
      shape.lineTo(hw * 0.78, -h * 0.5);
      shape.lineTo(hw, h * 0.18);
      shape.lineTo(hw * 0.65, h * 0.5);
      shape.lineTo(-hw * 0.65, h * 0.5);
      shape.lineTo(-hw, h * 0.18);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.08, hd * 1.5),
        bevelEnabled: true,
        bevelThickness: Math.min(0.09, hd * 0.28),
        bevelSize: Math.min(0.08, hw * 0.16),
        bevelSegments: 3,
      });
      geo.translate(0, 0, -Math.max(0.08, hd * 1.5) * 0.5);
      geo.center();
      return geo;
    }
    case 'wing_airfoil': {
      const chord = d;
      const thick = h;
      const shape = new THREE.Shape();
      shape.moveTo(chord * 0.5, 0);
      shape.quadraticCurveTo(chord * 0.2, thick * 0.9, -chord * 0.5, thick * 0.05);
      shape.quadraticCurveTo(chord * 0.15, -thick * 0.42, chord * 0.5, 0);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: w,
        bevelEnabled: true,
        bevelThickness: Math.min(0.08, w * 0.04),
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -w * 0.5);
      geo.rotateY(Math.PI / 2);
      geo.center();
      return geo;
    }
    case 'tire': {
      const outerR = w;
      const width = h;
      const innerR = Math.max(outerR * 0.56, outerR - d * 0.42);
      const pts: THREE.Vector2[] = [
        new THREE.Vector2(innerR, -width * 0.46),
        new THREE.Vector2(outerR * 0.94, -width * 0.5),
        new THREE.Vector2(outerR, -width * 0.34),
        new THREE.Vector2(outerR, width * 0.34),
        new THREE.Vector2(outerR * 0.94, width * 0.5),
        new THREE.Vector2(innerR, width * 0.46),
        new THREE.Vector2(innerR, -width * 0.46),
      ];
      const geo = new THREE.LatheGeometry(pts, 32);
      geo.center();
      return geo;
    }
    case 'extrude_bevel': {
      const hw = w * 0.5;
      const hd = d * 0.5;
      const r = Math.min(hw, hd) * 0.22;
      const shape = new THREE.Shape();
      shape.moveTo(-hw + r, -hd);
      shape.lineTo(hw - r, -hd);
      shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
      shape.lineTo(hw, hd - r);
      shape.quadraticCurveTo(hw, hd, hw - r, hd);
      shape.lineTo(-hw + r, hd);
      shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
      shape.lineTo(-hw, -hd + r);
      shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.05, h * 0.78),
        bevelEnabled: true,
        bevelThickness: Math.min(0.14, h * 0.16),
        bevelSize: Math.min(0.12, w * 0.08),
        bevelSegments: 3,
      });
      geo.rotateX(-Math.PI / 2);
      geo.center();
      return geo;
    }
    case 'wedge': {
      const shape = new THREE.Shape();
      shape.moveTo(-d * 0.5, -h * 0.5);
      shape.lineTo(d * 0.5, -h * 0.5);
      shape.lineTo(-d * 0.5, h * 0.5);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: w,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -w * 0.5);
      geo.rotateY(-Math.PI / 2);
      geo.center();
      return geo;
    }
    case 'lathe_dome': {
      // Handle both [radius, height, radius] and nose-cone style [radius, radius, length]
      const isNoseConeDims = Math.abs(part.rotation[0]) > 1.0 && d > w * 1.8 && h <= w * 1.25;
      const effH = isNoseConeDims ? d : h;
      const effZScale = isNoseConeDims ? 1 : d / w;
      const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0)]; // Solid flat base cap — eliminates hollow black satellite dish!
      const segs = 22;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const angle = t * (Math.PI * 0.5);
        // Smooth ogive nose profile when elongated; true dome when spherical
        const rProfile = effH > w * 1.5
          ? Math.max(0.008, Math.pow(1 - t, 0.72) * w)
          : Math.max(0.008, Math.cos(angle) * w);
        const yProfile = effH > w * 1.5 ? t * effH : Math.sin(angle) * effH;
        pts.push(new THREE.Vector2(rProfile, yProfile));
      }
      pts.push(new THREE.Vector2(0, effH)); // Solid closed tip cap
      const geo = new THREE.LatheGeometry(pts, 36);
      if (Math.abs(effZScale - 1) > 0.02) {
        geo.scale(1, 1, Math.min(2.2, Math.max(0.45, effZScale)));
      }
      geo.center();
      geo.computeVertexNormals();
      return geo;
    }
    case 'lathe_bell': {
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        pts.push(new THREE.Vector2(t * w, Math.pow(t, 1.75) * h));
      }
      const geo = new THREE.LatheGeometry(pts, 28);
      geo.center();
      return geo;
    }
    case 'tube': {
      // Smooth 3D CatmullRom spline pipe/hose/armrest/horn/cable/tentacle
      const radius = Math.max(0.02, Math.min(0.8, w));
      const pts = part.pts && part.pts.length >= 2
        ? part.pts.map((p) => new THREE.Vector3(p[0] ?? 0, p[1] ?? 0, p[2] ?? 0))
        : [
            new THREE.Vector3(0, -h * 0.5, 0),
            new THREE.Vector3(w * 0.6, 0, d * 0.3),
            new THREE.Vector3(0, h * 0.5, 0),
          ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
      const tubularSegs = Math.max(20, Math.min(64, pts.length * 12));
      return new THREE.TubeGeometry(curve, tubularSegs, radius, 14, false);
    }
    case 'lathe_custom': {
      // Arbitrary smooth revolved silhouette from pts: [[r, y], ...]
      const rawPts = part.pts && part.pts.length >= 2
        ? part.pts.map((p) => new THREE.Vector2(Math.max(0.008, Math.abs(p[0] ?? 0.1)), p[1] ?? 0))
        : [
            new THREE.Vector2(0.01, -h * 0.5),
            new THREE.Vector2(w * 0.5, -h * 0.4),
            new THREE.Vector2(w * 0.35, 0),
            new THREE.Vector2(w * 0.55, h * 0.45),
            new THREE.Vector2(0.01, h * 0.5),
          ];
      const geo = new THREE.LatheGeometry(rawPts, 36);
      geo.computeVertexNormals();
      return geo;
    }
    case 'poly_extrude': {
      // Arbitrary chamfered 2D polygon silhouette pts: [[x, y], ...], thickness d
      const rawPts = part.pts && part.pts.length >= 3
        ? part.pts
        : [
            [-w * 0.5, -h * 0.5],
            [w * 0.5, -h * 0.5],
            [w * 0.35, h * 0.5],
            [-w * 0.35, h * 0.5],
          ];
      const shape = new THREE.Shape();
      shape.moveTo(rawPts[0][0] ?? 0, rawPts[0][1] ?? 0);
      for (let i = 1; i < rawPts.length; i++) {
        shape.lineTo(rawPts[i][0] ?? 0, rawPts[i][1] ?? 0);
      }
      shape.closePath();
      const depth = Math.max(0.03, d * 0.8);
      const bev = part.bevel ?? Math.min(0.06, depth * 0.25);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: bev > 0.004,
        bevelThickness: bev,
        bevelSize: bev * 0.8,
        bevelSegments: 3,
      });
      geo.translate(0, 0, -depth * 0.5);
      geo.computeVertexNormals();
      return geo;
    }
    case 'loft': {
      // Smooth Catmull-Rom multi-station elliptical loft along Z axis from pts: [[width, height, z], ...]
      const rawStations = part.pts && part.pts.length >= 2
        ? [...part.pts].sort((a, b) => (a[2] ?? 0) - (b[2] ?? 0))
        : [
            [w * 0.25, h * 0.25, -d * 0.5],
            [w, h, -d * 0.1],
            [w * 0.85, h * 0.9, d * 0.25],
            [w * 0.2, h * 0.2, d * 0.5],
          ];
      // Spline-interpolate to 18 smooth stations so fuselages/torsos never look faceted or pinched!
      const ctrl = rawStations.map(
        (s) => new THREE.Vector3(Math.max(0.06, Math.abs(s[0] ?? 0.25)), Math.max(0.06, Math.abs(s[1] ?? 0.25)), s[2] ?? 0)
      );
      const curve = ctrl.length >= 3
        ? new THREE.CatmullRomCurve3(ctrl, false, 'centripetal', 0.5)
        : null;
      const numRings = curve ? 18 : rawStations.length;
      const stations: Array<[number, number, number]> = [];
      if (curve) {
        for (let i = 0; i < numRings; i++) {
          const v = curve.getPoint(i / (numRings - 1));
          stations.push([Math.max(0.05, v.x), Math.max(0.05, v.y), v.z]);
        }
      } else {
        for (const v of ctrl) stations.push([v.x, v.y, v.z]);
      }

      const radSegs = 32;
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      const totalLen = Math.max(0.4, stations[stations.length - 1][2] - stations[0][2]);
      const vScale = Math.max(1, Math.min(3.0, totalLen / 3.2));
      for (let s = 0; s < stations.length; s++) {
        const sw = Math.max(0.03, stations[s][0] * 0.5);
        const sh = Math.max(0.03, stations[s][1] * 0.5);
        const sz = stations[s][2];
        const v = (s / Math.max(1, stations.length - 1)) * vScale;
        for (let r = 0; r <= radSegs; r++) {
          const u = r / radSegs;
          const ang = u * Math.PI * 2;
          positions.push(Math.cos(ang) * sw, Math.sin(ang) * sh, sz);
          uvs.push(u, v);
        }
      }
      const stride = radSegs + 1;
      for (let s = 0; s < stations.length - 1; s++) {
        for (let r = 0; r < radSegs; r++) {
          const a = s * stride + r;
          const b = a + 1;
          const c = (s + 1) * stride + r;
          const e = c + 1;
          indices.push(a, b, c, b, e, c);
        }
      }
      // Solid nose & tail end caps so lofted bodies are completely watertight
      const firstZ = stations[0][2];
      const lastZ = stations[stations.length - 1][2];
      const noseCenterIdx = positions.length / 3;
      positions.push(0, 0, firstZ);
      uvs.push(0.5, 0);
      for (let r = 0; r < radSegs; r++) {
        indices.push(noseCenterIdx, r + 1, r);
      }
      const tailCenterIdx = positions.length / 3;
      const lastRingStart = (stations.length - 1) * stride;
      positions.push(0, 0, lastZ);
      uvs.push(0.5, 1);
      for (let r = 0; r < radSegs; r++) {
        indices.push(tailCenterIdx, lastRingStart + r, lastRingStart + r + 1);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }
    case 'box':
    default: {
      // Auto-chamfered machined solid catches specular rim highlights like AAA CAD geometry!
      const minDim = Math.min(w, h, d);
      const radius = part.bevel !== undefined
        ? Math.min(minDim * 0.42, part.bevel)
        : Math.min(minDim * 0.14, 0.065);
      if (radius >= 0.008) {
        return new RoundedBoxGeometry(w, h, d, 3, radius);
      }
      return new THREE.BoxGeometry(w, h, d);
    }
  }
}

/**
 * Builds a multi-walled hollow glass aquarium / display enclosure with brushed metal corner rails
 * and sealed bottom tray so interior fish, coral, seats, or cockpit consoles remain crystal clear!
 */
function buildHollowTankGroup(
  part: BlueprintPart,
  glassMat: THREE.Material,
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const [sx, sy, sz] = part.dims;
  const w = Math.max(0.25, Math.abs(sx));
  const h = Math.max(0.25, Math.abs(sy));
  const d = Math.max(0.25, Math.abs(sz));
  const t = Math.max(0.025, Math.min(0.07, Math.min(w, h, d) * 0.04));

  const group = new THREE.Group();

  // 4 thin crystal glass walls + top lid rim
  const frontBackGeo = new THREE.BoxGeometry(w - t * 1.4, h - t * 2, t * 0.7);
  const leftRightGeo = new THREE.BoxGeometry(t * 0.7, h - t * 2, d - t * 1.4);
  const frontWall = new THREE.Mesh(frontBackGeo, glassMat);
  frontWall.position.z = -d * 0.5 + t * 0.45;
  const backWall = new THREE.Mesh(frontBackGeo, glassMat);
  backWall.position.z = d * 0.5 - t * 0.45;
  const leftWall = new THREE.Mesh(leftRightGeo, glassMat);
  leftWall.position.x = -w * 0.5 + t * 0.45;
  const rightWall = new THREE.Mesh(leftRightGeo, glassMat);
  rightWall.position.x = w * 0.5 - t * 0.45;
  group.add(frontWall, backWall, leftWall, rightWall);
  disposables.push(frontBackGeo, leftRightGeo);

  // Sleek brushed titanium structural frame rails & sealed tray
  const metalTex = getProceduralTextures('brushed_metal', anisotropy);
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#4B5563',
    metalness: 0.88,
    roughness: 0.28,
    map: metalTex?.map,
    normalMap: metalTex?.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    envMapIntensity: 1.55,
  });
  const baseGeo = new RoundedBoxGeometry(w + t * 0.4, t * 1.8, d + t * 0.4, 2, t * 0.4);
  const baseTray = new THREE.Mesh(baseGeo, frameMat);
  baseTray.position.y = -h * 0.5 + t * 0.9;
  group.add(baseTray);

  const pillarGeo = new RoundedBoxGeometry(t * 1.6, h, t * 1.6, 2, t * 0.35);
  for (const sxSign of [-1, 1]) {
    for (const szSign of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, frameMat);
      pillar.position.set(sxSign * (w * 0.5 - t * 0.4), 0, szSign * (d * 0.5 - t * 0.4));
      group.add(pillar);
    }
  }
  const topRailXGeo = new RoundedBoxGeometry(w + t * 0.2, t * 1.2, t * 1.4, 2, t * 0.3);
  const topRailZGeo = new RoundedBoxGeometry(t * 1.4, t * 1.2, d + t * 0.2, 2, t * 0.3);
  for (const szSign of [-1, 1]) {
    const r = new THREE.Mesh(topRailXGeo, frameMat);
    r.position.set(0, h * 0.5 - t * 0.6, szSign * (d * 0.5 - t * 0.4));
    group.add(r);
  }
  for (const sxSign of [-1, 1]) {
    const r = new THREE.Mesh(topRailZGeo, frameMat);
    r.position.set(sxSign * (w * 0.5 - t * 0.4), h * 0.5 - t * 0.6, 0);
    group.add(r);
  }
  disposables.push(frameMat, baseGeo, pillarGeo, topRailXGeo, topRailZGeo);

  return group;
}

/**
 * Builds a high-craft multi-spoke automotive performance wheel (rounded tire + concave 5-twin-spoke alloy rim
 * + ventilated brake disc + painted caliper + center lock nut). Axis lies along Y (rotate [0,0,PI/2] for cars).
 */
function buildSpokeWheelGroup(
  part: BlueprintPart,
  tireMat: THREE.Material,
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Group {
  const outerR = Math.max(0.18, Math.abs(part.dims[0]));
  const width = Math.max(0.12, Math.abs(part.dims[1]));
  const rimR = outerR * 0.68;

  const group = new THREE.Group();

  // Rounded treaded tire profile
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.96, -width * 0.45),
    new THREE.Vector2(outerR * 0.94, -width * 0.5),
    new THREE.Vector2(outerR, -width * 0.34),
    new THREE.Vector2(outerR, width * 0.34),
    new THREE.Vector2(outerR * 0.94, width * 0.5),
    new THREE.Vector2(rimR * 0.96, width * 0.45),
    new THREE.Vector2(rimR * 0.96, -width * 0.45),
  ];
  const tireGeo = new THREE.LatheGeometry(pts, 32);
  tireGeo.center();
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.userData.instanceId = '';
  group.add(tireMesh);
  disposables.push(tireGeo);

  // Polished titanium outer barrel lip & concave twin spokes
  const metalTex = getProceduralTextures('brushed_metal', anisotropy);
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#D5DCE6',
    metalness: 0.96,
    roughness: 0.16,
    map: metalTex?.map,
    normalMap: metalTex?.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    envMapIntensity: 1.6,
  });
  const barrelGeo = new THREE.TorusGeometry(rimR * 0.95, outerR * 0.055, 10, 28);
  barrelGeo.rotateX(Math.PI / 2);
  const barrelTop = new THREE.Mesh(barrelGeo, rimMat);
  barrelTop.position.y = width * 0.32;
  const barrelBot = new THREE.Mesh(barrelGeo, rimMat);
  barrelBot.position.y = -width * 0.32;
  group.add(barrelTop, barrelBot);
  disposables.push(barrelGeo, rimMat);

  // Inner dark recessed drum
  const drumMat = new THREE.MeshStandardMaterial({ color: '#14171D', metalness: 0.6, roughness: 0.42 });
  const drumGeo = new THREE.CylinderGeometry(rimR * 0.9, rimR * 0.9, width * 0.62, 24);
  const drum = new THREE.Mesh(drumGeo, drumMat);
  group.add(drum);
  disposables.push(drumGeo, drumMat);

  // 5 concave Y-spokes on both faces
  const spokeGeo = new THREE.BoxGeometry(rimR * 0.92, width * 0.08, outerR * 0.08);
  for (let i = 0; i < 5; i++) {
    const baseAngle = (i / 5) * Math.PI * 2;
    for (const spread of [-0.14, 0.14]) {
      for (const faceSign of [-1, 1]) {
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        const ang = baseAngle + spread;
        spoke.position.set(
          Math.cos(ang) * rimR * 0.48,
          faceSign * width * 0.33,
          Math.sin(ang) * rimR * 0.48
        );
        spoke.rotation.y = -ang;
        spoke.rotation.z = faceSign * -0.14;
        group.add(spoke);
      }
    }
  }
  disposables.push(spokeGeo);

  // Ventilated ceramic brake disc + glowing performance caliper
  const rotorMat = new THREE.MeshStandardMaterial({ color: '#6E7580', metalness: 0.88, roughness: 0.32 });
  const rotorGeo = new THREE.CylinderGeometry(rimR * 0.68, rimR * 0.68, width * 0.14, 24);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  group.add(rotor);
  disposables.push(rotorGeo, rotorMat);

  const caliperMat = new THREE.MeshStandardMaterial({
    color: '#F97316',
    emissive: '#EA580C',
    emissiveIntensity: 0.35,
    metalness: 0.35,
    roughness: 0.25,
  });
  const caliperGeo = new THREE.BoxGeometry(rimR * 0.32, width * 0.34, rimR * 0.48);
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(0, 0, rimR * 0.56);
  group.add(caliper);
  disposables.push(caliperGeo, caliperMat);

  // Anodized center lock hub cap
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.18, rimR * 0.24, width * 0.82, 16);
  const hub = new THREE.Mesh(hubGeo, caliperMat);
  group.add(hub);
  disposables.push(hubGeo);

  return group;
}

function buildMaterial(
  def: BlueprintMaterialDef,
  anisotropy: number,
  isSoftwareGl: boolean,
  weathered: boolean
): THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial {
  const texSet = getProceduralTextures(def.textureType, anisotropy, weathered);
  const useClearcoat = !isSoftwareGl && (def.clearcoat ?? 0) > 0;
  const transparent = (def.opacity ?? 1) < 0.99;

  const baseColor = new THREE.Color(def.color);
  // Prevent crushed pitch-black silhouettes on metallic/painted hero panels while keeping tires dark
  if (def.textureType !== 'rubber' && def.textureType !== 'screen' && def.textureType !== 'hazard') {
    const luma = baseColor.r * 0.2126 + baseColor.g * 0.7152 + baseColor.b * 0.0722;
    const minLuma = def.metalness > 0.5 ? 0.085 : 0.045;
    if (luma < minLuma) {
      baseColor.lerp(new THREE.Color(def.metalness > 0.5 ? '#526075' : '#2D3440'), 0.65);
    }
  }

  const baseParams: THREE.MeshStandardMaterialParameters = {
    color: texSet && def.textureType === 'screen' ? '#ffffff' : baseColor,
    metalness: Math.min(0.95, Math.max(0, def.metalness)),
    roughness: Math.min(1, Math.max(0.14, def.roughness)),
    transparent,
    depthWrite: !transparent,
    opacity: def.opacity ?? 1,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide,
    envMapIntensity: def.metalness > 0.5 ? 1.72 : def.clearcoat ? 1.38 : 1.08,
  };

  if (texSet) {
    baseParams.map = texSet.map;
    if (texSet.normalMap) {
      baseParams.normalMap = texSet.normalMap;
      const nScale =
        def.textureType === 'carbon' ? 0.14 :
        def.textureType === 'brushed_metal' ? 0.16 :
        def.textureType === 'chitin' || def.textureType === 'ceramic' ? 0.24 :
        def.textureType === 'scales' ? 0.34 :
        0.3;
      baseParams.normalScale = new THREE.Vector2(nScale, nScale);
    } else if (texSet.bumpMap) {
      baseParams.bumpMap = texSet.bumpMap;
      baseParams.bumpScale = 0.028;
    }
    if (texSet.roughnessMap) {
      baseParams.roughnessMap = texSet.roughnessMap;
    }
    if (def.textureType === 'hazard' || def.textureType === 'screen') {
      baseParams.color = new THREE.Color('#ffffff');
    }
  }

  if (def.emissive) {
    baseParams.emissive = new THREE.Color(def.emissive);
    baseParams.emissiveIntensity = def.emissiveIntensity ?? 1.4;
  }

  const isRefractive = def.textureType === 'glass' || def.textureType === 'water';
  const usePhysical = !isSoftwareGl && ((def.clearcoat ?? 0) > 0 || (isRefractive && (def.transmission ?? 0) > 0));

  if (usePhysical) {
    return new THREE.MeshPhysicalMaterial({
      ...baseParams,
      ...(isRefractive
        ? {
            transparent: true,
            opacity: Math.max(0.24, Math.min(0.54, def.opacity ?? 0.36)),
            roughness: Math.max(0.02, Math.min(0.11, def.roughness)),
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.03,
            ior: def.ior ?? (def.textureType === 'water' ? 1.33 : 1.52),
            reflectivity: 0.98,
            envMapIntensity: 2.35,
            depthWrite: false,
          }
        : {
            clearcoat: def.clearcoat,
            clearcoatRoughness: Math.max(0.03, def.roughness * 0.35),
          }),
    });
  }

  return new THREE.MeshStandardMaterial(baseParams);
}

export function buildEntityRig(
  instance: WorldEntityInstance,
  anisotropy: number,
  isSoftwareGl: boolean
): BuiltEntityRig {
  const bp: EntityBlueprint = instance.blueprint;
  const root = new THREE.Group();
  root.name = `entity_${instance.instanceId}`;
  root.userData.instanceId = instance.instanceId;

  const content = new THREE.Group();
  content.scale.setScalar(instance.scale);
  root.add(content);

  const disposables: Array<{ dispose: () => void }> = [];
  const geometryCache = new Map<string, THREE.BufferGeometry>();
  const doubleSided = new Map<THREE.Material, THREE.Material>();
  const weathered = /weathered|worn|industrial/i.test(bp.prompt);
  let stencil: THREE.MeshStandardMaterial | undefined;
  const materials = bp.materialPalette.map((def) => {
    const m = buildMaterial(def, anisotropy, isSoftwareGl, weathered);
    disposables.push(m);
    return m;
  });

  const roleMap: Record<string, THREE.Object3D[]> = {};
  const baseRotations = new Map<THREE.Object3D, THREE.Euler>();
  const basePositions = new Map<THREE.Object3D, THREE.Vector3>();
  const partMap = new Map<string, THREE.Object3D>();

  const haloTex = getGlowHaloTexture();

  for (let i = 0; i < bp.parts.length; i++) {
    const p = bp.parts[i];
    const matDef = bp.materialPalette[Math.min(bp.materialPalette.length - 1, Math.max(0, p.materialIndex))] ?? bp.materialPalette[0];
    const mat = materials[Math.min(materials.length - 1, Math.max(0, p.materialIndex))] ?? materials[0];

    let obj: THREE.Object3D;

    if (p.shape === 'wheel_spoke') {
      const wheelGroup = buildSpokeWheelGroup(p, mat, anisotropy, disposables);
      wheelGroup.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = !isSoftwareGl && (p.castShadow ?? true);
          child.receiveShadow = !isSoftwareGl;
          child.userData.partId = p.id;
          child.userData.instanceId = instance.instanceId;
          child.userData.role = p.role ?? 'static';
        }
      });
      obj = wheelGroup;
    } else if (p.shape === 'hollow_tank') {
      const tankGroup = buildHollowTankGroup(p, mat, anisotropy, disposables);
      tankGroup.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = !isSoftwareGl;
          child.userData.partId = p.id;
          child.userData.instanceId = instance.instanceId;
          child.userData.role = p.role ?? 'static';
        }
      });
      obj = tankGroup;
    } else {
      const decal = p.shape === 'box' && /^stencil_07(?:_|$)/.test(p.id);
      const key = JSON.stringify([p.shape,p.dims,p.bevel,p.pts,p.mirrorX,Math.abs(p.rotation[0])>1,decal]);
      let geo = geometryCache.get(key);
      if (!geo) {
        geo = decal ? new THREE.PlaneGeometry(p.dims[0], p.dims[1]) : buildGeometry(p);
        if (p.mirrorX && !decal) flipGeometryX(geo);
        geometryCache.set(key,geo);
        disposables.push(geo);
      }
      let useMat: THREE.Material = mat;
      if (decal) {
        if (!stencil) {
          stencil = new THREE.MeshStandardMaterial({
            map: rescueStencil(anisotropy), alphaTest: .44, roughness: .72,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
          });
          disposables.push(stencil);
        }
        useMat = stencil;
      } else if (['loft','poly_extrude','lathe_custom','lathe_dome','wing_swept'].includes(p.shape)
        && mat.side !== THREE.DoubleSide) {
        if (!doubleSided.has(mat)) {
          const clone = mat.clone();
          clone.side = THREE.DoubleSide;
          doubleSided.set(mat,clone);
          disposables.push(clone);
        }
        useMat = doubleSided.get(mat)!;
      }
      const mesh = new THREE.Mesh(geo, useMat);
      mesh.castShadow = !isSoftwareGl && (p.castShadow ?? true) && !((matDef?.opacity ?? 1) < 0.7);
      mesh.receiveShadow = !isSoftwareGl;
      obj = mesh;
    }

    obj.name = p.name;
    obj.userData.partId = p.id;
    obj.position.set(p.position[0], p.position[1], p.position[2]);
    obj.rotation.set(p.rotation[0], p.rotation[1], p.rotation[2]);
    obj.userData.instanceId = instance.instanceId;
    obj.userData.role = p.role ?? 'static';

    // Crisp restrained additive glow halo strictly on small emissive optics, thrusters & beacons
    const maxDim = Math.max(p.dims[0], p.dims[1], p.dims[2]);
    const allowHalo =
      matDef?.emissive &&
      (matDef.emissiveIntensity ?? 0) >= 1.25 &&
      matDef.textureType !== 'water' &&
      matDef.textureType !== 'glass' &&
      p.shape !== 'hollow_tank' &&
      maxDim <= 0.9;
    if (allowHalo && matDef.emissive) {
      const spriteMat = new THREE.SpriteMaterial({
        map: haloTex,
        color: new THREE.Color(matDef.emissive),
        transparent: true,
        opacity: Math.min(0.45, (matDef.emissiveIntensity ?? 1.4) * 0.2),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(spriteMat);
      const haloSize = Math.max(0.32, Math.min(1.4, maxDim * 1.8));
      halo.scale.set(haloSize, haloSize, 1);
      obj.add(halo);
      disposables.push(spriteMat);
    }

    if (p.parentId && partMap.has(p.parentId)) {
      partMap.get(p.parentId)!.add(obj);
    } else {
      content.add(obj);
    }
    partMap.set(p.id, obj);

    const role = p.role ?? 'static';
    if (role !== 'static') {
      if (!roleMap[role]) roleMap[role] = [];
      roleMap[role].push(obj);
    }
    baseRotations.set(obj, obj.rotation.clone());
    basePositions.set(obj, obj.position.clone());
  }

  // Ensure bottom-center grounding flush to y = 0
  content.updateMatrixWorld(true);
  // Sprites and decorative lights must not change where the wheels meet the road.
  const box = new THREE.Box3();
  content.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    const geometry = child.geometry as THREE.BufferGeometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if(geometry.boundingBox) box.union(geometry.boundingBox.clone().applyMatrix4(child.matrixWorld));
  });
  if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 0.01 && bp.animation.idleMode !== 'hover') {
    content.position.y -= box.min.y;
  }

  // Dynamic colored accent PointLight on flagship emissive heroes
  const heroEmissive = bp.materialPalette.find((m) => m.emissive && (m.emissiveIntensity ?? 0) >= 1.5);
  if (heroEmissive && (bp.category === 'creature' || bp.category === 'machine' || bp.category === 'vehicle')) {
    const light = new THREE.PointLight(heroEmissive.emissive, bp.category === 'creature' ? 14 : 6.5, bp.category === 'creature' ? 16 : 9, 1.8);
    if (bp.category === 'creature') {
      light.position.set(0, 3.6, -2.8);
    } else if (bp.id === 'cnc') {
      light.position.set(0, 2.7, 0.2);
    } else {
      light.position.set(0, 1.2, -2.6);
    }
    content.add(light);
  }

  // Deep radial contact shadow disc directly beneath object
  const shadowRadius = Math.max(1.0, bp.physics.radius * instance.scale * 1.3);
  const shadowGeo = new THREE.CircleGeometry(shadowRadius, 32);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: bp.animation.idleMode === 'hover' ? 0.35 : 0.72,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);
  disposables.push(shadowGeo, shadowMat);

  // Sleek amber circular ground selection ring (no harsh 3D wireframe box cluttering hero models)
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const ringR = Math.max(1.0, Math.hypot(size.x, size.z) * 0.56);
  const ringGeo = new THREE.RingGeometry(ringR - 0.08, ringR, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const edgesGeo = new THREE.EdgesGeometry(ringGeo);
  ringGeo.dispose();
  const edgesMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.8 });
  const selectionBox = new THREE.LineSegments(edgesGeo, edgesMat);
  selectionBox.position.set(0, 0.045, 0);
  selectionBox.visible = false;
  root.add(selectionBox);
  disposables.push(edgesGeo, edgesMat);

  root.position.set(instance.position[0], instance.position[1], instance.position[2]);
  root.rotation.set(instance.rotation[0], instance.rotation[1], instance.rotation[2]);

  return {
    root,
    content,
    shadowDisc,
    roleMap,
    baseRotations,
    basePositions,
    selectionBox,
    disposables,
  };
}

export function disposeEntityRig(rig: BuiltEntityRig) {
  for (const d of rig.disposables) {
    d.dispose();
  }
}

export function buildPeerAvatar(colorHex: string, isSoftwareGl: boolean): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    metalness: 0.35,
    roughness: 0.38,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#181C24',
    metalness: 0.82,
    roughness: 0.28,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 1.8,
    roughness: 0.08,
  });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 8, 16), bodyMat);
  torso.position.y = 0.95;
  torso.castShadow = !isSoftwareGl;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), bodyMat);
  head.position.y = 1.62;
  head.castShadow = !isSoftwareGl;
  g.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.16), visorMat);
  visor.position.set(0, 1.64, -0.2);
  g.add(visor);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.22), darkMat);
  pack.position.set(0, 1.05, 0.28);
  g.add(pack);

  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getGlowHaloTexture(),
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  halo.scale.set(0.95, 0.95, 1);
  halo.position.set(0, 1.64, -0.24);
  g.add(halo);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.58, 18).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: getContactShadowTexture(), transparent: true, opacity: 0.65, depthWrite: false })
  );
  shadowDisc.position.y = 0.02;
  g.add(shadowDisc);

  return g;
}
