import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aabbGap,
  estimateHalfExtents,
  isChildPositionWorldSpace,
  makeWorldBox,
  solveSpatialCoherence,
} from './spatialSolver.ts';
import { parseNdjsonLine, StreamingBlueprintBuilder } from './ndjsonForge.ts';
import type { BlueprintMaterialDef, BlueprintPart } from './types.ts';

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ARCHETYPES = [
  'stealth_jet',
  'attack_heli',
  'mech_dragon',
  'aquarium_monster_truck',
  'supercar',
  'cnc_machine',
  'spaceship',
  'spider_mech',
  'turret_tank',
  'castle_tower',
] as const;

function makeMaterials(): BlueprintMaterialDef[] {
  return [
    { name: 'Alloy', color: '#64748B', metalness: 0.85, roughness: 0.28, textureType: 'brushed_metal' },
    { name: 'Glass', color: '#88CCFF', metalness: 0.05, roughness: 0.08, opacity: 0.35, textureType: 'glass' },
    { name: 'Rubber', color: '#1A1C20', metalness: 0.05, roughness: 0.9, textureType: 'rubber' },
    { name: 'Water', color: '#38BDF8', metalness: 0.0, roughness: 0.08, opacity: 0.32, textureType: 'water' },
    { name: 'Gold', color: '#D9A74A', metalness: 0.92, roughness: 0.22, textureType: 'gold' },
  ];
}

test('world-vs-local parent disambiguator matches real helicopter failure cases', () => {
  const fuselage: BlueprintPart = {
    id: 'fuselage', name: 'Fuselage', shape: 'loft', dims: [2.4, 2.0, 7.0],
    position: [0, 2.2, -0.2], rotation: [0, 0, 0], materialIndex: 0,
    pts: [[0.5, 0.5, -3.5], [2.4, 2.0, 0], [0.8, 0.8, 3.5]],
  };
  const canopy: BlueprintPart = {
    id: 'cockpit_canopy', name: 'Canopy', shape: 'car_canopy', dims: [1.1, 0.9, 2.2],
    position: [0, 2.5, -0.8], rotation: [0, 0, 0], materialIndex: 1,
  };

  // Real bug #1: cockpit_rim written in LOCAL coords ([0,-0.45,0] relative to canopy)
  assert.equal(
    isChildPositionWorldSpace({ shape: 'box', dims: [1.15, 0.1, 2.25] }, [0, -0.45, 0], canopy, canopy.position),
    false
  );

  // Real bug #2: tail_boom written in WORLD coords ([0, 2.1, 3.7] next to fuselage)
  assert.equal(
    isChildPositionWorldSpace(
      { shape: 'lathe_custom', dims: [0.3, 4.8, 0.3], rotation: [1.57, 0, 0], pts: [[0.7, -2.4], [0.25, 2.4]] },
      [0, 2.1, 3.7],
      fuselage,
      fuselage.position
    ),
    true
  );

  // Real bug #3: tail_rotor_hub written in WORLD coords ([0.25, 3.3, 8.2] on tail_fin_v at [0, 3.2, 7.8])
  const tailFin: BlueprintPart = {
    id: 'tail_fin_v', name: 'Tail Fin', shape: 'poly_extrude', dims: [0.1, 1.4, 0.8],
    position: [0, 3.2, 7.8], rotation: [0, 1.57, 0], materialIndex: 0,
    pts: [[0, 0], [0.2, 1.2], [0.8, 1.4], [1.1, 0.5]],
  };
  assert.equal(
    isChildPositionWorldSpace({ shape: 'cylinder', dims: [0.22, 0.22, 0.25], rotation: [0, 1.57, 0] }, [0.25, 3.3, 8.2], tailFin, tailFin.position),
    true
  );
});

test('500-generation geometric coherence fuzz audit: 0 floating islands, 0 swallowed wheels, 0 NaNs, 0 bubbles', () => {
  const rng = mulberry32(2058001);
  const mats = makeMaterials();
  let totalWelded = 0;
  let totalWheelFixes = 0;
  let totalOutliersRemoved = 0;
  let totalDephased = 0;
  const failures: string[] = [];

  for (let i = 0; i < 500; i++) {
    const archetype = ARCHETYPES[i % ARCHETYPES.length];
    const parts: BlueprintPart[] = [];
    const jitter = () => (rng() - 0.5) * 2.2;
    const gapJitter = () => (rng() > 0.35 ? (0.35 + rng() * 1.9) : 0);

    let hasWheels = false;
    let hasWings = false;

    if (archetype === 'stealth_jet' || archetype === 'spaceship') {
      hasWings = true;
      parts.push({ id: 'body', name: 'Body', shape: 'loft', dims: [1.8, 1.0, 7.0], position: [0, 1.2, 0], rotation: [0, 0, 0], materialIndex: 0, pts: [[0.3, 0.3, -3.5], [1.8, 1.0, 0], [1.4, 0.8, 3.5]] });
      parts.push({ id: 'canopy', name: 'Canopy', shape: 'car_canopy', dims: [0.95, 0.6, 2.1], position: [0, 1.7 + gapJitter() * 0.4, -1.2], rotation: [0, 0, 0], materialIndex: 1 });
      // Occasionally inject a blocky intake phasing straight through canopy
      if (rng() > 0.5) {
        parts.push({ id: 'bad_intake', name: 'Intake', shape: 'box', dims: [0.7, 0.65, 1.1], position: [0, 1.9, -1.2], rotation: [0, 0, 0], materialIndex: 0 });
      }
      parts.push({ id: 'wing_l', name: 'Wing L', shape: 'wing_swept', dims: [3.6, 0.14, 2.6], position: [-0.8 - gapJitter() * 0.5, 1.2, 0.6], rotation: [0, 0, 0], materialIndex: 0, mirrorX: true, role: 'wing_l' });
      parts.push({ id: 'wing_r', name: 'Wing R', shape: 'wing_swept', dims: [3.6, 0.14, 2.6], position: [0.8 + gapJitter() * 0.5, 1.2, 0.6], rotation: [0, 0, 0], materialIndex: 0, role: 'wing_r' });
      parts.push({ id: 'fin_l', name: 'Fin L', shape: 'poly_extrude', dims: [0.1, 1.2, 0.1], position: [-0.7, 2.0 + gapJitter(), 2.9 + gapJitter() * 0.6], rotation: [0, 1.57, -0.2], materialIndex: 0, pts: [[0, 0], [1.1, 0], [0.7, 1.2], [0.1, 1.0]] });
      parts.push({ id: 'fin_r', name: 'Fin R', shape: 'poly_extrude', dims: [0.1, 1.2, 0.1], position: [0.7, 2.0 + gapJitter(), 2.9 + gapJitter() * 0.6], rotation: [0, 1.57, 0.2], materialIndex: 0, pts: [[0, 0], [1.1, 0], [0.7, 1.2], [0.1, 1.0]] });
      parts.push({ id: 'nozzle', name: 'Nozzle', shape: 'cylinder', dims: [0.42, 0.42, 1.1], position: [0, 1.2, 3.9 + gapJitter()], rotation: [1.57, 0, 0], materialIndex: 4, role: 'thruster' });
    } else if (archetype === 'aquarium_monster_truck' || archetype === 'supercar' || archetype === 'turret_tank') {
      hasWheels = true;
      const isMonster = archetype === 'aquarium_monster_truck';
      const wR = isMonster ? 1.05 : 0.42;
      const wW = isMonster ? 0.65 : 0.28;
      const bodyW = isMonster ? 2.6 : 2.1;
      const bodyY = isMonster ? 2.2 : 0.85;
      parts.push({ id: 'chassis', name: 'Chassis', shape: isMonster ? 'hollow_tank' : 'car_chassis', dims: [bodyW, isMonster ? 1.3 : 0.8, 3.8], position: [0, bodyY, 0], rotation: [0, 0, 0], materialIndex: isMonster ? 1 : 0 });
      // Deliberately swallow wheels inside chassis half the time!
      const wheelX = rng() > 0.4 ? bodyW * 0.35 : bodyW * 0.5 + wW * 0.5 + 0.2;
      for (const sx of [-1, 1]) {
        for (const sz of [-1.4, 1.4]) {
          parts.push({
            id: `w_${sx < 0 ? 'l' : 'r'}_${sz < 0 ? 'f' : 'b'}`,
            name: 'Wheel',
            shape: 'wheel_spoke',
            dims: [wR, wW, 0.03],
            position: [sx * wheelX, wR, sz],
            rotation: [0, 0, Math.PI / 2],
            materialIndex: 2,
            role: sz < 0 ? 'steer_wheel' : 'wheel',
          });
        }
      }
      if (isMonster) {
        parts.push({ id: 'turret', name: 'Turret', shape: 'cylinder', dims: [0.45, 0.45, 0.35], position: [0, bodyY + 1.1 + gapJitter(), 1.2], rotation: [0, 0, 0], materialIndex: 0, role: 'turret_yaw' });
        parts.push({ id: 'barrel', name: 'Barrel', shape: 'cylinder', dims: [0.1, 0.1, 1.4], position: [0, 0.2, -0.7], rotation: [1.57, 0, 0], materialIndex: 0, role: 'barrel_pitch', parentId: 'turret' });
        // Inject oversized translucent bubble engulfing the whole truck!
        if (rng() > 0.35) {
          parts.push({ id: 'bad_bubble', name: 'Bubble', shape: 'sphere', dims: [2.8, 2.3, 2.8], position: [0, 2.0, 0], rotation: [0, 0, 0], materialIndex: 3 });
        }
      }
      if (archetype === 'supercar') {
        parts.push({ id: 'spoiler', name: 'Spoiler', shape: 'wing_airfoil', dims: [2.2, 0.1, 0.4], position: [0, 1.55 + gapJitter() * 0.6, 1.9], rotation: [0, 0, 0], materialIndex: 0 });
      }
    } else if (archetype === 'mech_dragon' || archetype === 'spider_mech') {
      hasWings = archetype === 'mech_dragon';
      parts.push({ id: 'torso', name: 'Torso', shape: 'loft', dims: [1.6, 1.2, 3.6], position: [0, 1.8, 0], rotation: [0, 0, 0], materialIndex: 0, pts: [[0.8, 0.8, -1.8], [1.6, 1.2, 0], [0.7, 0.7, 1.8]] });
      parts.push({ id: 'head', name: 'Head', shape: 'box', dims: [0.8, 0.6, 1.0], position: [0, 2.5 + gapJitter(), -2.5 - gapJitter() * 0.5], rotation: [0, 0, 0], materialIndex: 0 });
      parts.push({ id: 'jaw', name: 'Jaw', shape: 'box', dims: [0.6, 0.2, 0.8], position: [0, -0.25, -0.2], rotation: [0, 0, 0], materialIndex: 4, role: 'jaw', parentId: 'head' });
      parts.push({ id: 'leg_l', name: 'Leg L', shape: 'mech_leg_seg', dims: [0.4, 1.3, 0.4], position: [-0.9 - gapJitter() * 0.4, 0.7, -0.6], rotation: [0, 0, 0], materialIndex: 0, role: 'leg_fl' });
      parts.push({ id: 'leg_r', name: 'Leg R', shape: 'mech_leg_seg', dims: [0.4, 1.3, 0.4], position: [0.9 + gapJitter() * 0.4, 0.7, -0.6], rotation: [0, 0, 0], materialIndex: 0, role: 'leg_fr' });
      if (hasWings) {
        parts.push({ id: 'wing_l', name: 'Wing L', shape: 'wing_swept', dims: [3.2, 0.14, 1.6], position: [-0.7, 2.1 + gapJitter() * 0.5, 0], rotation: [0, 0, 0.1], materialIndex: 4, mirrorX: true, role: 'wing_l' });
        parts.push({ id: 'wing_r', name: 'Wing R', shape: 'wing_swept', dims: [3.2, 0.14, 1.6], position: [0.7, 2.1 + gapJitter() * 0.5, 0], rotation: [0, 0, -0.1], materialIndex: 4, role: 'wing_r' });
      }
      parts.push({ id: 'tail', name: 'Tail', shape: 'cone', dims: [0.35, 1.8, 0.35], position: [0, 1.6, 2.8 + gapJitter()], rotation: [1.57, 0, 0], materialIndex: 4 });
    } else if (archetype === 'attack_heli') {
      parts.push({ id: 'hull', name: 'Hull', shape: 'hull_smooth', dims: [2.0, 1.6, 5.2], position: [0, 1.8, 0], rotation: [0, 0, 0], materialIndex: 0 });
      parts.push({ id: 'mast', name: 'Mast', shape: 'cylinder', dims: [0.16, 0.16, 1.0], position: [0, 3.0 + gapJitter() * 0.5, 0], rotation: [0, 0, 0], materialIndex: 0 });
      parts.push({ id: 'rotor_l', name: 'Rotor L', shape: 'wing_airfoil', dims: [4.2, 0.08, 0.35], position: [-2.1, 3.6 + gapJitter(), 0], rotation: [0, 0, 0], materialIndex: 2, role: 'rotor' });
      parts.push({ id: 'rotor_r', name: 'Rotor R', shape: 'wing_airfoil', dims: [4.2, 0.08, 0.35], position: [2.1, 3.6 + gapJitter(), 0], rotation: [0, 0, 0], materialIndex: 2, role: 'rotor' });
      parts.push({ id: 'boom', name: 'Tail Boom', shape: 'cylinder', dims: [0.32, 0.22, 3.8], position: [0, 2.0, 4.4 + gapJitter()], rotation: [1.57, 0, 0], materialIndex: 0 });
    } else {
      // cnc_machine / castle_tower
      parts.push({ id: 'base', name: 'Base', shape: 'box', dims: [2.8, 1.0, 2.4], position: [0, 0.5, 0], rotation: [0, 0, 0], materialIndex: 0 });
      parts.push({ id: 'col', name: 'Column', shape: 'box', dims: [0.7, 2.2, 0.7], position: [0, 2.0 + gapJitter() * 0.6, -0.7], rotation: [0, 0, 0], materialIndex: 0 });
      parts.push({ id: 'head', name: 'Head', shape: 'box', dims: [0.9, 0.6, 1.1], position: [0, 2.6 + gapJitter() * 0.5, 0.1 + jitter() * 0.2], rotation: [0, 0, 0], materialIndex: 4, role: 'gantry_y' });
      parts.push({ id: 'spindle', name: 'Spindle', shape: 'cylinder', dims: [0.15, 0.1, 0.7], position: [0, -0.4, 0], rotation: [0, 0, 0], materialIndex: 0, role: 'spindle_z', parentId: 'head' });
    }

    // Inject random extreme corrupt outlier box floating 13m away
    if (rng() > 0.65) {
      parts.push({
        id: 'stray_debris',
        name: 'Stray',
        shape: 'box',
        dims: [0.4, 0.4, 0.4],
        position: [13.5 * (rng() > 0.5 ? 1 : -1), 4.0 + rng() * 3, 2.0],
        rotation: [0, 0, 0],
        materialIndex: 0,
      });
    }

    const { parts: solved, audit } = solveSpatialCoherence(parts, mats, {
      hasWheels,
      hasWings,
    });

    totalWelded += audit.weldedCount;
    totalWheelFixes += audit.swallowedWheelFixes;
    totalOutliersRemoved += audit.outliersRemoved;
    totalDephased += audit.dephasedCount;

    if (audit.componentCount !== 1) {
      failures.push(`gen#${i} (${archetype}): componentCount=${audit.componentCount}`);
    }
    if (audit.hasInvalidNumbers) {
      failures.push(`gen#${i} (${archetype}): had NaN/invalid numbers`);
    }
    if (solved.some((p) => p.id === 'bad_bubble')) {
      failures.push(`gen#${i} (${archetype}): oversized bubble not stripped`);
    }
    if (solved.some((p) => p.id === 'stray_debris')) {
      failures.push(`gen#${i} (${archetype}): stray 13.5m debris not removed`);
    }

    // Verify finite boxes and wheel clearance
    for (const p of solved) {
      const b = makeWorldBox(p, p.position);
      if (!Number.isFinite(b.cx) || !Number.isFinite(b.cy) || !Number.isFinite(b.cz)) {
        failures.push(`gen#${i} (${archetype}): non-finite world box on ${p.id}`);
      }
      if (hasWheels && !hasWings && (p.role === 'wheel' || p.role === 'steer_wheel')) {
        const body = solved.find((q) => q.id === 'chassis');
        if (body) {
          const bb = makeWorldBox(body, body.position);
          const wh = estimateHalfExtents(p)[0];
          if (Math.abs(p.position[0]) < bb.hx + wh - 0.01) {
            failures.push(`gen#${i} (${archetype}): swallowed wheel ${p.id} x=${p.position[0].toFixed(2)} < ${(bb.hx + wh).toFixed(2)}`);
          }
        }
      }
    }
  }

  assert.equal(failures.length, 0, `Spatial solver failed on:\n${failures.slice(0, 12).join('\n')}`);
  assert.ok(totalWelded > 1000, `Expected solver to actively weld many floating parts (welded=${totalWelded})`);
  assert.ok(totalWheelFixes > 150, `Expected solver to rescue swallowed wheels (fixed=${totalWheelFixes})`);
  assert.ok(totalOutliersRemoved > 150, `Expected solver to remove outliers/bubbles (removed=${totalOutliersRemoved})`);
  assert.ok(totalDephased > 20, `Expected solver to de-phase canopy collisions (dephased=${totalDephased})`);
});

test('StreamingBlueprintBuilder flattens world-space parent chains so helicopter rotors never fly 14m up', () => {
  const b = new StreamingBlueprintBuilder('attack helicopter');
  const lines = [
    '{"meta":true,"name":"Heli","category":"vehicle","drivable":true,"maxSpeed":35}',
    '{"id":"fuselage","s":"loft","d":[2.2,1.6,6.0],"p":[0,2.2,0],"pts":[[0.6,0.6,-3],[2.2,1.6,0],[0.7,0.7,3]]}',
    '{"id":"rotor_mast","s":"cylinder","d":[0.18,0.18,0.9],"p":[0,3.4,0.2],"par":"fuselage"}',
    '{"id":"rotor_hub_upper","s":"cylinder","d":[0.5,0.5,0.25],"p":[0,3.9,0.2],"par":"rotor_mast","role":"rotor"}',
    '{"id":"rotor_blade_l","s":"wing_airfoil","d":[4.2,0.08,0.35],"p":[-2.2,3.9,0.2],"par":"rotor_hub_upper","role":"rotor"}',
  ];
  for (const l of lines) {
    const parsed = parseNdjsonLine(l);
    if (parsed?.kind === 'meta') b.applyMeta(parsed.data);
    else if (parsed?.kind === 'part') b.addPart(parsed.data);
  }
  const bp = b.toBlueprint('ai');
  const blade = bp.parts.find((p) => p.id === 'rotor_blade_l')!;
  const mast = bp.parts.find((p) => p.id === 'rotor_mast')!;
  const hull = bp.parts.find((p) => p.id === 'fuselage')!;
  assert.ok(blade.position[1] < 5.0 && blade.position[1] > 2.5, `Rotor blade launched into space: y=${blade.position[1]}`);
  assert.ok(aabbGap(makeWorldBox(mast, mast.position), makeWorldBox(hull, hull.position)) <= 0.12, 'Mast must weld onto fuselage');
});

test('asymmetric tube horns & poly_extrude tail blades compute true vertex bounds without phantom padding', () => {
  const horn: BlueprintPart = {
    id: 'horn_l', name: 'Horn L', shape: 'tube', dims: [0.06, 0.03, 0.03],
    position: [-0.25, 4.1, -3.1], rotation: [0, 0, 0], materialIndex: 4,
    pts: [[0, 0, 0], [-0.1, 0.3, 0.3], [-0.15, 0.6, 0.7]],
  };
  const hb = makeWorldBox(horn, horn.position);
  // Horn base starts at y=4.1 (NOT 3.43!) and rises to y=4.7
  assert.ok(hb.minY >= 4.0 && hb.maxY <= 4.8, `Horn phantom padding bug: minY=${hb.minY}, maxY=${hb.maxY}`);

  const tailTip: BlueprintPart = {
    id: 'tail_tip', name: 'Tail Tip', shape: 'poly_extrude', dims: [0.03, 0.03, 0.08],
    position: [0, 1.6, 4.5], rotation: [0, 0, 0], materialIndex: 4,
    pts: [[0, 0], [0.4, -0.6], [0, -0.3], [-0.4, -0.6]],
  };
  const tb = makeWorldBox(tailTip, tailTip.position);
  // Tail blade extends strictly from y=1.0 to y=1.6 (NOT centered at 1.6!)
  assert.ok(Math.abs(tb.maxY - 1.6) < 0.02 && Math.abs(tb.minY - 1.0) < 0.02, `TailTip offset bug: [${tb.minY}, ${tb.maxY}]`);
});
