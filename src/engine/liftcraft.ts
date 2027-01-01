import type { BlueprintMaterialDef, Vec3 } from '../shared/types.ts';
import { PartKit, halfPi, sides, type Assembly } from './partKit.ts';

/** Separate fixed pitched ducts and spinning child bearings so blades never clip the cowling. */
function liftFan(k: PartKit, s: number, side: string) {
  const duct = 'duct_' + side;
  const rotor = 'rotor_' + side;
  k.lathe(duct, [s * 3.79, 3.31, .31], [
    [1.39, -.32], [1.61, -.32], [1.68, -.17], [1.74, .17],
    [1.72, .24], [1.64, .31], [1.49, .31], [1.39, .2], [1.39, -.32],
  ], 0, [-.38, 0, 0]).name = 'Ducted turbine nacelle ' + side;
  k.lathe('liner_' + side, [0, 0, 0], [
    [1.39, -.39], [1.58, -.39], [1.61, -.31], [1.41, -.31],
    [1.41, .22], [1.46, .29], [1.39, .23], [1.36, .08], [1.39, -.39],
  ], 1).parentId = duct;
  k.add('intake_lip_' + side, 'torus', [1.53, .058, 1.53], [0, .302, 0], 7,
    [halfPi, 0, 0], { parentId: duct });
  k.lathe('stripe_' + side, [0, 0, 0], [[1.709, -.05], [1.73, .055]], 5).parentId = duct;
  k.add('navigation_light_' + side, 'sphere', [.074, .048, .13], [s * 1.725, .14, 0],
    s === 1 ? 10 : 9, undefined, { parentId: duct });
  k.lathe('transmission_' + side, [0, 0, 0], [
    [.01, -.64], [.28, -.61], [.42, -.38], [.42, -.18], [.35, -.12], [.01, -.12],
  ], 2).parentId = duct;
  for (let i = 0; i < 3; i++) {
    const a = Math.PI * 2 * i / 3;
    k.box('stator_' + side + i, [1.15, .12, .13],
      [.87 * Math.cos(a), -.24, -.87 * Math.sin(a)], 1, [0, a, 0], .02).parentId = duct;
  }
  k.add(rotor, 'cylinder', [.32, .39, .34], [0, .039, 0], 7,
    undefined, { parentId: duct, role: 'rotor', name: 'Lift rotor ' + side });
  k.add('spinner_' + side, 'lathe_dome', [.318, .31, .318], [0, .316, 0], 5,
    undefined, { parentId: rotor });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    k.box('blade_' + side + i, [1.09, .062, .278],
      [.806 * Math.cos(a), 0, -.806 * Math.sin(a)], 2,
      [0, a, 0], .018).parentId = rotor;
  }
}

export function buildLiftcraft(prompt: string, palette: BlueprintMaterialDef[]): Assembly {
  const k = new PartKit();
  const rescue = /\b(rescue|medevac|ambulance|sar|emergency|medical)\b/i.test(prompt);
  const worn = /\b(weathered|worn|old|rusty|rusted|grimy|dirty|battered)\b/i.test(prompt);
  const orange = /\borange\b/i.test(prompt) || (rescue && palette[0].name === 'ARC Ceramic');
  palette[0] = {
    name: (worn ? 'Weathered ' : '') + (rescue ? 'rescue ' : '') + 'airframe enamel',
    color: orange ? '#F05A16' : palette[0].color,
    textureType: 'painted', metalness: .24, roughness: worn ? .63 : .42, clearcoat: worn ? .14 : .42,
  };
  palette[1] = { name: 'Intake graphite', color: '#232831', textureType: 'rubber', metalness: .33, roughness: .64 };
  palette[2] = { name: 'Exposed titanium', color: '#555A57', textureType: 'brushed_metal', metalness: .72, roughness: .51 };
  palette[3] = { name: 'Smoked cockpit glass', color: '#122938', textureType: 'glass', roughness: .09, metalness: .44 };
  palette[5] = { name: 'Ivory markings', color: '#F0EAD7', textureType: 'painted', metalness: .14, roughness: .51 };
  palette[6] = { name: 'Landing light', color: '#FFE6B7', emissive: '#FFD697', emissiveIntensity: 1.42, metalness: .05, roughness: .18 };
  palette.push(
    { name: 'Polished struts', color: '#B8B9B4', textureType: 'brushed_metal', metalness: .86, roughness: .25 },
    { name: 'Safety yellow', color: '#F4B83C', textureType: 'painted', metalness: .2, roughness: .59 },
    { name: 'Port marker', color: '#FE3916', emissive: '#FF1410', emissiveIntensity: 1.4, metalness: .1, roughness: .1 },
    { name: 'Starboard marker', color: '#5FEEBC', emissive: '#10FF97', emissiveIntensity: 1.4, metalness: .1, roughness: .1 },
  );

  // The three variable-section skins intersect along the sill and roof.
  k.loft('fuselage', [0, 2.03, 0], [
    [.21, .21, -4.9], [1.63, .83, -4.56], [2.33, 1.03, -3.83],
    [2.66, 1.24, -2.98], [2.81, 1.71, -2.1], [2.99, 2.44, -1.6],
    [3.02, 2.53, .38], [2.71, 2.26, 1.75], [2.12, 1.6, 2.56], [.7, .63, 3.28],
  ], 0);
  k.loft('keel', [0, 1.39, -.4], [
    [.28, .23, -4.21], [1.4, .61, -3.62], [2.12, 1.05, -2.35], [2.34, 1.45, -.65],
    [2.24, 1.42, 1.62], [1.4, .73, 2.83], [.3, .14, 3.35],
  ], 1);
  k.loft('cockpit', [0, 2.32, 0], [
    [.28, .2, -4.78], [1.51, .78, -4.43], [2.24, 1.37, -3.75],
    [2.61, 1.97, -2.84], [2.74, 2.18, -2.31], [2.5, 1.89, -1.69], [1.25, 1.2, -1.14],
  ], 3).name = 'Wraparound glass cockpit';
  k.loft('roof', [0, 3.16, -.5], [
    [.5, .13, -2.78], [1.67, .53, -2.01], [2.23, .78, -1.02],
    [2.59, 1.04, .69], [2.02, .78, 1.93], [.67, .25, 2.74],
  ], 0);
  k.tube('windshield_divider', [[0, 2.29, -4.83], [0, 2.73, -4.45], [0, 3.05, -3.77],
    [0, 3.32, -2.85], [0, 3.42, -2.32]], .054, 1);
  k.loft('nose_radome', [0, 1.92, -4.33], [
    [.24, .19, -.67], [.81, .47, -.49], [1, .57, -.04], [.63, .4, .28],
  ], 1);
  k.add('gimbal', 'sphere', [.335, .33, .345], [0, 1.36, -4.06], 2);
  k.add('searchlight', 'cylinder', [.202, .205, .107], [0, 1.32, -4.382], 6, [-halfPi, 0, 0]);
  k.box('wing_carrythrough', [5.04, .46, 1.37], [0, 3.17, .4], 1, [-.17, 0, 0], .145);
  k.loft('boom', [0, 2.52, 3.24], [
    [2.6, 1.83, -2.17], [1.76, 1.52, -1.19], [1.02, .9, .56], [.7, .64, 2.04], [.36, .48, 2.32],
  ], 0, [-.24, 0, 0]);
  k.add('horizontal_stabilizer', 'wing_airfoil', [4.28, .24, 1.33], [0, 3, 4.85], 2);
  for (const [s, side] of sides) {
    liftFan(k, s, side);
    const outward: Vec3 = [0, halfPi * s, 0];
    k.plate('tail_fin_' + side, [s * 1.72, 3, 4.8],
      [[.91, -.16], [.9, .09], [-.29, 1.73], [-.95, 1.73], [-.76, -.16], [-.43, -.48], [.42, -.48]],
      .185, 0, [0, halfPi, .14 * -s], .046);
    k.plate('tail_stripe_' + side, [s * 1.72, 3, 4.8],
      [[.041, 1.33], [-.12, 1.55], [-.956, 1.55], [-.925, 1.33]], .216, 5, [0, halfPi, .14 * -s]);
    k.loft('wing_root_' + side, [s * 1.52, 3.27, .31], [
      [.3, .25, -1.74], [.82, .81, -1.47], [.94, 1.03, -.31], [.85, .95, 1.11], [.59, .65, 1.68],
    ], 0);
    k.add('intake_' + side, 'cylinder', [.294, .341, .21], [s * 1.52, 3.27, -1.27], 1, [-halfPi, 0, 0]);
    k.add('intake_rim_' + side, 'torus', [.309, .046, .309], [s * 1.52, 3.27, -1.375], 7);
    k.lathe('exhaust_' + side, [s * 1.52, 3.27, 2], [
      [.41, -.27], [.36, .01], [.328, .28], [.28, .28], [.262, -.19], [.01, -.22],
    ], 2, [halfPi, 0, 0]);
    k.tube('canopy_frame_' + side, [
      [s * 1.16, 2.22, -3.79], [s * 1.12, 2.63, -3.62], [s * .95, 2.92, -3.33],
      [s * .72, 3.17, -2.95], [s * .37, 3.29, -2.7],
    ], .067, 1);
    k.tube('window_pillar_' + side, [
      [s * 1.29, 2.18, -2.34], [s * 1.37, 2.65, -2.16], [s * 1.15, 3.03, -2.02], [s * .65, 3.37, -1.91],
    ], .094, 0);
    k.box('lamp_housing_' + side, [.48, .29, .18], [s * .806, 2.095, -4.53], 1, [0, -.66 * s, 0], .059);
    k.box('landing_lamp_' + side, [.348, .129, .097], [s * .872, 2.095, -4.613], 6, [0, -.66 * s, 0], .032);
    k.box('door_seal_' + side, [1.98, 1.67, .37], [s * 1.328, 2.055, -.69], 1, outward, .155);
    k.box('door_' + side, [1.89, 1.58, .29], [s * 1.409, 2.055, -.69], 0, outward, .12);
    k.box('door_track_' + side, [.124, .089, 2.74], [s * 1.522, 2.8, -.45], 2);
    k.box('door_handle_' + side, [.072, .088, .269], [s * 1.571, 1.967, -1.32], 1);
    for (const i of [0, 1]) {
      const z = -.32 - i * .8;
      k.add('porthole_frame_' + side + i, 'torus', [.279, .046, .279], [s * 1.565, 2.378, z], 1, outward);
      k.add('porthole_' + side + i, 'cylinder', [.25, .25, .065], [s * 1.566, 2.378, z], 3, [0, 0, halfPi]);
    }
    k.box('stencil_07_' + side, [.73, .384, .01], [s * 1.58, 1.76, -.83], 5, outward);
    k.box('side_pod_' + side, [.685, 1.25, 1.92], [s * 1.308, 1.728, 1.3], 2, undefined, .182);
    k.box('service_panel_' + side, [.92, .91, .106], [s * 1.638, 1.78, 1.13], 0, outward, .046);
    if (rescue) {
      k.plate('rescue_cross_' + side, [s * 1.71, 1.78, 1.13],
        [[-.34, .096], [-.096, .096], [-.096, .34], [.096, .34], [.096, .096], [.34, .096],
         [.34, -.096], [.096, -.096], [.096, -.34], [-.096, -.34], [-.096, -.096], [-.34, -.096]],
        .028, 5, outward, 0);
    }
    k.tube('boarding_step_' + side, [[s * 1.26, 1.15, -1.62], [s * 1.77, .998, -1.62],
      [s * 1.776, .97, -.94], [s * 1.77, .998, .077], [s * 1.26, 1.15, .077]], .042, 7);
    for (const front of [true, false]) {
      const id = (front ? 'f' : 'b') + side;
      const r = front ? .358 : .446;
      const x = s * (front ? .94 : 1.46), z = front ? -2.83 : 1.7;
      k.add('wheel_' + id, 'tire', [r, .297, .379], [x, r, z], 4,
        [0, 0, halfPi], { role: front ? 'steer_wheel' : 'wheel', name: 'Landing gear wheel ' + id });
      k.add('hub_' + id, 'cylinder', [r * .69, r * .69, .25], [x, r, z], 2, [0, 0, halfPi]);
      k.rod('oleo_' + id, [x - s * .135, r, z], [x * .68, 1.42, z + .25], .088, 7, .116);
      k.rod('brace_' + id, [x - s * .14, r + .18, z + .037], [x * .75, 1.32, z + .88], .061, 1, .098);
    }
  }
  k.rod('uhf_antenna', [.53, 3.47, .45], [.58, 4.52, .82], .039, 1, .016);
  k.tube('winch_hose', [[1.37, 2.46, 1.86], [1.68, 2.34, 1.844], [1.734, 1.853, 1.888],
    [1.729, 1.39, 1.899], [1.43, 1.21, 2.03]], .052, 8);
  k.box('hoist_motor', [.433, .305, .63], [1.521, 2.373, 1.859], 8, undefined, .064);
  return {
    category: 'vehicle',
    description: (rescue ? 'Rescue VTOL' : 'VTOL transport') + ' with twin ducted rotors, wraparound glazing, a side hoist and articulated landing wheels.',
    controlsHint: 'E to pilot · WASD to move · Shift to boost',
    maxHp: 380,
    physics: { mass: 4850, restitution: .12, friction: .84, collider: 'box',
      halfExtents: [5.55, 2.38, 5.7], radius: 5.6, isStatic: false, isDrivable: true, maxSpeed: 33, turnRate: 1.96, jumpImpulse: 14 },
    animation: { idleMode: 'none', speed: 1, amplitude: .06 },
    audio: { engineType: 'turbine', baseFreq: 119, modRate: 8, volume: .14 },
    script: '',
    parts: k.parts,
  };
}
