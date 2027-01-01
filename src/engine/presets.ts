import type { EntityBlueprint, Vec3, WorldEntityInstance } from '../shared/types';

export const PRESET_BLUEPRINTS: EntityBlueprint[] = [
  {
    id: 'cnc',
    name: '3-Axis CNC Milling Machine',
    category: 'machine',
    description: 'Working industrial vertical machining center with moving X/Y/Z axes, spinning end-mill cutter, T-slot bed, billet workpiece, and live G-code pendant.',
    prompt: 'give me a workable cnc machine',
    source: 'preset',
    scale: 1,
    maxHp: 260,
    controlsHint: 'Click Operate to run live 3-axis G-code milling toolpath',
    materialPalette: [
      { name: 'Cast Iron', color: '#272B33', metalness: 0.72, roughness: 0.48, textureType: 'brushed_metal' },
      { name: 'Machine White', color: '#DFE3E8', metalness: 0.15, roughness: 0.34, clearcoat: 0.5, textureType: 'ceramic' },
      { name: 'Brushed Steel', color: '#B4BCC8', metalness: 0.94, roughness: 0.22, textureType: 'brushed_metal' },
      { name: 'Hazard Amber', color: '#F59E0B', metalness: 0.15, roughness: 0.45, textureType: 'hazard' },
      { name: 'Emergency Red', color: '#DC2626', metalness: 0.2, roughness: 0.35, emissive: '#991B1B', emissiveIntensity: 0.4 },
      { name: 'Safety Glass', color: '#1F2937', metalness: 0.1, roughness: 0.08, opacity: 0.42, clearcoat: 1, textureType: 'glass' },
      { name: 'CNC Screen', color: '#FFFFFF', metalness: 0.05, roughness: 0.2, emissive: '#10B981', emissiveIntensity: 0.55, textureType: 'screen' },
      { name: 'Aluminum Billet', color: '#D0D5DC', metalness: 0.92, roughness: 0.28, textureType: 'brushed_metal' },
    ],
    parts: [
      // Beveled base, heavy leveling mounts & sump tray
      { id: 'base', name: 'Cast Iron Base', shape: 'extrude_bevel', dims: [4.35, 0.55, 3.3], position: [0, 0.28, 0], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'pedestal', name: 'Machine Pedestal', shape: 'armor_plate', dims: [3.9, 0.78, 2.8], position: [0, 0.92, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'foot_fl', name: 'Foot FL', shape: 'cylinder', dims: [0.22, 0.26, 0.14], position: [-1.8, 0.07, 1.3], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'foot_fr', name: 'Foot FR', shape: 'cylinder', dims: [0.22, 0.26, 0.14], position: [1.8, 0.07, 1.3], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'foot_bl', name: 'Foot BL', shape: 'cylinder', dims: [0.22, 0.26, 0.14], position: [-1.8, 0.07, -1.3], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'foot_br', name: 'Foot BR', shape: 'cylinder', dims: [0.22, 0.26, 0.14], position: [1.8, 0.07, -1.3], rotation: [0, 0, 0], materialIndex: 2 },
      // Rear column & beveled enclosure framing
      { id: 'back_wall', name: 'Rear Enclosure', shape: 'extrude_bevel', dims: [3.85, 2.65, 0.38], position: [0, 2.55, -1.18], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'col_l', name: 'Side Column L', shape: 'extrude_bevel', dims: [0.34, 2.55, 2.25], position: [-1.76, 2.52, -0.05], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'col_r', name: 'Side Column R', shape: 'extrude_bevel', dims: [0.34, 2.55, 2.25], position: [1.76, 2.52, -0.05], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'roof', name: 'Top Header', shape: 'armor_plate', dims: [4.05, 0.38, 2.55], position: [0, 3.88, -0.05], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'hazard_trim', name: 'Safety Trim', shape: 'box', dims: [3.96, 0.16, 0.18], position: [0, 3.74, 1.15], rotation: [0, 0, 0], materialIndex: 3 },
      { id: 'work_led', name: 'Bay Worklight', shape: 'box', dims: [2.6, 0.07, 0.14], position: [0, 3.55, 0.4], rotation: [0, 0, 0], materialIndex: 6, castShadow: false },
      { id: 'window_front', name: 'Lexan Guard', shape: 'box', dims: [3.12, 2.1, 0.06], position: [0, 2.48, 1.05], rotation: [0, 0, 0], materialIndex: 5, castShadow: false },
      // Worktable rails & moving Y-bed
      { id: 'rail_l', name: 'Linear Rail L', shape: 'box', dims: [0.16, 0.14, 2.1], position: [-1.25, 1.34, 0.0], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'rail_r', name: 'Linear Rail R', shape: 'box', dims: [0.16, 0.14, 2.1], position: [1.25, 1.34, 0.0], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'worktable', name: 'T-Slot Bed', shape: 'extrude_bevel', dims: [2.75, 0.18, 1.65], position: [0, 1.48, 0.0], rotation: [0, 0, 0], materialIndex: 2, role: 'gantry_y' },
      { id: 'vise', name: 'Precision Vise', shape: 'extrude_bevel', dims: [1.55, 0.24, 1.1], position: [0, 1.68, 0.0], rotation: [0, 0, 0], materialIndex: 0, role: 'gantry_y' },
      { id: 'workpiece', name: 'Aluminum Billet', shape: 'extrude_bevel', dims: [1.12, 0.36, 0.78], position: [0, 1.94, 0.0], rotation: [0, 0, 0], materialIndex: 7, role: 'workpiece' },
      // Moving X-Axis Gantry Bridge
      { id: 'gantry_beam', name: 'X-Axis Rail Bridge', shape: 'extrude_bevel', dims: [3.3, 0.34, 0.4], position: [0, 2.95, -0.05], rotation: [0, 0, 0], materialIndex: 2, role: 'gantry_x' },
      { id: 'spindle_housing', name: 'Z-Axis Head', shape: 'armor_plate', dims: [0.74, 0.88, 0.68], position: [0, 2.75, 0.0], rotation: [0, 0, 0], materialIndex: 1, role: 'gantry_x' },
      { id: 'spindle_motor', name: 'Spindle Motor', shape: 'cylinder', dims: [0.22, 0.22, 0.62], position: [0, 3.38, 0.0], rotation: [0, 0, 0], materialIndex: 0, role: 'gantry_x' },
      { id: 'collet', name: 'Spindle Collet', shape: 'cylinder', dims: [0.16, 0.11, 0.32], position: [0, 2.28, 0.0], rotation: [0, 0, 0], materialIndex: 2, role: 'spindle_z' },
      { id: 'endmill', name: 'Carbide End-Mill', shape: 'cylinder', dims: [0.055, 0.035, 0.42], position: [0, 1.96, 0.0], rotation: [0, 0, 0], materialIndex: 2, role: 'spindle_z' },
      // Operator Control Pendant
      { id: 'pendant_arm', name: 'Pendant Swing Arm', shape: 'box', dims: [0.85, 0.12, 0.12], position: [2.12, 2.45, 0.85], rotation: [0, -0.35, 0], materialIndex: 0 },
      { id: 'pendant_box', name: 'Control Pendant', shape: 'extrude_bevel', dims: [0.8, 1.08, 0.28], position: [2.42, 2.2, 1.08], rotation: [0, -0.45, 0], materialIndex: 0 },
      { id: 'pendant_screen', name: 'G-Code Display', shape: 'box', dims: [0.6, 0.5, 0.05], position: [2.38, 2.38, 1.2], rotation: [0, -0.45, 0], materialIndex: 6 },
      { id: 'estop', name: 'E-Stop Button', shape: 'cylinder', dims: [0.09, 0.09, 0.12], position: [2.44, 1.88, 1.24], rotation: [Math.PI / 2, 0, -0.45], materialIndex: 4 },
      { id: 'beacon', name: 'Status Tower', shape: 'cylinder', dims: [0.09, 0.09, 0.38], position: [1.58, 4.22, -0.9], rotation: [0, 0, 0], materialIndex: 3, role: 'beacon' },
    ],
    physics: {
      mass: 2400,
      restitution: 0.1,
      friction: 0.95,
      collider: 'box',
      halfExtents: [2.3, 2.1, 1.7],
      radius: 2.35,
      isStatic: true,
      isDrivable: false,
      maxSpeed: 0,
      turnRate: 0,
      jumpImpulse: 0,
    },
    animation: { idleMode: 'cnc_cut', speed: 1.0, amplitude: 0.55 },
    audio: { engineType: 'cnc_spindle', baseFreq: 210, modRate: 6, volume: 0.16 },
    script: `on tick(dt) {
  if active {
    setStatus("Milling pocket pass")
  }
}
on interact {
  spawnSpark(10)
  playTone(640, 0.12)
  log("CNC cycle toggled")
}`,
  },
  {
    id: 'car',
    name: 'Apex GT Sports Car',
    category: 'vehicle',
    description: 'Sculpted mid-engine hypercar with beveled aero chassis, curved glass canopy, lathed tires, glowing brake calipers, LED lightbars, and drift physics.',
    prompt: 'spawn a fully functional car',
    source: 'preset',
    scale: 1,
    maxHp: 180,
    controlsHint: 'WASD Drive · Space Handbrake Drift · Shift Turbo Boost',
    materialPalette: [
      { name: 'Volcanic Copper', color: '#E85D04', metalness: 0.85, roughness: 0.18, clearcoat: 1.0, textureType: 'brushed_metal' },
      { name: 'Forged Carbon', color: '#15181E', metalness: 0.42, roughness: 0.32, textureType: 'carbon' },
      { name: 'Tire Rubber', color: '#121418', metalness: 0.04, roughness: 0.9, textureType: 'rubber' },
      { name: 'Titanium Alloy', color: '#CFD6E0', metalness: 0.96, roughness: 0.14, textureType: 'brushed_metal' },
      { name: 'Smoked Glass', color: '#0A0F18', metalness: 0.3, roughness: 0.05, opacity: 0.82, clearcoat: 1.0 },
      { name: 'Laser Headlight', color: '#FFFFFF', metalness: 0.1, roughness: 0.08, emissive: '#BAE6FD', emissiveIntensity: 2.5 },
      { name: 'Taillight Crimson', color: '#FF2A1F', metalness: 0.1, roughness: 0.12, emissive: '#FF2A1F', emissiveIntensity: 2.4 },
    ],
    parts: [
      // Underbody carbon pan, aggressive splitter & rear diffuser
      { id: 'chassis_base', name: 'Carbon Floor', shape: 'extrude_bevel', dims: [2.12, 0.18, 4.55], position: [0, 0.36, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'splitter', name: 'Front Aero Splitter', shape: 'armor_plate', dims: [2.18, 0.08, 0.65], position: [0, 0.25, -2.18], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'diffuser', name: 'Rear Diffuser', shape: 'armor_plate', dims: [2.05, 0.24, 0.5], position: [0, 0.38, 2.15], rotation: [-0.22, 0, 0], materialIndex: 1 },
      // Sculpted hypercar monocoque body & curved greenhouse canopy
      { id: 'body_main', name: 'Aero Body Shell', shape: 'car_chassis', dims: [2.08, 0.72, 4.45], position: [0, 0.7, 0.02], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'haunch_l', name: 'Rear Fender L', shape: 'extrude_bevel', dims: [0.36, 0.52, 1.85], position: [-0.95, 0.74, 1.1], rotation: [0, 0.04, 0.08], materialIndex: 0 },
      { id: 'haunch_r', name: 'Rear Fender R', shape: 'extrude_bevel', dims: [0.36, 0.52, 1.85], position: [0.95, 0.74, 1.1], rotation: [0, -0.04, -0.08], materialIndex: 0 },
      { id: 'hood_vent', name: 'Hood Aero Duct', shape: 'armor_plate', dims: [0.95, 0.08, 0.78], position: [0, 0.96, -1.42], rotation: [0.18, 0, 0], materialIndex: 1 },
      { id: 'cabin', name: 'Curved Glass Canopy', shape: 'car_canopy', dims: [1.66, 0.62, 2.35], position: [0, 1.16, 0.05], rotation: [0, 0, 0], materialIndex: 4 },
      { id: 'roof_scoop', name: 'Carbon Roof Scoop', shape: 'extrude_bevel', dims: [0.46, 0.14, 0.92], position: [0, 1.46, 0.25], rotation: [0, 0, 0], materialIndex: 1 },
      // Side skirts & swan-neck airfoil wing
      { id: 'skirt_l', name: 'Side Blade L', shape: 'extrude_bevel', dims: [0.22, 0.3, 1.75], position: [-1.06, 0.58, 0.25], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'skirt_r', name: 'Side Blade R', shape: 'extrude_bevel', dims: [0.22, 0.3, 1.75], position: [1.06, 0.58, 0.25], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'wing_upright_l', name: 'Swan-Neck Strut L', shape: 'box', dims: [0.06, 0.5, 0.26], position: [-0.62, 1.24, 1.92], rotation: [0.24, 0, 0], materialIndex: 1 },
      { id: 'wing_upright_r', name: 'Swan-Neck Strut R', shape: 'box', dims: [0.06, 0.5, 0.26], position: [0.62, 1.24, 1.92], rotation: [0.24, 0, 0], materialIndex: 1 },
      { id: 'rear_wing', name: 'Airfoil GT Wing', shape: 'wing_airfoil', dims: [2.22, 0.12, 0.44], position: [0, 1.48, 2.02], rotation: [0.1, 0, 0], materialIndex: 1 },
      { id: 'endplate_l', name: 'Wing Endplate L', shape: 'armor_plate', dims: [0.05, 0.28, 0.54], position: [-1.12, 1.48, 2.02], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'endplate_r', name: 'Wing Endplate R', shape: 'armor_plate', dims: [0.05, 0.28, 0.54], position: [1.12, 1.48, 2.02], rotation: [0, 0, 0], materialIndex: 0 },
      // Glowing laser headlights, rear light bar & twin titanium exhausts
      { id: 'headlight_l', name: 'LED Blade L', shape: 'box', dims: [0.54, 0.08, 0.16], position: [-0.68, 0.68, -2.14], rotation: [0, 0.22, 0], materialIndex: 5, castShadow: false },
      { id: 'headlight_r', name: 'LED Blade R', shape: 'box', dims: [0.54, 0.08, 0.16], position: [0.68, 0.68, -2.14], rotation: [0, -0.22, 0], materialIndex: 5, castShadow: false },
      { id: 'taillight', name: 'Rear Laser Bar', shape: 'box', dims: [1.86, 0.08, 0.09], position: [0, 0.9, 2.22], rotation: [0, 0, 0], materialIndex: 6, castShadow: false },
      { id: 'exhaust_l', name: 'Titanium Exhaust L', shape: 'ring', dims: [0.1, 0.025, 0.1], position: [-0.36, 0.48, 2.25], rotation: [0, 0, 0], materialIndex: 3, role: 'thruster' },
      { id: 'exhaust_r', name: 'Titanium Exhaust R', shape: 'ring', dims: [0.1, 0.025, 0.1], position: [0.36, 0.48, 2.25], rotation: [0, 0, 0], materialIndex: 3, role: 'thruster' },
      // Multi-spoke concave alloy rims with ventilated brake discs, calipers & rounded tires
      { id: 'wheel_fl', name: 'Wheel FL', shape: 'wheel_spoke', dims: [0.43, 0.34, 0.32], position: [-1.04, 0.43, -1.36], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'steer_wheel' },
      { id: 'wheel_fr', name: 'Wheel FR', shape: 'wheel_spoke', dims: [0.43, 0.34, 0.32], position: [1.04, 0.43, -1.36], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'steer_wheel' },
      { id: 'wheel_rl', name: 'Wheel RL', shape: 'wheel_spoke', dims: [0.46, 0.39, 0.35], position: [-1.06, 0.46, 1.32], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'wheel' },
      { id: 'wheel_rr', name: 'Wheel RR', shape: 'wheel_spoke', dims: [0.46, 0.39, 0.35], position: [1.06, 0.46, 1.32], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'wheel' },
    ],
    physics: {
      mass: 1380,
      restitution: 0.25,
      friction: 0.85,
      collider: 'box',
      halfExtents: [1.14, 0.78, 2.3],
      radius: 2.05,
      isStatic: false,
      isDrivable: true,
      maxSpeed: 34,
      turnRate: 2.35,
      jumpImpulse: 8,
    },
    animation: { idleMode: 'none', speed: 1, amplitude: 0.1 },
    audio: { engineType: 'car_v8', baseFreq: 68, modRate: 14, volume: 0.22 },
    script: `on collide {
  spawnSpark(8)
  playTone(140, 0.14)
}
on interact {
  log("Apex GT ready to drive")
}`,
  },
  {
    id: 'arc_queen',
    name: 'ARC Raiders Queen',
    category: 'creature',
    description: 'Colossal hexapod armored boss machine with weathered composite armor plates, sweeping crimson core optics, hydraulic pistons, twin rail-cannons, and six articulating legs.',
    prompt: 'spawn in an arc raiders queen',
    source: 'preset',
    scale: 1.0,
    maxHp: 500,
    controlsHint: 'Operate toggles patrol/barrage · Shoot with Left-Click in Chase/FP mode',
    materialPalette: [
      { name: 'Weathered Ceramic', color: '#DCE0E6', metalness: 0.28, roughness: 0.38, clearcoat: 0.45, textureType: 'chitin' },
      { name: 'Dark Gunmetal', color: '#485260', metalness: 0.78, roughness: 0.34, textureType: 'brushed_metal' },
      { name: 'Anodized Copper', color: '#D96420', metalness: 0.76, roughness: 0.28, clearcoat: 0.55, textureType: 'brushed_metal' },
      { name: 'Crimson Plasma', color: '#FF2A1F', metalness: 0.1, roughness: 0.1, emissive: '#FF2A1F', emissiveIntensity: 3.0, textureType: 'energy' },
      { name: 'Hydraulic Steel', color: '#9BA6B8', metalness: 0.92, roughness: 0.2, textureType: 'brushed_metal' },
    ],
    parts: [
      // Heavy multi-layered armored thorax & domed ceramic carapace
      { id: 'core_hull', name: 'Hydraulic Core', shape: 'cylinder', dims: [1.95, 2.35, 1.55], position: [0, 3.6, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'belly_vent', name: 'Thermal Vent Ring', shape: 'ring', dims: [1.55, 0.12, 1.55], position: [0, 2.95, 0], rotation: [Math.PI / 2, 0, 0], materialIndex: 3, castShadow: false },
      { id: 'carapace_dome', name: 'Primary Carapace', shape: 'lathe_dome', dims: [2.85, 1.55, 3.05], position: [0, 4.65, -0.05], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'carapace_wing_l', name: 'Side Armor L', shape: 'armor_plate', dims: [1.45, 0.48, 2.95], position: [-1.85, 4.45, 0.05], rotation: [0, 0.12, 0.34], materialIndex: 0 },
      { id: 'carapace_wing_r', name: 'Side Armor R', shape: 'armor_plate', dims: [1.45, 0.48, 2.95], position: [1.85, 4.45, 0.05], rotation: [0, -0.12, -0.34], materialIndex: 0 },
      { id: 'crown_ridge', name: 'Dorsal Spine Crest', shape: 'armor_plate', dims: [1.05, 0.56, 3.15], position: [0, 5.28, 0.18], rotation: [-0.08, 0, 0], materialIndex: 2 },
      { id: 'rear_thorax', name: 'Thermal Reactor', shape: 'extrude_bevel', dims: [2.3, 1.45, 2.05], position: [0, 4.05, 1.85], rotation: [-0.15, 0, 0], materialIndex: 1 },
      { id: 'reactor_glow', name: 'Reactor Core', shape: 'ring', dims: [0.68, 0.16, 0.68], position: [0, 4.1, 2.92], rotation: [0, 0, 0], materialIndex: 3, castShadow: false },
      // Menacing armored visor & sweeping crimson scanner eye
      { id: 'head_visor', name: 'Armored Visor', shape: 'armor_plate', dims: [2.35, 0.85, 1.25], position: [0, 3.92, -2.08], rotation: [0.14, 0, 0], materialIndex: 1 },
      { id: 'eye_slit', name: 'Visor Recess', shape: 'box', dims: [1.82, 0.24, 0.22], position: [0, 3.95, -2.6], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'eye_optic', name: 'Crimson Eye Scanner', shape: 'sphere', dims: [0.34, 0.24, 0.28], position: [0, 3.95, -2.66], rotation: [0, 0, 0], materialIndex: 3, role: 'eye_scan', castShadow: false },
      { id: 'mandible_l', name: 'Mandible L', shape: 'mech_leg_seg', dims: [0.46, 0.98, 0.42], position: [-0.95, 3.12, -2.18], rotation: [0.35, 0.25, 0.22], materialIndex: 0, role: 'jaw' },
      { id: 'mandible_r', name: 'Mandible R', shape: 'mech_leg_seg', dims: [0.46, 0.98, 0.42], position: [0.95, 3.12, -2.18], rotation: [0.35, -0.25, -0.22], materialIndex: 0, role: 'jaw' },
      // Dorsal radar mast & tactical telemetry array
      { id: 'radar_mast', name: 'Radar Mast', shape: 'cylinder', dims: [0.14, 0.2, 1.35], position: [0, 6.02, 0.35], rotation: [0, 0, 0], materialIndex: 4, role: 'radar' },
      { id: 'radar_bar', name: 'Telemetry Array', shape: 'armor_plate', dims: [2.15, 0.24, 0.32], position: [0, 6.62, 0.35], rotation: [0, 0, 0], materialIndex: 2, role: 'radar' },
      // Twin Shoulder Rail-Cannons
      { id: 'mount_l', name: 'Turret Mount L', shape: 'cylinder', dims: [0.58, 0.68, 0.85], position: [-2.12, 4.78, -0.4], rotation: [0, 0, 0], materialIndex: 1, role: 'turret_yaw' },
      { id: 'cannon_l', name: 'Rail Cannon L', shape: 'extrude_bevel', dims: [0.48, 0.48, 2.95], position: [-2.12, 5.05, -1.62], rotation: [0, 0, 0], materialIndex: 0, role: 'barrel_pitch' },
      { id: 'muzzle_l', name: 'Plasma Coil L', shape: 'ring', dims: [0.2, 0.06, 0.2], position: [-2.12, 5.05, -3.12], rotation: [0, 0, 0], materialIndex: 3, role: 'barrel_pitch', castShadow: false },
      { id: 'mount_r', name: 'Turret Mount R', shape: 'cylinder', dims: [0.58, 0.68, 0.85], position: [2.12, 4.78, -0.4], rotation: [0, 0, 0], materialIndex: 1, role: 'turret_yaw' },
      { id: 'cannon_r', name: 'Rail Cannon R', shape: 'extrude_bevel', dims: [0.48, 0.48, 2.95], position: [2.12, 5.05, -1.62], rotation: [0, 0, 0], materialIndex: 0, role: 'barrel_pitch' },
      { id: 'muzzle_r', name: 'Plasma Coil R', shape: 'ring', dims: [0.2, 0.06, 0.2], position: [2.12, 5.05, -3.12], rotation: [0, 0, 0], materialIndex: 3, role: 'barrel_pitch', castShadow: false },
      // 6 Sculpted Hydraulic Spider Legs (chamfered femur + joint drum + armored tibia + piston!)
      { id: 'leg_fl_u', name: 'Leg FL Femur', shape: 'mech_leg_seg', dims: [0.68, 2.95, 0.56], position: [-2.65, 3.65, -1.95], rotation: [0.35, 0.4, -0.78], materialIndex: 0, role: 'leg_fl' },
      { id: 'leg_fl_j', name: 'Leg FL Knee', shape: 'cylinder', dims: [0.42, 0.42, 0.72], position: [-3.65, 3.15, -2.55], rotation: [0, 0, Math.PI / 2], materialIndex: 4, role: 'leg_fl' },
      { id: 'leg_fl_l', name: 'Leg FL Tibia', shape: 'mech_leg_seg', dims: [0.48, 3.45, 0.44], position: [-4.05, 1.55, -2.85], rotation: [Math.PI + 0.18, 0, 0.24], materialIndex: 1, role: 'leg_fl' },
      { id: 'leg_fr_u', name: 'Leg FR Femur', shape: 'mech_leg_seg', dims: [0.68, 2.95, 0.56], position: [2.65, 3.65, -1.95], rotation: [0.35, -0.4, 0.78], materialIndex: 0, role: 'leg_fr' },
      { id: 'leg_fr_j', name: 'Leg FR Knee', shape: 'cylinder', dims: [0.42, 0.42, 0.72], position: [3.65, 3.15, -2.55], rotation: [0, 0, Math.PI / 2], materialIndex: 4, role: 'leg_fr' },
      { id: 'leg_fr_l', name: 'Leg FR Tibia', shape: 'mech_leg_seg', dims: [0.48, 3.45, 0.44], position: [4.05, 1.55, -2.85], rotation: [Math.PI + 0.18, 0, -0.24], materialIndex: 1, role: 'leg_fr' },
      { id: 'leg_ml_u', name: 'Leg ML Femur', shape: 'mech_leg_seg', dims: [0.72, 3.15, 0.62], position: [-3.05, 3.68, 0.1], rotation: [0, 0, -0.86], materialIndex: 0, role: 'leg_ml' },
      { id: 'leg_ml_j', name: 'Leg ML Knee', shape: 'cylinder', dims: [0.46, 0.46, 0.78], position: [-4.22, 3.18, 0.1], rotation: [0, 0, Math.PI / 2], materialIndex: 4, role: 'leg_ml' },
      { id: 'leg_ml_l', name: 'Leg ML Tibia', shape: 'mech_leg_seg', dims: [0.52, 3.55, 0.48], position: [-4.58, 1.55, 0.1], rotation: [Math.PI, 0, 0.22], materialIndex: 1, role: 'leg_ml' },
      { id: 'leg_mr_u', name: 'Leg MR Femur', shape: 'mech_leg_seg', dims: [0.72, 3.15, 0.62], position: [3.05, 3.68, 0.1], rotation: [0, 0, 0.86], materialIndex: 0, role: 'leg_mr' },
      { id: 'leg_mr_j', name: 'Leg MR Knee', shape: 'cylinder', dims: [0.46, 0.46, 0.78], position: [4.22, 3.18, 0.1], rotation: [0, 0, Math.PI / 2], materialIndex: 4, role: 'leg_mr' },
      { id: 'leg_mr_l', name: 'Leg MR Tibia', shape: 'mech_leg_seg', dims: [0.52, 3.55, 0.48], position: [4.58, 1.55, 0.1], rotation: [Math.PI, 0, -0.22], materialIndex: 1, role: 'leg_mr' },
      { id: 'leg_bl_u', name: 'Leg BL Femur', shape: 'mech_leg_seg', dims: [0.68, 2.95, 0.56], position: [-2.75, 3.6, 2.05], rotation: [-0.35, -0.4, -0.78], materialIndex: 0, role: 'leg_bl' },
      { id: 'leg_bl_j', name: 'Leg BL Knee', shape: 'cylinder', dims: [0.42, 0.42, 0.72], position: [-3.75, 3.12, 2.65], rotation: [0, 0, Math.PI / 2], materialIndex: 4, role: 'leg_bl' },
      { id: 'leg_bl_l', name: 'Leg BL Tibia', shape: 'mech_leg_seg', dims: [0.48, 3.45, 0.44], position: [-4.1, 1.55, 2.92], rotation: [Math.PI - 0.18, 0, 0.24], materialIndex: 1, role: 'leg_bl' },
      { id: 'leg_br_u', name: 'Leg BR Femur', shape: 'mech_leg_seg', dims: [0.68, 2.95, 0.56], position: [2.75, 3.6, 2.05], rotation: [-0.35, 0.4, 0.78], materialIndex: 0, role: 'leg_br' },
      { id: 'leg_br_j', name: 'Leg BR Knee', shape: 'cylinder', dims: [0.42, 0.42, 0.72], position: [3.75, 3.12, 2.65], rotation: [0, 0, Math.PI / 2], materialIndex: 4, role: 'leg_br' },
      { id: 'leg_br_l', name: 'Leg BR Tibia', shape: 'mech_leg_seg', dims: [0.48, 3.45, 0.44], position: [4.1, 1.55, 2.92], rotation: [Math.PI - 0.18, 0, -0.24], materialIndex: 1, role: 'leg_br' },
    ],
    physics: {
      mass: 9500,
      restitution: 0.08,
      friction: 0.9,
      collider: 'sphere',
      halfExtents: [4.2, 3.3, 4.0],
      radius: 4.1,
      isStatic: false,
      isDrivable: false,
      maxSpeed: 6.5,
      turnRate: 0.9,
      jumpImpulse: 0,
    },
    animation: { idleMode: 'stalk', speed: 1.0, amplitude: 0.45 },
    audio: { engineType: 'mech_heavy', baseFreq: 48, modRate: 2.2, volume: 0.25 },
    script: `on tick(dt) {
  if active {
    setStatus("Hunter-killer patrol")
  }
}
on interact {
  spawnSpark(18)
  playTone(95, 0.4)
  log("ARC Queen charging rail-cannons")
}`,
  },
  {
    id: 'ramp',
    name: 'Stunt Launch Ramp',
    category: 'structure',
    description: 'Drive-up steel launch ramp with high-contrast chevron stripes for vehicle jump tests and stunt tracks.',
    prompt: 'spawn a launch ramp',
    source: 'preset',
    scale: 1,
    maxHp: 400,
    isRamp: true,
    rampSlopeAxis: 'z',
    controlsHint: 'Drive a car or rover straight up the sloped face to launch',
    materialPalette: [
      { name: 'Steel Deck', color: '#475569', metalness: 0.72, roughness: 0.48, textureType: 'brushed_metal' },
      { name: 'Safety Stripes', color: '#F59E0B', metalness: 0.15, roughness: 0.55, textureType: 'hazard' },
      { name: 'Dark Frame', color: '#1E293B', metalness: 0.8, roughness: 0.45, textureType: 'brushed_metal' },
    ],
    parts: [
      { id: 'slope', name: 'Ramp Wedge', shape: 'wedge', dims: [6.4, 2.4, 8.2], position: [0, 1.2, 0], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'rail_l', name: 'Curb L', shape: 'box', dims: [0.35, 0.3, 8.2], position: [-3.1, 0.2, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'rail_r', name: 'Curb R', shape: 'box', dims: [0.35, 0.3, 8.2], position: [3.1, 0.2, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'back_brace', name: 'Rear Wall', shape: 'box', dims: [6.4, 2.38, 0.35], position: [0, 1.19, -4.0], rotation: [0, 0, 0], materialIndex: 2 },
    ],
    physics: {
      mass: 8000,
      restitution: 0.1,
      friction: 0.9,
      collider: 'box',
      halfExtents: [3.2, 1.2, 4.1],
      radius: 4.5,
      isStatic: true,
      isDrivable: false,
      maxSpeed: 0,
      turnRate: 0,
      jumpImpulse: 0,
    },
    animation: { idleMode: 'none', speed: 0, amplitude: 0 },
    audio: { engineType: 'none', baseFreq: 0, modRate: 0, volume: 0 },
    script: `on tick(dt) {}`,
  },
  {
    id: 'rover',
    name: 'Mars Cargo Rover',
    category: 'vehicle',
    description: 'Drivable six-wheel planetary exploration rover with gold thermal foil body, solar array wing, dish antenna, and stereo mast camera.',
    prompt: 'mars rover',
    source: 'preset',
    scale: 1,
    maxHp: 200,
    controlsHint: 'WASD Drive · Shift Boost · Space Brake',
    materialPalette: [
      { name: 'Rover Shell', color: '#E6E9EE', metalness: 0.2, roughness: 0.45, textureType: 'ceramic' },
      { name: 'Gold Foil', color: '#D4A017', metalness: 0.92, roughness: 0.24, textureType: 'brushed_metal' },
      { name: 'Tire Rubber', color: '#1F2329', metalness: 0.1, roughness: 0.9, textureType: 'rubber' },
      { name: 'Solar Cell', color: '#1E3A8A', metalness: 0.65, roughness: 0.22, clearcoat: 0.8 },
      { name: 'Alloy Strut', color: '#94A3B8', metalness: 0.88, roughness: 0.28, textureType: 'brushed_metal' },
    ],
    parts: [
      { id: 'hull', name: 'Equipment Core', shape: 'box', dims: [1.85, 0.72, 2.7], position: [0, 1.05, 0], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'foil_bay', name: 'Thermal Foil Bay', shape: 'box', dims: [1.65, 0.42, 1.5], position: [0, 0.82, 0.2], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'solar_deck', name: 'Solar Deck', shape: 'box', dims: [2.7, 0.08, 2.2], position: [0, 1.46, 0.3], rotation: [0, 0, 0], materialIndex: 3 },
      { id: 'mast', name: 'Camera Mast', shape: 'cylinder', dims: [0.08, 0.1, 1.15], position: [0.45, 2.0, -0.82], rotation: [0, 0, 0], materialIndex: 4 },
      { id: 'cam_head', name: 'Stereo Camera', shape: 'box', dims: [0.58, 0.24, 0.28], position: [0.45, 2.58, -0.82], rotation: [0, 0, 0], materialIndex: 0, role: 'turret_yaw' },
      { id: 'dish_pole', name: 'Antenna Mast', shape: 'cylinder', dims: [0.05, 0.05, 0.75], position: [-0.58, 1.82, 0.9], rotation: [0, 0, 0], materialIndex: 4, role: 'radar' },
      { id: 'dish', name: 'High-Gain Dish', shape: 'lathe_bell', dims: [0.62, 0.22, 0.62], position: [-0.58, 2.25, 0.9], rotation: [0.5, 0, 0], materialIndex: 0, role: 'radar' },
      { id: 'w_fl', name: 'Wheel FL', shape: 'cylinder', dims: [0.42, 0.42, 0.34], position: [-1.18, 0.42, -1.15], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'steer_wheel' },
      { id: 'w_fr', name: 'Wheel FR', shape: 'cylinder', dims: [0.42, 0.42, 0.34], position: [1.18, 0.42, -1.15], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'steer_wheel' },
      { id: 'w_ml', name: 'Wheel ML', shape: 'cylinder', dims: [0.42, 0.42, 0.34], position: [-1.18, 0.42, 0.0], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'wheel' },
      { id: 'w_mr', name: 'Wheel MR', shape: 'cylinder', dims: [0.42, 0.42, 0.34], position: [1.18, 0.42, 0.0], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'wheel' },
      { id: 'w_bl', name: 'Wheel BL', shape: 'cylinder', dims: [0.42, 0.42, 0.34], position: [-1.18, 0.42, 1.15], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'wheel' },
      { id: 'w_br', name: 'Wheel BR', shape: 'cylinder', dims: [0.42, 0.42, 0.34], position: [1.18, 0.42, 1.15], rotation: [0, 0, Math.PI / 2], materialIndex: 2, role: 'wheel' },
    ],
    physics: {
      mass: 920,
      restitution: 0.2,
      friction: 0.9,
      collider: 'box',
      halfExtents: [1.3, 1.2, 1.5],
      radius: 1.8,
      isStatic: false,
      isDrivable: true,
      maxSpeed: 20,
      turnRate: 2.0,
      jumpImpulse: 6,
    },
    animation: { idleMode: 'radar', speed: 1.0, amplitude: 0.4 },
    audio: { engineType: 'turbine', baseFreq: 140, modRate: 8, volume: 0.14 },
    script: `on tick(dt) {
  if active {
    setPartRot("radar", 0, time * 0.9, 0)
  }
}`,
  },
  {
    id: 'turbine',
    name: 'Wind Turbine Tower',
    category: 'structure',
    description: 'Clean renewable energy tower with tapered mast, fiberglass nacelle, and three pitched blades driven by wind animation.',
    prompt: 'wind turbine',
    source: 'preset',
    scale: 1,
    maxHp: 300,
    controlsHint: 'Toggle Operate to start/stop rotor blades',
    materialPalette: [
      { name: 'Tower White', color: '#ECEFF3', metalness: 0.1, roughness: 0.38, clearcoat: 0.35, textureType: 'ceramic' },
      { name: 'Concrete Pad', color: '#8A8F98', metalness: 0.0, roughness: 0.88, textureType: 'concrete' },
      { name: 'Aviation Red', color: '#DC2626', metalness: 0.15, roughness: 0.4 },
    ],
    parts: [
      { id: 'pad', name: 'Foundation Pad', shape: 'cylinder', dims: [1.8, 2.2, 0.5], position: [0, 0.25, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'mast', name: 'Tapered Mast', shape: 'cylinder', dims: [0.32, 0.62, 10.5], position: [0, 5.75, 0], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'nacelle', name: 'Aero Nacelle', shape: 'hull_smooth', dims: [1.2, 1.08, 3.0], position: [0, 11.15, 0.35], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'hub', name: 'Rotor Hub', shape: 'sphere', dims: [0.46, 0.46, 0.56], position: [0, 11.15, -1.18], rotation: [0, 0, 0], materialIndex: 0, role: 'rotor' },
      { id: 'nose_cap', name: 'Spinner Nose', shape: 'cone', dims: [0.42, 0.85, 0.42], position: [0, 0, -0.45], rotation: [-Math.PI / 2, 0, 0], parentId: 'hub', materialIndex: 0 },
      { id: 'blade1', name: 'Blade 1', shape: 'wing_swept', dims: [4.8, 0.12, 0.48], position: [0, 2.42, 0.04], rotation: [0.16, 0.12, Math.PI / 2], parentId: 'hub', materialIndex: 0 },
      { id: 'blade1_tip', name: 'Tip 1', shape: 'wing_swept', dims: [0.95, 0.1, 0.28], position: [0, 4.95, 0.04], rotation: [0.16, 0.12, Math.PI / 2], parentId: 'hub', materialIndex: 2 },
      { id: 'blade2', name: 'Blade 2', shape: 'wing_swept', dims: [4.8, 0.12, 0.48], position: [2.1, -1.21, 0.04], rotation: [0.16, 0.12, Math.PI / 2 - 2.094], parentId: 'hub', materialIndex: 0 },
      { id: 'blade3', name: 'Blade 3', shape: 'wing_swept', dims: [4.8, 0.12, 0.48], position: [-2.1, -1.21, 0.04], rotation: [0.16, 0.12, Math.PI / 2 + 2.094], parentId: 'hub', materialIndex: 0 },
    ],
    physics: {
      mass: 6000,
      restitution: 0.05,
      friction: 0.95,
      collider: 'cylinder',
      halfExtents: [2.0, 6.0, 2.0],
      radius: 2.0,
      isStatic: true,
      isDrivable: false,
      maxSpeed: 0,
      turnRate: 0,
      jumpImpulse: 0,
    },
    animation: { idleMode: 'spin', speed: 1.5, amplitude: 1.0 },
    audio: { engineType: 'turbine', baseFreq: 84, modRate: 3, volume: 0.12 },
    script: `on tick(dt) {
  if active {
    setStatus("Generating 4.2 MW")
  }
}`,
  },
  {
    id: 'drone',
    name: 'Quad-Rotor Recon Drone',
    category: 'vehicle',
    description: 'Agile quadcopter UAV with ducted spinning props, stabilized gimbal optic, and hovering flight physics.',
    prompt: 'recon drone',
    source: 'preset',
    scale: 1,
    maxHp: 90,
    controlsHint: 'Operate toggles hover flight · Shoot to knock off course',
    materialPalette: [
      { name: 'Carbon Frame', color: '#20242C', metalness: 0.45, roughness: 0.35, textureType: 'carbon' },
      { name: 'Signal Amber', color: '#F59E0B', metalness: 0.25, roughness: 0.38 },
      { name: 'Lens Glass', color: '#0EA5E9', metalness: 0.1, roughness: 0.08, emissive: '#0284C7', emissiveIntensity: 1.6 },
      { name: 'Blade Graphite', color: '#475569', metalness: 0.6, roughness: 0.3 },
    ],
    parts: [
      { id: 'body', name: 'Flight Body', shape: 'box', dims: [0.95, 0.32, 1.2], position: [0, 2.4, 0], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'stripe', name: 'Top Shell', shape: 'box', dims: [0.7, 0.14, 0.85], position: [0, 2.6, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'gimbal', name: 'Camera Gimbal', shape: 'sphere', dims: [0.22, 0.22, 0.22], position: [0, 2.12, -0.35], rotation: [0, 0, 0], materialIndex: 2, castShadow: false },
      { id: 'arm_fl', name: 'Arm FL', shape: 'box', dims: [0.95, 0.09, 0.12], position: [-0.72, 2.4, -0.68], rotation: [0, -0.78, 0], materialIndex: 0 },
      { id: 'arm_fr', name: 'Arm FR', shape: 'box', dims: [0.95, 0.09, 0.12], position: [0.72, 2.4, -0.68], rotation: [0, 0.78, 0], materialIndex: 0 },
      { id: 'arm_bl', name: 'Arm BL', shape: 'box', dims: [0.95, 0.09, 0.12], position: [-0.72, 2.4, 0.68], rotation: [0, 0.78, 0], materialIndex: 0 },
      { id: 'arm_br', name: 'Arm BR', shape: 'box', dims: [0.95, 0.09, 0.12], position: [0.72, 2.4, 0.68], rotation: [0, -0.78, 0], materialIndex: 0 },
      { id: 'ring_fl', name: 'Shroud FL', shape: 'torus', dims: [0.42, 0.05, 0.42], position: [-1.06, 2.48, -1.02], rotation: [Math.PI / 2, 0, 0], materialIndex: 1 },
      { id: 'ring_fr', name: 'Shroud FR', shape: 'torus', dims: [0.42, 0.05, 0.42], position: [1.06, 2.48, -1.02], rotation: [Math.PI / 2, 0, 0], materialIndex: 1 },
      { id: 'ring_bl', name: 'Shroud BL', shape: 'torus', dims: [0.42, 0.05, 0.42], position: [-1.06, 2.48, 1.02], rotation: [Math.PI / 2, 0, 0], materialIndex: 1 },
      { id: 'ring_br', name: 'Shroud BR', shape: 'torus', dims: [0.42, 0.05, 0.42], position: [1.06, 2.48, 1.02], rotation: [Math.PI / 2, 0, 0], materialIndex: 1 },
      { id: 'prop_fl', name: 'Rotor FL', shape: 'box', dims: [0.72, 0.03, 0.11], position: [-1.06, 2.52, -1.02], rotation: [0, 0, 0], materialIndex: 3, role: 'rotor' },
      { id: 'prop_fr', name: 'Rotor FR', shape: 'box', dims: [0.72, 0.03, 0.11], position: [1.06, 2.52, -1.02], rotation: [0, 0.8, 0], materialIndex: 3, role: 'rotor' },
      { id: 'prop_bl', name: 'Rotor BL', shape: 'box', dims: [0.72, 0.03, 0.11], position: [-1.06, 2.52, 1.02], rotation: [0, 1.4, 0], materialIndex: 3, role: 'rotor' },
      { id: 'prop_br', name: 'Rotor BR', shape: 'box', dims: [0.72, 0.03, 0.11], position: [1.06, 2.52, 1.02], rotation: [0, 2.1, 0], materialIndex: 3, role: 'rotor' },
    ],
    physics: {
      mass: 24,
      restitution: 0.45,
      friction: 0.5,
      collider: 'sphere',
      halfExtents: [1.4, 0.45, 1.4],
      radius: 1.4,
      isStatic: false,
      isDrivable: false,
      maxSpeed: 12,
      turnRate: 2.5,
      jumpImpulse: 10,
    },
    animation: { idleMode: 'hover', speed: 2.2, amplitude: 0.35 },
    audio: { engineType: 'turbine', baseFreq: 260, modRate: 18, volume: 0.1 },
    script: `on tick(dt) {
  if active {
    rotate(0, dt * 0.4, 0)
  }
}`,
  },
  {
    id: 'castle',
    name: 'Stone Fortress Keep',
    category: 'structure',
    description: 'Medieval limestone castle keep with crenelated corner towers, arched wooden gate, timber roof accents, and courtyard ramparts.',
    prompt: 'medieval castle keep',
    source: 'preset',
    scale: 1,
    maxHp: 900,
    controlsHint: 'Static architectural landmark with collision walls',
    materialPalette: [
      { name: 'Cut Limestone', color: '#B4AEA3', metalness: 0.02, roughness: 0.9, textureType: 'concrete' },
      { name: 'Aged Oak', color: '#6B4C35', metalness: 0.0, roughness: 0.85, textureType: 'wood' },
      { name: 'Slate Roof', color: '#334155', metalness: 0.12, roughness: 0.65 },
      { name: 'Banner Crimson', color: '#B91C1C', metalness: 0.0, roughness: 0.85 },
    ],
    parts: [
      { id: 'keep', name: 'Central Keep', shape: 'box', dims: [5.4, 5.2, 5.4], position: [0, 2.6, 0], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'gate', name: 'Oak Gate', shape: 'box', dims: [1.8, 2.5, 0.28], position: [0, 1.25, 2.75], rotation: [0, 0, 0], materialIndex: 1, role: 'door' },
      { id: 'tow_fl', name: 'Tower FL', shape: 'cylinder', dims: [1.35, 1.48, 7.0], position: [-3.2, 3.5, 3.2], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'roof_fl', name: 'Spire FL', shape: 'cone', dims: [1.65, 2.6, 1.65], position: [-3.2, 8.2, 3.2], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'tow_fr', name: 'Tower FR', shape: 'cylinder', dims: [1.35, 1.48, 7.0], position: [3.2, 3.5, 3.2], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'roof_fr', name: 'Spire FR', shape: 'cone', dims: [1.65, 2.6, 1.65], position: [3.2, 8.2, 3.2], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'tow_bl', name: 'Tower BL', shape: 'cylinder', dims: [1.35, 1.48, 7.0], position: [-3.2, 3.5, -3.2], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'roof_bl', name: 'Spire BL', shape: 'cone', dims: [1.65, 2.6, 1.65], position: [-3.2, 8.2, -3.2], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'tow_br', name: 'Tower BR', shape: 'cylinder', dims: [1.35, 1.48, 7.0], position: [3.2, 3.5, -3.2], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'roof_br', name: 'Spire BR', shape: 'cone', dims: [1.65, 2.6, 1.65], position: [3.2, 8.2, -3.2], rotation: [0, 0, 0], materialIndex: 2 },
      { id: 'banner', name: 'Pennant Flag', shape: 'box', dims: [1.2, 0.55, 0.06], position: [0.6, 7.4, 0], rotation: [0, 0, 0], materialIndex: 3, role: 'wing_r' },
      { id: 'pole', name: 'Flag Pole', shape: 'cylinder', dims: [0.06, 0.06, 2.8], position: [0, 6.6, 0], rotation: [0, 0, 0], materialIndex: 1 },
    ],
    physics: {
      mass: 20000,
      restitution: 0.05,
      friction: 0.95,
      collider: 'box',
      halfExtents: [4.2, 4.0, 4.2],
      radius: 4.5,
      isStatic: true,
      isDrivable: false,
      maxSpeed: 0,
      turnRate: 0,
      jumpImpulse: 0,
    },
    animation: { idleMode: 'sway', speed: 2.0, amplitude: 0.14 },
    audio: { engineType: 'none', baseFreq: 0, modRate: 0, volume: 0 },
    script: `on interact {
  log("Castle gate inspected")
}`,
  },
  {
    id: 'crate',
    name: 'Cargo Crate',
    category: 'prop',
    description: 'Dynamic physics-enabled timber & steel freight crate you can ram with cars or launch with plasma shots.',
    prompt: 'physics crate',
    source: 'preset',
    scale: 1,
    maxHp: 60,
    controlsHint: 'Push with vehicles or shoot with plasma bolts',
    materialPalette: [
      { name: 'Armored Polymer', color: '#4B5563', metalness: 0.35, roughness: 0.46, textureType: 'chitin' },
      { name: 'Brushed Steel', color: '#1F252F', metalness: 0.86, roughness: 0.32, textureType: 'brushed_metal' },
      { name: 'Lock Beacon', color: '#F59E0B', metalness: 0.1, roughness: 0.2, emissive: '#F59E0B', emissiveIntensity: 1.8 },
    ],
    parts: [
      { id: 'core', name: 'Freight Hull', shape: 'extrude_bevel', dims: [1.46, 1.44, 1.46], position: [0, 0.72, 0], rotation: [0, 0, 0], materialIndex: 0 },
      { id: 'rib_top', name: 'Top Frame', shape: 'armor_plate', dims: [1.54, 0.18, 1.54], position: [0, 1.4, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'rib_bot', name: 'Skid Base', shape: 'armor_plate', dims: [1.54, 0.18, 1.54], position: [0, 0.09, 0], rotation: [0, 0, 0], materialIndex: 1 },
      { id: 'latch_f', name: 'Status Latch', shape: 'box', dims: [0.42, 0.09, 0.08], position: [0, 0.92, 0.73], rotation: [0, 0, 0], materialIndex: 2 },
    ],
    physics: {
      mass: 65,
      restitution: 0.42,
      friction: 0.6,
      collider: 'box',
      halfExtents: [0.8, 0.75, 0.8],
      radius: 1.05,
      isStatic: false,
      isDrivable: false,
      maxSpeed: 0,
      turnRate: 0,
      jumpImpulse: 0,
    },
    animation: { idleMode: 'none', speed: 0, amplitude: 0 },
    audio: { engineType: 'none', baseFreq: 0, modRate: 0, volume: 0 },
    script: `on collide {
  spawnSpark(4)
  playTone(180, 0.08)
}`,
  },
];

export function matchPresetBlueprint(prompt: string): EntityBlueprint | null {
  const p = prompt.toLowerCase();
  if (/(cnc|mill|lathe|g-?code|machining center)/.test(p)) return PRESET_BLUEPRINTS.find((b) => b.id === 'cnc') ?? null;
  if (/(arc\s*raider|raiders?\s*queen|\bqueen\b.*mech|hexapod.*boss|spider.*boss)/.test(p)) {
    return PRESET_BLUEPRINTS.find((b) => b.id === 'arc_queen') ?? null;
  }
  if (/(sports?\s*car|supercar|race\s*car|functional\s*car|\bcar\b|ferrari|lamborghini|porsche|mustang|coupe)/.test(p)) {
    return PRESET_BLUEPRINTS.find((b) => b.id === 'car') ?? null;
  }
  if (/(mars\s*rover|rover|buggy|moon\s*buggy)/.test(p)) return PRESET_BLUEPRINTS.find((b) => b.id === 'rover') ?? null;
  if (/(wind\s*turbine|turbine|windmill)/.test(p)) return PRESET_BLUEPRINTS.find((b) => b.id === 'turbine') ?? null;
  if (/(drone|quadcopter|uav)/.test(p)) return PRESET_BLUEPRINTS.find((b) => b.id === 'drone') ?? null;
  if (/(castle|fortress|keep)/.test(p)) return PRESET_BLUEPRINTS.find((b) => b.id === 'castle') ?? null;
  if (/(launch\s*ramp|stunt\s*ramp|\bramp\b|jump)/.test(p)) return PRESET_BLUEPRINTS.find((b) => b.id === 'ramp') ?? null;
  if (/(cargo\s*crate|\bcrate\b|\bbox\b)/.test(p)) return PRESET_BLUEPRINTS.find((b) => b.id === 'crate') ?? null;
  return null;
}

export function createEntityInstance(
  blueprint: EntityBlueprint,
  position: Vec3,
  rotation: Vec3 = [0, 0, 0],
  ownerId = 'local',
  scale?: number
): WorldEntityInstance {
  const id = `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    instanceId: id,
    blueprintId: blueprint.id,
    blueprint: structuredClone(blueprint),
    position: [...position] as Vec3,
    rotation: [...rotation] as Vec3,
    scale: scale ?? blueprint.scale ?? 1,
    ownerId,
    physics: {
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      steerAngle: 0,
      wheelAngle: 0,
      grounded: position[1] <= 0.05,
      boost: 100,
      drifting: false,
      yawRate: 0,
      pitchTilt: 0,
      rollTilt: 0,
    },
    state: {
      active: true,
      hp: blueprint.maxHp || 150,
      maxHp: blueprint.maxHp || 150,
      progress: 0,
      customVars: {},
      statusLabel: blueprint.id === 'cnc' ? 'Milling ready' : blueprint.physics.isDrivable ? 'Ready to drive' : 'Active',
      koTimer: 0,
    },
    scriptCode: blueprint.script,
    driverId: null,
  };
}

export function createDefaultShowcaseEntities(): WorldEntityInstance[] {
  const cnc = PRESET_BLUEPRINTS.find((b) => b.id === 'cnc')!;
  const car = PRESET_BLUEPRINTS.find((b) => b.id === 'car')!;
  const queen = PRESET_BLUEPRINTS.find((b) => b.id === 'arc_queen')!;
  const ramp = PRESET_BLUEPRINTS.find((b) => b.id === 'ramp')!;
  const turbine = PRESET_BLUEPRINTS.find((b) => b.id === 'turbine')!;
  const crate = PRESET_BLUEPRINTS.find((b) => b.id === 'crate')!;

  return [
    createEntityInstance(cnc, [-8.5, 0, -2.0], [0, 0.45, 0], 'system'),
    createEntityInstance(car, [0.0, 0, 5.8], [0, 2.7, 0], 'system'),
    createEntityInstance(queen, [9.5, 0, -5.5], [0, 2.48, 0], 'system'),
    createEntityInstance(ramp, [-13, 0, 12], [0, -0.4, 0], 'system'),
    createEntityInstance(turbine, [-20, 0, -18], [0, 0.35, 0], 'system'),
    createEntityInstance(crate, [5.4, 0, 3.2], [0, 0.2, 0], 'system'),
    createEntityInstance(crate, [6.0, 1.52, 3.4], [0, -0.3, 0], 'system'),
    createEntityInstance(crate, [4.8, 0, 5.1], [0, 0.55, 0], 'system'),
  ];
}
