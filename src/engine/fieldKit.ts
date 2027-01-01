import type { BlueprintMaterialDef, Vec3 } from '../shared/types.ts';
import { PartKit, halfPi, sides, assembly, type Assembly } from './partKit.ts';

/** Shared rover/drone sensor mast with binocular machine-vision optics. */
function cameraPod(k: PartKit, x: number, y: number, z: number) {
  k.box('sensor_head', [.91, .365, .37], [x, y, z], 2, undefined, .085);
  k.box('sun_shade', [.96, .054, .47], [x, y + .17, z - .027], 0);
  for (const [s, side] of sides) {
    k.add('optic_' + side, 'cylinder', [.137, .133, .19], [x + s * .257, y, z - .208], 1, [-halfPi, 0, 0]);
    k.add('lens_' + side, 'sphere', [.104, .104, .038], [x + s * .257, y, z - .306], 3);
    k.add('signal_light_' + side, 'sphere', [.034, .034, .025], [x + s * .057, y + .048, z - .191], 6);
  }
}

export function rover(prompt: string, palette: BlueprintMaterialDef[]): Assembly {
  const k = new PartKit();
  const axles = /\b(?:four|4)[ -]?(?:wheeled|wheel|wheels)\b/i.test(prompt) ? [-1.35, 1.35]
    : /\b(?:eight|8)[ -]?(?:wheeled|wheel|wheels)\b/i.test(prompt) ? [-1.77, -.59, .59, 1.77] : [-1.43, 0, 1.43];
  palette.push({ name: 'Solar cells', color: '#233D62', textureType: 'carbon', metalness: .4, roughness: .25 });
  k.box('chassis', [2.16, .64, 3.85], [0, 1.19, 0], 0, undefined, .14);
  k.add('belly', 'armor_plate', [1.95, .43, 3.47], [0, .837, 0], 1);
  k.box('top_deck', [2.23, .16, 3.97], [0, 1.538, 0], 2, undefined, .05);
  k.box('instrument_case', [1.37, .54, .97], [-.19, 1.91, -.76], 0, undefined, .071);
  k.add('mast_ring', 'cylinder', [.23, .32, .19], [0, 2.24, -.92], 1);
  k.rod('camera_mast', [0, 2.26, -.92], [0, 3.24, -.92], .118, 2, .086);
  k.tube('data_cable', [[-.48, 2.14, -.86], [-.18, 2.48, -.86], [-.167, 3.13, -.827], [0, 3.23, -.89]], .042, 5);
  cameraPod(k, 0, 3.25, -.94);
  k.rod('antenna', [.86, 1.61, -.4], [.92, 3.15, -.23], .045, 1, .021);
  k.box('power_bank', [1.87, .39, 1.14], [0, 1.796, 1.066], 1);
  k.box('solar_frame', [2.9, .116, 1.68], [0, 2.03, 1.13], 2, [-.095, 0, 0]);
  for (let i = 0; i < 6; i++)
    k.box('solar_tile_' + i, [.435, .032, 1.58], [-1.174 + i * .47, 2.102, 1.13], 7, [-.095, 0, 0], 0);
  for (const [s, side] of sides) {
    k.box('crash_bar_' + side, [.21, .31, 3.96], [s * 1.045, 1.021, 0], 2);
    k.box('headlight_' + side, [.41, .165, .148], [s * .711, 1.226, -1.916], 6);
    k.box('stripe_' + side, [.244, .12, .04], [s * .26, 1.2, -1.943], 5);
    for (let i = 0; i < axles.length; i++) {
      const z = axles[i], x = s * 1.548, id = side + i;
      k.rod('suspension_arm_' + id, [s * .927, 1.24, z * .71], [x, .521, z], .104, 2, .13);
      k.rod('hydraulic_' + id, [s * 1.039, 1.32, z], [s * 1.36, .623, z], .054, 5, .087);
      k.add('wheel_' + id, 'tire', [.537, .471, .43], [x, .537, z], 4,
        [0, 0, halfPi], { role: i ? 'wheel' : 'steer_wheel' });
      k.add('rim_' + id, 'cylinder', [.374, .374, .325], [x, .537, z], 2, [0, 0, halfPi]);
      k.add('hub_' + id, 'cylinder', [.181, .227, .109], [x + s * .19, .537, z], 0, [0, 0, -s * halfPi]);
      k.add('rim_lip_' + id, 'torus', [.358, .036, .358], [x + s * .182, .537, z], 5, [0, halfPi, 0]);
    }
  }
  return assembly(k, axles.length * 2 + '-wheel exploration rover with solar power, suspended axles and a binocular camera mast.',
    [1.83, 1.74, 2.33], 'vehicle');
}

export function drone(prompt: string): Assembly {
  const k = new PartKit();
  const count = /\b(?:six|6)[ -]?rotors?\b/i.test(prompt) ? 6 : /\b(?:eight|8)[ -]?rotors?\b/i.test(prompt) ? 8 : 4;
  const arm = 1.08 + count * .19;
  const guarded = /\b(?:ducted|shrouded|ring|guarded)\b/i.test(prompt);
  k.loft('hull', [0, 1.31, .04], [[.36,.3,-1.107],[1.11,.57,-.81],[1.48,.73,.11],[1.2,.65,.84],[.41,.38,1.19]], 0);
  k.add('battery', 'armor_plate', [1.19, .246, 1.68], [0, 1.033, .074], 1);
  k.box('cooling_unit', [.75, .16, 1.12], [0, 1.646, .25], 2);
  for (let i = 0; i < 5; i++) k.box('vent_' + i, [.614, .035, .072], [0, 1.728, -.145 + .161 * i], 4);
  k.rod('gimbal', [0, .76, -.89], [0, 1.32, -.89], .128, 2);
  cameraPod(k, 0, .82, -.91);
  for (let i = 0; i < count; i++) {
    const a = (i + .5) * 2 * Math.PI / count;
    const dx = Math.cos(a), dz = Math.sin(a), x = dx * arm, z = dz * arm;
    k.rod('arm_' + i, [dx * .43, 1.28, dz * .47], [x, 1.54, z], .161, 2, .092);
    k.rod('arm_band_' + i, [x * .61, 1.407, z * .61], [x * .85, 1.493, z * .85], .143, 0, .128);
    k.add('motor_' + i, 'cylinder', [.199,.182,.358], [x, 1.519, z], 1);
    k.add('navigation_light_' + i, 'lathe_dome', [.125,.075,.125], [x, 1.312, z], 6, [Math.PI, 0, 0]);
    if (guarded) {
      k.lathe('duct_' + i, [x, 1.749, z], [[.835,-.168],[.916,-.168],[.924,.153],[.842,.153],[.835,-.168]], 0);
      k.rod('guard_mount_' + i, [x, 1.56, z], [x * .935, 1.63, z - .886], .045, 2);
    }
    k.add('rotor_' + i, 'cylinder', [.137,.168,.191], [x, 1.783, z], 5, [0, a, 0], {role:'rotor'});
    for (const d of [-1, 1])
      k.box('blade_' + i + '_' + d, [.746, .055, .156], [d * .438, 0, 0], 1, [d * .204, 0, 0], .019).parentId = 'rotor_' + i;
  }
  for (const [s, side] of sides) {
    k.tube('skid_' + side, [[s * .54, 1.18, -.65], [s * .91, .5, -.81],
      [s * .91, .403, .53], [s * .53, 1.2, .62]], .063, 2);
  }
  return assembly(k, count + '-rotor survey drone with a stabilized binocular camera and tubular skids.',
    [arm + .675, .94, arm + .675], 'vehicle', 'hover');
}
