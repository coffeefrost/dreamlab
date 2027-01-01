import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type {
  EntityBlueprint,
  GameRules,
  PlayerState,
  ProjectileHitReport,
  ProjectileState,
  ReplicatedEntityState,
  Vec3,
  VehicleInputPayload,
  WorldEntityInstance,
} from '../shared/types';
import { buildEntityRig, buildPeerAvatar, disposeEntityRig, type BuiltEntityRig } from './blueprintBuilder';
import { getArenaGroundTextures, getGlowHaloTexture, getTerrainNormalMap } from './proceduralTextures';
import { stepProjectiles, stepWorldPhysics, type InputControls } from './physics';
import { reconcileEntityPose } from './netProtocol';
import { runForgeScript } from './scriptEngine';
import { ForgeAudioEngine } from './audioEngine';
import { enterNativeVR } from './xrSupport';

export type CameraMode = 'orbit' | 'chase' | 'firstperson';
export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface TelemetrySnapshot {
  speedKmh: number;
  boost: number;
  drifting: boolean;
  entityCount: number;
  selectedId: string | null;
  selectedName: string | null;
  selectedHp: number;
  selectedMaxHp: number;
  selectedStatus: string;
  selectedProgress: number;
  bossHp: number;
  bossMaxHp: number;
  bossName: string | null;
  score: number;
  fpPos: Vec3;
  fps: number;
  peerLabels: Array<{ id: string; name: string; color: string; x: number; y: number; visible: boolean }>;
}

export interface SceneCallbacks {
  onSelect: (instanceId: string | null) => void;
  onEntityMutated: (instance: WorldEntityInstance) => void;
  onClaimEntity?: (instanceId: string, kind: 'drag' | 'drive') => void;
  onReleaseEntity?: (instanceId: string) => void;
  onVehicleInput?: (instanceId: string, input: VehicleInputPayload) => void;
  onFireProjectile?: (origin: Vec3, velocity: Vec3, damage: number, color: string) => void;
  onScriptLog: (instanceId: string, line: string, isError?: boolean) => void;
  onScriptBroadcast: (instanceId: string, event: string, value: string | number | boolean) => void;
  onPlayerMove: (pos: Vec3, rotY: number, drivingId: string | null) => void;
  onTelemetry: (snap: TelemetrySnapshot) => void;
  onDriveChange?: (instanceId: string | null) => void;
  onVictory: (score: number, reason: string) => void;
}

const MAX_PARTICLES = 240;

interface ParticleSlot {
  active: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

// Reusable scratch objects to keep render loop allocation-free
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();

export class AetherSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private camLeft: THREE.PerspectiveCamera;
  private camRight: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;
  private transformControls: TransformControls;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;
  private skyMat: THREE.ShaderMaterial;
  private dustPoints: THREE.Points | null = null;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private lastEnvKey = '';
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private audio = new ForgeAudioEngine();
  private entities: WorldEntityInstance[] = [];
  private rigs = new Map<string, BuiltEntityRig>();
  private peers = new Map<string, { state: PlayerState; mesh: THREE.Group; targetPos: THREE.Vector3 }>();
  private projectiles: ProjectileState[] = [];
  private projMeshes = new Map<string, THREE.Mesh>();
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  private rules: GameRules;
  private callbacks: SceneCallbacks;
  private appState: 'title' | 'playing' | 'paused' | 'gameover' = 'title';
  private cameraMode: CameraMode = 'orbit';
  private stereoVR = false;
  private selectedId: string | null = null;
  private drivingId: string | null = null;
  private gizmoEnabled = false;
  private score = 0;
  private bossDefeatedFired = false;

  // Player first-person avatar state
  private fpPos = new THREE.Vector3(0, 2.2, 16);
  private fpYaw = 0;
  private fpPitch = -0.06;

  private keys = new Set<string>();
  private raycaster = new THREE.Raycaster();
  private frameId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private hitstop = 0;
  private trauma = 0;
  private lastTelemetryAt = 0;
  private lastPeerEmitAt = 0;
  private lastVehicleInputEmitAt = 0;
  private vehicleInputSeq = 0;
  private lastDragEmitAt = 0;
  private lastFpsSample = performance.now();
  private frameCount = 0;
  private currentFps = 60;
  private disposed = false;

  // Authoritative server physics snapshot buffer for smooth interpolation & reconciliation
  private remoteTargets = new Map<string, ReplicatedEntityState>();
  private lastSeqSeen = new Map<string, number>();

  private scriptAccum = 0;
  private fireCooldown = 0;
  private pointerDownPos = { x: 0, y: 0 };
  private isDraggingGizmo = false;
  private draggedEntityId: string | null = null;
  private isPointerLooking = false;
  private lastPointer = { x: 0, y: 0 };
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, initialRules: GameRules, callbacks: SceneCallbacks) {
    this.container = container;
    this.rules = { ...initialRules };
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#2A282D');
    this.fog = new THREE.FogExp2('#8A6A52', 0.0085);
    this.scene.fog = this.fog;

    // Procedural Sky-Matched PMREM Reflections (rich amber sun + deep cobalt zenith instead of grey box)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.15, 420);
    this.camera.position.set(14, 7.6, 20);
    this.camLeft = new THREE.PerspectiveCamera(62, (width * 0.5) / height, 0.15, 420);
    this.camRight = new THREE.PerspectiveCamera(62, (width * 0.5) / height, 0.15, 420);

    // Next-Gen Atmospheric Rayleigh/Mie Sky Dome + Animated Volumetric FBM Cloud Layers
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#10203A') },
        uHorizonColor: { value: new THREE.Color('#D4864D') },
        uGroundColor: { value: new THREE.Color('#241D18') },
        uSunColor: { value: new THREE.Color('#FFD296') },
        uSunDir: { value: new THREE.Vector3(-0.7, 0.22, -0.68).normalize() },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = m * p * 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          vec3 sunD = normalize(uSunDir);
          float h = dir.y;
          vec3 sky = h >= 0.0
            ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.48))
            : mix(uHorizonColor * 0.52, uGroundColor, pow(clamp(-h, 0.0, 1.0), 0.6));

          float sunDot = max(dot(dir, sunD), 0.0);
          float mie = pow(sunDot, 8.0) * 0.48 + pow(sunDot, 64.0) * 0.65;
          float disc = smoothstep(0.9986, 0.9996, sunDot) * 2.6;
          sky += uSunColor * (mie + disc);

          // Layered volumetric sunlit clouds sweeping across upper dome
          if (h > 0.025) {
            vec2 cloudUv = dir.xz / (h + 0.22);
            vec2 drift = vec2(uTime * 0.012, uTime * 0.005);
            float c1 = fbm(cloudUv * 1.15 + drift);
            float c2 = fbm(cloudUv * 2.4 - drift * 0.6 + vec2(4.2, -1.7));
            float density = smoothstep(0.46, 0.82, c1 * 0.72 + c2 * 0.36);
            density *= smoothstep(0.025, 0.24, h);
            vec3 cloudDark = mix(uTopColor * 1.25, uHorizonColor * 0.62, 0.45);
            vec3 cloudLit = mix(uHorizonColor * 1.22, uSunColor * 1.28, pow(sunDot, 2.2) * 0.72 + 0.15);
            vec3 cloudCol = mix(cloudDark, cloudLit, smoothstep(0.32, 0.88, c2 + pow(sunDot, 3.0) * 0.35));
            sky = mix(sky, cloudCol, density * 0.62);
          }

          // Warm atmospheric horizon scatter band
          float band = exp(-abs(h) * 7.5) * 0.32;
          sky += uHorizonColor * band;
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(280, 40, 24), this.skyMat);
    skyDome.frustumCulled = false;
    this.scene.add(skyDome);

    // Next-Gen Rust Belt Golden Hour 3-Point Lighting Rig
    this.hemiLight = new THREE.HemisphereLight('#9DB9DB', '#544032', 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFA75C', 2.95);
    this.sunLight.position.set(-34, 18, -28);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 140;
      const d = 40;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0004;
      this.sunLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight('#60A5FA', 1.15);
    this.rimLight.position.set(28, 16, 26);
    this.scene.add(this.rimLight);

    // GPU UnrealBloom post-processing for real hardware GPUs (bypassed cleanly on SwiftShader)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.36, 0.55, 0.88);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    // Build weathered brutalist tarmac, vertex-colored canyon terrain, gantry arches & sunlit dust motes
    this.buildEnvironment();

    // Pooled InstancedMesh Particle System (zero GC!)
    const pGeo = new THREE.OctahedronGeometry(0.11, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0, y: -100, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1, scale: 0,
        color: new THREE.Color('#F59E0B'),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, new THREE.Color('#F59E0B'));
    }

    // Orbit + Transform gizmo controls
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = !this.isSoftwareGl;
    this.orbitControls.dampingFactor = 0.07;
    this.orbitControls.maxPolarAngle = Math.PI * 0.485;
    this.orbitControls.minDistance = 3.2;
    this.orbitControls.maxDistance = 85;
    this.orbitControls.target.set(0, 2.2, -1);
    this.orbitControls.addEventListener('start', () => {
      // Immediately yield camera to user on any orbit/pan/zoom input
      this.camGoalPos = null;
      this.camGoalTarget = null;
    });

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setSize(0.85);
    this.transformControls.addEventListener('dragging-changed', (event) => {
      this.isDraggingGizmo = Boolean((event as unknown as { value: boolean }).value);
      this.orbitControls.enabled = !this.isDraggingGizmo && this.cameraMode === 'orbit';
      if (this.isDraggingGizmo && this.selectedId) {
        this.draggedEntityId = this.selectedId;
        this.callbacks.onClaimEntity?.(this.selectedId, 'drag');
      } else if (!this.isDraggingGizmo && this.draggedEntityId) {
        const id = this.draggedEntityId;
        this.draggedEntityId = null;
        const inst = this.entities.find((e) => e.instanceId === id);
        const rig = this.rigs.get(id);
        if (inst && rig) {
          inst.position = [rig.root.position.x, Math.max(0, rig.root.position.y), rig.root.position.z];
          inst.rotation = [rig.root.rotation.x, rig.root.rotation.y, rig.root.rotation.z];
          inst.scale = Math.max(0.25, Math.min(4.0, rig.content.scale.x));
          this.callbacks.onEntityMutated(inst);
        }
        this.callbacks.onReleaseEntity?.(id);
      }
    });
    this.transformControls.addEventListener('objectChange', () => {
      if (!this.isDraggingGizmo || !this.draggedEntityId) return;
      const now = performance.now();
      if (now - this.lastDragEmitAt < 65) return;
      this.lastDragEmitAt = now;
      const inst = this.entities.find((e) => e.instanceId === this.draggedEntityId);
      const rig = this.rigs.get(this.draggedEntityId);
      if (inst && rig) {
        inst.position = [rig.root.position.x, Math.max(0, rig.root.position.y), rig.root.position.z];
        inst.rotation = [rig.root.rotation.x, rig.root.rotation.y, rig.root.rotation.z];
        inst.scale = Math.max(0.25, Math.min(4.0, rig.content.scale.x));
        this.callbacks.onEntityMutated(inst);
      }
    });
    this.scene.add(this.transformControls.getHelper());

    this.applyAtmosphere();
    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.frameId = window.setTimeout(this.tick, 0);
  }

  private buildEnvironment() {
    const floorTex = getArenaGroundTextures(this.maxAnisotropy);
    const slabGeo = new THREE.CylinderGeometry(48, 50.5, 1.4, 80);
    const slabMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: floorTex.map,
      normalMap: floorTex.normalMap,
      normalScale: new THREE.Vector2(0.36, 0.36),
      roughnessMap: floorTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.18,
      envMapIntensity: 1.4,
    });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.y = -0.7;
    slab.receiveShadow = !this.isSoftwareGl;
    this.scene.add(slab);

    // Painted aerospace safety ring + subtle runway approach markings
    const ringGeo = new THREE.RingGeometry(43.0, 43.8, 72);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#E07A2F',
      transparent: true,
      opacity: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.025;
    this.scene.add(ring);

    const innerRingGeo = new THREE.RingGeometry(21.4, 21.65, 64);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: '#D4A373',
      transparent: true,
      opacity: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.position.y = 0.02;
    this.scene.add(innerRing);

    // Smooth multi-octave FBM canyon terrain height helper
    const terrainHeightAt = (x: number, z: number) => {
      const d = Math.hypot(x, z);
      if (d <= 48) return -1.35;
      const edge = d - 48;
      const rise = Math.min(edge * 0.18, 19);
      const oct1 = Math.sin(x * 0.038 + 0.5) * Math.cos(z * 0.034 - 0.25) * Math.min(edge * 0.16, 11.5);
      const oct2 = Math.sin(x * 0.092 + z * 0.068) * Math.min(edge * 0.055, 3.8);
      const oct3 = Math.cos(x * 0.17 - z * 0.14) * Math.min(edge * 0.025, 1.2);
      const oct4 = Math.sin(x * 0.31 + z * 0.27) * 0.38;
      return Math.max(-0.8, rise + oct1 + oct2 + oct3 + oct4 - 1.15);
    };

    // High-resolution smooth-shaded normal-mapped FBM canyon basin (ZERO low-poly faceted triangles!)
    const segs = this.isSoftwareGl ? 96 : 132;
    const basinGeo = new THREE.PlaneGeometry(400, 400, segs, segs);
    basinGeo.rotateX(-Math.PI / 2);
    const posAttr = basinGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const cBasalt = new THREE.Color('#272A31');
    const cOchre = new THREE.Color('#805B42');
    const cMesa = new THREE.Color('#B0835A');
    const cValley = new THREE.Color('#3B322C');
    const tmpCol = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const h = terrainHeightAt(x, z);
      posAttr.setY(i, h);
    }
    basinGeo.computeVertexNormals();
    const normAttr = basinGeo.attributes.normal as THREE.BufferAttribute;

    for (let i = 0; i < posAttr.count; i++) {
      const h = posAttr.getY(i);
      const ny = Math.max(0, Math.min(1, normAttr.getY(i)));
      const tElev = Math.max(0, Math.min(1, (h + 1) / 30));
      const strata = 0.5 + 0.5 * Math.sin(h * 0.95);
      const steepness = 1 - ny;

      if (tElev < 0.2) {
        tmpCol.copy(cValley).lerp(cOchre, tElev / 0.2);
      } else {
        tmpCol.copy(cOchre).lerp(cMesa, Math.min(1, (tElev - 0.15) * 1.1) * (0.4 + strata * 0.6));
      }
      // Dark rocky basalt on steeper cliff faces
      tmpCol.lerp(cBasalt, Math.min(0.85, steepness * 2.1));
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    basinGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const terrainNormal = getTerrainNormalMap(this.maxAnisotropy);
    const basinMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: terrainNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.95,
      metalness: 0.03,
      flatShading: false,
      envMapIntensity: 0.72,
    });
    const basin = new THREE.Mesh(basinGeo, basinMat);
    basin.receiveShadow = !this.isSoftwareGl;
    this.scene.add(basin);

    // Tall industrial perimeter pylons with glowing amber aviation beacons
    const pylonCount = 8;
    const pylonBaseGeo = new THREE.BoxGeometry(1.15, 9.2, 1.15);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: '#252A33',
      metalness: 0.78,
      roughness: 0.42,
    });
    const pylons = new THREE.InstancedMesh(pylonBaseGeo, pylonMat, pylonCount);
    const capGeo = new THREE.BoxGeometry(1.32, 0.38, 1.32);
    const capMat = new THREE.MeshStandardMaterial({
      color: '#FF9E44',
      emissive: '#FF7B24',
      emissiveIntensity: 1.9,
      roughness: 0.25,
    });
    const caps = new THREE.InstancedMesh(capGeo, capMat, pylonCount);
    const haloTex = getGlowHaloTexture();
    const pylonHaloMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: '#FF8A2B',
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (let i = 0; i < pylonCount; i++) {
      const ang = (i / pylonCount) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(ang) * 45.8;
      const pz = Math.sin(ang) * 45.8;
      _pos.set(px, 4.6, pz);
      _quat.setFromEuler(new THREE.Euler(0, -ang, 0));
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      pylons.setMatrixAt(i, _mat4);
      _pos.set(px, 9.35, pz);
      _mat4.compose(_pos, _quat, _scale);
      caps.setMatrixAt(i, _mat4);

      const beaconHalo = new THREE.Sprite(pylonHaloMat);
      beaconHalo.position.set(px, 9.4, pz);
      beaconHalo.scale.set(4.5, 4.5, 1);
      this.scene.add(beaconHalo);
    }
    pylons.computeBoundingSphere();
    caps.computeBoundingSphere();
    this.scene.add(pylons);
    this.scene.add(caps);

    // Sweeping dark steel gantry truss arches framing the proving ground silhouette
    const gantryMat = new THREE.MeshStandardMaterial({ color: '#1F242C', metalness: 0.82, roughness: 0.44 });
    for (const sideZ of [-38, 38]) {
      const archGroup = new THREE.Group();
      const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(1.3, 15.8, 1.3), gantryMat);
      leftLeg.position.set(-22, 7.4, sideZ);
      leftLeg.rotation.z = -0.18;
      const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(1.3, 15.8, 1.3), gantryMat);
      rightLeg.position.set(22, 7.4, sideZ);
      rightLeg.rotation.z = 0.18;
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(43, 1.45, 1.5), gantryMat);
      crossBeam.position.set(0, 14.6, sideZ);
      const amberStrip = new THREE.Mesh(
        new THREE.BoxGeometry(22, 0.22, 1.62),
        new THREE.MeshBasicMaterial({ color: '#FF8A2B' })
      );
      amberStrip.position.set(0, 14.15, sideZ);
      archGroup.add(leftLeg, rightLeg, crossBeam, amberStrip);
      this.scene.add(archGroup);
    }

    // Clean horizon silhouette — no floating distant poles above dune ridges

    // Floating sunlit atmospheric dust motes drifting across the proving ground
    const moteCount = this.isSoftwareGl ? 70 : 180;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 92;
      motePos[i * 3 + 1] = 0.8 + Math.random() * 19;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 92;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      map: haloTex,
      color: '#FFC88C',
      size: 0.55,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.dustPoints);
  }

  private applyAtmosphere() {
    const t = this.rules.dayTime; // 0..24
    const isNight = t < 5.5 || t > 19.8 || this.rules.weather === 'night';
    const isGolden = (t >= 16.0 && t <= 19.8) || (t >= 5.5 && t <= 7.8);
    const sunAngle = ((t - 6) / 12) * Math.PI;
    const sx = Math.cos(sunAngle) * 44;
    const sy = Math.max(8, Math.sin(sunAngle) * 42);
    const sz = -26;
    this.sunLight.position.set(sx, sy, sz);
    this.skyMat.uniforms.uSunDir.value.set(sx, sy, sz).normalize();

    if (isNight) {
      this.fog.color.set('#0E1524');
      this.fog.density = 0.011;
      this.scene.background = new THREE.Color('#0E1524');
      this.skyMat.uniforms.uTopColor.value.set('#050914');
      this.skyMat.uniforms.uHorizonColor.value.set('#1C2942');
      this.skyMat.uniforms.uGroundColor.value.set('#090D16');
      this.skyMat.uniforms.uSunColor.value.set('#93C5FD');
      this.sunLight.color.set('#A5B4FC');
      this.sunLight.intensity = 1.05;
      this.hemiLight.color.set('#334155');
      this.hemiLight.groundColor.set('#0F172A');
      this.hemiLight.intensity = 0.65;
      this.rimLight.color.set('#38BDF8');
      this.rimLight.intensity = 0.9;
    } else if (this.rules.weather === 'dust') {
      this.fog.color.set('#9E6B46');
      this.fog.density = 0.018;
      this.scene.background = new THREE.Color('#9E6B46');
      this.skyMat.uniforms.uTopColor.value.set('#4E3629');
      this.skyMat.uniforms.uHorizonColor.value.set('#C9895B');
      this.skyMat.uniforms.uGroundColor.value.set('#3A251A');
      this.skyMat.uniforms.uSunColor.value.set('#FFD4A0');
      this.sunLight.color.set('#FFC585');
      this.sunLight.intensity = 2.4;
      this.hemiLight.color.set('#E0B084');
      this.hemiLight.groundColor.set('#4D3220');
      this.hemiLight.intensity = 0.85;
      this.rimLight.color.set('#F59E0B');
      this.rimLight.intensity = 0.85;
    } else if (this.rules.weather === 'overcast') {
      this.fog.color.set('#687482');
      this.fog.density = 0.0105;
      this.scene.background = new THREE.Color('#687482');
      this.skyMat.uniforms.uTopColor.value.set('#2E3744');
      this.skyMat.uniforms.uHorizonColor.value.set('#7C8794');
      this.skyMat.uniforms.uGroundColor.value.set('#242930');
      this.skyMat.uniforms.uSunColor.value.set('#CBD5E1');
      this.sunLight.color.set('#DCE3EC');
      this.sunLight.intensity = 1.45;
      this.hemiLight.color.set('#B4C0CE');
      this.hemiLight.groundColor.set('#373E47');
      this.hemiLight.intensity = 0.95;
      this.rimLight.color.set('#93C5FD');
      this.rimLight.intensity = 0.7;
    } else if (isGolden) {
      // Signature crisp twilight-blue to warm apricot golden hour
      this.fog.color.set('#A8836B');
      this.fog.density = 0.0072;
      this.scene.background = new THREE.Color('#344A68');
      this.skyMat.uniforms.uTopColor.value.set('#1E3F6B');
      this.skyMat.uniforms.uHorizonColor.value.set('#DF9A68');
      this.skyMat.uniforms.uGroundColor.value.set('#3A2E27');
      this.skyMat.uniforms.uSunColor.value.set('#FFD7A3');
      this.sunLight.color.set('#FFB770');
      this.sunLight.intensity = 2.55;
      this.hemiLight.color.set('#A8C6EA');
      this.hemiLight.groundColor.set('#5C4534');
      this.hemiLight.intensity = 0.88;
      this.rimLight.color.set('#6EB5FF');
      this.rimLight.intensity = 1.25;
    } else {
      // Crisp cinematic high-altitude daylight with rich slate contrast
      this.fog.color.set('#7C96B0');
      this.fog.density = 0.0068;
      this.scene.background = new THREE.Color('#5A7CA0');
      this.skyMat.uniforms.uTopColor.value.set('#1E416B');
      this.skyMat.uniforms.uHorizonColor.value.set('#A8BFD4');
      this.skyMat.uniforms.uGroundColor.value.set('#3A3835');
      this.skyMat.uniforms.uSunColor.value.set('#FFF2D6');
      this.sunLight.color.set('#FFF0D1');
      this.sunLight.intensity = 2.65;
      this.hemiLight.color.set('#C6DFFF');
      this.hemiLight.groundColor.set('#594C3F');
      this.hemiLight.intensity = 0.92;
      this.rimLight.color.set('#7DD3FC');
      this.rimLight.intensity = 0.95;
    }
    this.rebuildSkyEnvironmentMap();
  }

  private rebuildSkyEnvironmentMap() {
    const key = `${this.skyMat.uniforms.uTopColor.value.getHexString()}_${this.skyMat.uniforms.uHorizonColor.value.getHexString()}_${Math.round(this.skyMat.uniforms.uSunDir.value.y * 10)}`;
    if (key === this.lastEnvKey) return;
    this.lastEnvKey = key;

    const envScene = new THREE.Scene();
    const envSphereGeo = new THREE.SphereGeometry(20, 24, 16);
    const envSphereMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: this.skyMat.uniforms.uTopColor.value.clone() },
        uHor: { value: this.skyMat.uniforms.uHorizonColor.value.clone() },
        uGnd: { value: this.skyMat.uniforms.uGroundColor.value.clone() },
        uSun: { value: this.skyMat.uniforms.uSunColor.value.clone() },
        uDir: { value: this.skyMat.uniforms.uSunDir.value.clone().normalize() },
      },
      vertexShader: `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGnd; uniform vec3 uSun; uniform vec3 uDir;
        varying vec3 vD;
        void main() {
          float h = vD.y;
          vec3 col = h >= 0.0 ? mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.5)) : mix(uHor * 0.45, uGnd, clamp(-h * 2.0, 0.0, 1.0));
          float s = max(dot(vD, normalize(uDir)), 0.0);
          col += uSun * (pow(s, 18.0) * 1.4 + pow(s, 90.0) * 3.8);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const envMesh = new THREE.Mesh(envSphereGeo, envSphereMat);
    envScene.add(envMesh);

    const rt = this.pmremGenerator.fromScene(envScene, 0.02);
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.envRenderTarget = rt;
    this.scene.environment = rt.texture;
    envSphereGeo.dispose();
    envSphereMat.dispose();
  }

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearInputs);
    document.addEventListener('visibilitychange', this.clearInputs);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', (e) => e.preventDefault());
  }

  private clearInputs = () => {
    this.keys.clear();
    this.isPointerLooking = false;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.audio.unlock();
    this.keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.appState === 'playing') {
      if (this.drivingId || this.cameraMode === 'firstperson') {
        e.preventDefault();
      }
    }
    if (this.appState === 'playing' && !e.repeat) {
      if (e.code === 'KeyF') {
        this.firePlayerPlasma();
      } else if (e.code === 'KeyE') {
        // Quick drive/exit selected or nearest drivable vehicle
        if (this.drivingId) {
          const prev = this.drivingId;
          this.setDrivingEntity(null);
          this.callbacks.onReleaseEntity?.(prev);
          this.callbacks.onDriveChange?.(null);
        } else {
          const sel = this.entities.find((ent) => ent.instanceId === this.selectedId && ent.blueprint.physics.isDrivable);
          const candidate = sel ?? this.entities.find((ent) => ent.blueprint.physics.isDrivable);
          if (candidate) {
            this.callbacks.onClaimEntity?.(candidate.instanceId, 'drive');
            this.setDrivingEntity(candidate.instanceId);
            this.callbacks.onSelect(candidate.instanceId);
            this.callbacks.onDriveChange?.(candidate.instanceId);
          }
        }
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastPointer = { x: e.clientX, y: e.clientY };
    if (this.cameraMode === 'firstperson' || this.stereoVR) {
      this.isPointerLooking = true;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.isPointerLooking && (this.cameraMode === 'firstperson' || this.stereoVR)) {
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.fpYaw -= dx * 0.004;
      this.fpPitch = Math.max(-0.95, Math.min(0.95, this.fpPitch - dy * 0.004));
      this.lastPointer = { x: e.clientX, y: e.clientY };
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.isPointerLooking = false;
    if (this.appState !== 'playing' || this.isDraggingGizmo) return;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 6) return; // Dragged camera, not a click

    if (this.cameraMode === 'firstperson') {
      this.firePlayerPlasma();
      return;
    }

    // Raycast click-to-select entity
    const rect = this.renderer.domElement.getBoundingClientRect();
    _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_rayMouse, this.camera);

    const roots = Array.from(this.rigs.values()).map((r) => r.content);
    const hits = this.raycaster.intersectObjects(roots, true);
    if (hits.length > 0) {
      const id = hits[0].object.userData.instanceId as string | undefined;
      if (id) {
        this.selectEntity(id);
        this.callbacks.onSelect(id);
        return;
      }
    }
    this.selectEntity(null);
    this.callbacks.onSelect(null);
  };

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.camLeft.aspect = (w * 0.5) / h;
    this.camLeft.updateProjectionMatrix();
    this.camRight.aspect = (w * 0.5) / h;
    this.camRight.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(w, h);
    }
  }

  // ---- Public API invoked from React shell ----

  public setAppState(state: 'title' | 'playing' | 'paused' | 'gameover') {
    this.appState = state;
    if (state !== 'playing') {
      this.clearInputs();
    }
  }

  public setRules(rules: GameRules) {
    this.rules = { ...rules };
    this.applyAtmosphere();
  }

  public setMuted(muted: boolean) {
    this.audio.setMuted(muted);
  }

  public setStereoVR(enabled: boolean) {
    this.stereoVR = enabled;
    if (enabled && this.cameraMode === 'orbit') {
      this.cameraMode = 'firstperson';
    }
    this.handleResize();
  }

  public async tryNativeVR(): Promise<boolean> {
    const session = await enterNativeVR(this.renderer);
    return session !== null;
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    this.orbitControls.enabled = mode === 'orbit';
    if (mode !== 'orbit') {
      this.transformControls.detach();
    } else if (this.selectedId && this.gizmoEnabled) {
      const rig = this.rigs.get(this.selectedId);
      if (rig) this.transformControls.attach(rig.root);
    }
  }

  public setGizmoMode(mode: GizmoMode | null) {
    this.gizmoEnabled = mode !== null;
    if (!mode) {
      this.transformControls.detach();
      return;
    }
    this.transformControls.setMode(mode);
    if (this.selectedId && this.cameraMode === 'orbit') {
      const rig = this.rigs.get(this.selectedId);
      if (rig) this.transformControls.attach(rig.root);
    }
  }

  public setDrivingEntity(instanceId: string | null) {
    this.drivingId = instanceId;
    if (instanceId) {
      this.selectEntity(instanceId);
      this.setCameraMode('chase');
      const ent = this.entities.find((e) => e.instanceId === instanceId);
      if (ent) ent.state.statusLabel = 'Driving';
    } else if (this.cameraMode === 'chase') {
      this.setCameraMode('orbit');
    }
  }

  public selectEntity(instanceId: string | null) {
    if (this.selectedId && this.rigs.has(this.selectedId)) {
      this.rigs.get(this.selectedId)!.selectionBox.visible = false;
    }
    this.selectedId = instanceId;
    if (instanceId && this.rigs.has(instanceId)) {
      const rig = this.rigs.get(instanceId)!;
      rig.selectionBox.visible = true;
      if (this.gizmoEnabled && this.cameraMode === 'orbit') {
        this.transformControls.attach(rig.root);
      }
    } else {
      this.transformControls.detach();
    }
  }

  public syncEntities(nextEntities: WorldEntityInstance[]) {
    const incomingIds = new Set(nextEntities.map((e) => e.instanceId));
    // Remove deleted rigs
    for (const [id, rig] of this.rigs.entries()) {
      if (!incomingIds.has(id)) {
        if (this.selectedId === id) {
          this.transformControls.detach();
          this.selectedId = null;
        }
        if (this.drivingId === id) this.drivingId = null;
        this.scene.remove(rig.root);
        disposeEntityRig(rig);
        this.rigs.delete(id);
      }
    }
    // Add new or update existing references
    for (const inst of nextEntities) {
      if (!this.rigs.has(inst.instanceId)) {
        const rig = buildEntityRig(inst, this.maxAnisotropy, this.isSoftwareGl);
        this.scene.add(rig.root);
        this.rigs.set(inst.instanceId, rig);
      } else {
        const rig = this.rigs.get(inst.instanceId)!;
        rig.root.position.set(inst.position[0], inst.position[1], inst.position[2]);
        rig.root.rotation.set(inst.rotation[0], inst.rotation[1], inst.rotation[2]);
        rig.content.scale.setScalar(inst.scale);
      }
    }
    this.entities = nextEntities;
    this.bossDefeatedFired = false;
  }

  public frameEntity(instanceId: string, instant = false) {
    const ent = this.entities.find((e) => e.instanceId === instanceId);
    const rig = this.rigs.get(instanceId);
    if (!ent || !rig) return;
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig.content);
    if (!Number.isFinite(box.min.x)) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const radius = Math.max(1.8, Math.hypot(size.x, size.y, size.z) * 0.5);
    const dist = Math.max(5.8, Math.min(26, radius * 2.18));
    // Shift target slightly downward so hero sits cleanly in the upper-middle frame above the bottom dock
    const target = new THREE.Vector3(center.x, Math.max(0.6, center.y - Math.max(0.55, size.y * 0.24)), center.z);
    // Hero front-3/4 angle looking toward the object's front (+Z offset from camera position)
    const dir = new THREE.Vector3(0.52, 0.36, 0.82).normalize();
    const goalPos = target.clone().addScaledVector(dir, dist);
    if (this.isSoftwareGl || instant) {
      this.orbitControls.target.copy(target);
      this.camera.position.copy(goalPos);
      this.orbitControls.update();
      this.camGoalPos = null;
      this.camGoalTarget = null;
    } else {
      this.camGoalTarget = target;
      this.camGoalPos = goalPos;
    }
  }

  public addEntity(inst: WorldEntityInstance, focus = false) {
    if (this.rigs.has(inst.instanceId)) return; // Idempotent guard
    this.entities.push(inst);
    const rig = buildEntityRig(inst, this.maxAnisotropy, this.isSoftwareGl);
    this.scene.add(rig.root);
    this.rigs.set(inst.instanceId, rig);
    this.spawnBurst(inst.position[0], inst.position[1] + 1.2, inst.position[2], 8, '#F59E0B', 4.2);
    this.audio.playSpawnChime();
    this.trauma = Math.min(1, this.trauma + 0.08);
    if (focus) {
      this.selectEntity(inst.instanceId);
      this.frameEntity(inst.instanceId);
    }
  }

  public upgradeEntityBlueprint(instanceId: string, blueprint: EntityBlueprint) {
    const ent = this.entities.find((e) => e.instanceId === instanceId);
    if (!ent) return;
    ent.blueprint = blueprint;
    ent.blueprintId = blueprint.id;
    ent.state.maxHp = blueprint.maxHp;
    ent.state.hp = Math.min(ent.state.maxHp, ent.state.hp > 0 ? ent.state.hp : blueprint.maxHp);
    ent.scale = blueprint.scale;
    const oldRig = this.rigs.get(instanceId);
    const wasSelected = this.selectedId === instanceId;
    if (oldRig) {
      if (wasSelected) this.transformControls.detach();
      this.scene.remove(oldRig.root);
      disposeEntityRig(oldRig);
    }
    const nextRig = buildEntityRig(ent, this.maxAnisotropy, this.isSoftwareGl);
    this.scene.add(nextRig.root);
    this.rigs.set(instanceId, nextRig);
    if (wasSelected) {
      nextRig.selectionBox.visible = true;
      if (this.gizmoEnabled && this.cameraMode === 'orbit') {
        this.transformControls.attach(nextRig.root);
      }
    }
    this.spawnBurst(ent.position[0], ent.position[1] + 1.4, ent.position[2], 10, '#38BDF8', 4.8);
    this.audio.playSpawnChime();
    this.frameEntity(instanceId);
  }

  public updateStreamingEntity(
    instanceId: string,
    blueprint: EntityBlueprint,
    latestPartPos?: Vec3,
    isFinal = false
  ) {
    const ent = this.entities.find((e) => e.instanceId === instanceId);
    if (!ent) return;
    const prevMax = ent.state.maxHp;
    ent.blueprint = blueprint;
    ent.state.maxHp = blueprint.maxHp;
    if (prevMax <= 0 || ent.state.hp <= 0 || isFinal) {
      ent.state.hp = blueprint.maxHp;
    } else {
      ent.state.hp = Math.min(blueprint.maxHp, ent.state.hp);
    }
    ent.state.statusLabel = isFinal ? 'Ready' : `Building (${blueprint.parts.length})`;

    const wasSelected = this.selectedId === instanceId;
    const oldRig = this.rigs.get(instanceId);
    if (oldRig) {
      if (wasSelected) this.transformControls.detach();
      this.scene.remove(oldRig.root);
      disposeEntityRig(oldRig);
    }
    const nextRig = buildEntityRig(ent, this.maxAnisotropy, this.isSoftwareGl);
    this.scene.add(nextRig.root);
    this.rigs.set(instanceId, nextRig);
    if (wasSelected) {
      nextRig.selectionBox.visible = true;
      if (this.gizmoEnabled && this.cameraMode === 'orbit') {
        this.transformControls.attach(nextRig.root);
      }
    }
    if (latestPartPos && !isFinal) {
      const wx = ent.position[0] + latestPartPos[0] * ent.scale;
      const wy = ent.position[1] + Math.max(0.2, latestPartPos[1]) * ent.scale;
      const wz = ent.position[2] + latestPartPos[2] * ent.scale;
      this.spawnBurst(wx, wy, wz, 2, '#F59E0B', 2.6, 0.28, 0.34);
    }
    if (isFinal) {
      this.audio.playSpawnChime();
      this.frameEntity(instanceId);
    }
  }

  public applyRemotePatch(instanceId: string, patch: Record<string, unknown>) {
    if (this.isDraggingGizmo && this.selectedId === instanceId) return;
    const ent = this.entities.find((e) => e.instanceId === instanceId);
    if (!ent) return;
    if (patch.blueprint && typeof patch.blueprint === 'object') {
      this.upgradeEntityBlueprint(instanceId, patch.blueprint as EntityBlueprint);
    }
    if (Array.isArray(patch.position)) ent.position = patch.position as Vec3;
    if (Array.isArray(patch.rotation)) ent.rotation = patch.rotation as Vec3;
    if (typeof patch.scale === 'number') ent.scale = patch.scale;
    if (typeof patch.scriptCode === 'string') ent.scriptCode = patch.scriptCode;
    if (patch.state && typeof patch.state === 'object') {
      ent.state = { ...ent.state, ...(patch.state as Partial<WorldEntityInstance['state']>) };
    }
    const rig = this.rigs.get(instanceId);
    if (rig) {
      rig.root.position.set(ent.position[0], ent.position[1], ent.position[2]);
      rig.root.rotation.set(ent.rotation[0], ent.rotation[1], ent.rotation[2]);
      rig.content.scale.setScalar(ent.scale);
    }
  }

  public applyPhysicsSnapshot(entities: ReplicatedEntityState[]) {
    for (let i = 0; i < entities.length; i++) {
      const rep = entities[i];
      const prevSeq = this.lastSeqSeen.get(rep.id) ?? 0;
      if (rep.q < prevSeq && prevSeq - rep.q < 500) continue; // ignore stale out-of-order packets
      this.lastSeqSeen.set(rep.id, rep.q);
      this.remoteTargets.set(rep.id, rep);
    }
  }

  public applyClaimState(
    instanceId: string,
    claimedBy: string | null,
    claimKind: 'drag' | 'drive' | null,
    driverId: string | null
  ) {
    const ent = this.entities.find((e) => e.instanceId === instanceId);
    if (!ent) return;
    ent.claimedBy = claimedBy;
    ent.claimKind = claimKind;
    ent.driverId = driverId;
    if (claimKind === 'drive' && driverId) ent.state.statusLabel = 'Driving';
    else if (ent.state.statusLabel === 'Driving' && !driverId) ent.state.statusLabel = 'Parked';
  }

  public spawnReplicatedProjectile(proj: ProjectileState) {
    if (this.projMeshes.has(proj.id)) return;
    this.projectiles.push(proj);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(proj.fromEnemy ? 0.32 : 0.24, 10, 8),
      new THREE.MeshBasicMaterial({ color: proj.color || '#F59E0B' })
    );
    mesh.position.set(proj.x, proj.y, proj.z);
    this.scene.add(mesh);
    this.projMeshes.set(proj.id, mesh);
    this.audio.playLaser(proj.fromEnemy);
  }

  public applyProjectileHit(hit: ProjectileHitReport) {
    const ent = this.entities.find((e) => e.instanceId === hit.hitEntityId);
    if (ent) {
      ent.state.hp = hit.newHp;
      if (hit.killed) {
        ent.state.koTimer = 1.6;
        ent.state.active = false;
        ent.state.statusLabel = 'Destroyed';
      }
    }
    this.spawnBurst(
      hit.point[0],
      hit.point[1],
      hit.point[2],
      hit.killed ? 28 : 12,
      hit.killed ? '#FF4500' : '#F59E0B',
      hit.killed ? 11 : 6
    );
    if (hit.killed) {
      this.audio.playExplosion();
      this.trauma = Math.min(1, this.trauma + 0.4);
    } else {
      this.audio.playImpact(10);
      this.trauma = Math.min(1, this.trauma + 0.14);
    }
  }

  public removeEntity(instanceId: string) {
    const idx = this.entities.findIndex((e) => e.instanceId === instanceId);
    if (idx !== -1) this.entities.splice(idx, 1);
    this.remoteTargets.delete(instanceId);
    this.lastSeqSeen.delete(instanceId);
    const rig = this.rigs.get(instanceId);
    if (rig) {
      if (this.selectedId === instanceId) {
        this.transformControls.detach();
        this.selectedId = null;
      }
      if (this.drivingId === instanceId) this.drivingId = null;
      this.scene.remove(rig.root);
      disposeEntityRig(rig);
      this.rigs.delete(instanceId);
    }
  }

  public clearAllEntities() {
    this.transformControls.detach();
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
      disposeEntityRig(rig);
    }
    this.rigs.clear();
    this.entities = [];
    this.remoteTargets.clear();
    this.lastSeqSeen.clear();
    this.selectedId = null;
    this.drivingId = null;
    this.bossDefeatedFired = false;
  }

  public updatePeer(peer: PlayerState) {
    let entry = this.peers.get(peer.id);
    if (!entry) {
      const mesh = buildPeerAvatar(peer.color, this.isSoftwareGl);
      mesh.position.set(peer.position[0], peer.position[1], peer.position[2]);
      this.scene.add(mesh);
      entry = { state: peer, mesh, targetPos: new THREE.Vector3(...peer.position) };
      this.peers.set(peer.id, entry);
    } else {
      entry.state = {
        ...entry.state,
        ...peer,
        name: peer.name || entry.state.name,
        color: peer.color || entry.state.color,
      };
      entry.targetPos.set(peer.position[0], peer.position[1], peer.position[2]);
    }
  }

  public removePeer(id: string) {
    const entry = this.peers.get(id);
    if (entry) {
      this.scene.remove(entry.mesh);
      this.peers.delete(id);
    }
  }

  public triggerEntityAction(instanceId: string, action: string) {
    const ent = this.entities.find((e) => e.instanceId === instanceId);
    if (!ent) return;
    if (action === 'toggle_active') {
      ent.state.active = !ent.state.active;
      ent.state.statusLabel = ent.state.active ? 'Running' : 'Paused';
      this.runScriptForEntity(ent, 'interact', 0.016);
    } else if (action === 'launch') {
      if (!ent.blueprint.physics.isStatic) {
        ent.physics.vy += 12;
        ent.physics.vx += (Math.random() - 0.5) * 6;
        ent.physics.vz += (Math.random() - 0.5) * 6;
        this.spawnBurst(ent.position[0], ent.position[1] + 0.8, ent.position[2], 12, '#38BDF8', 6);
        this.audio.playImpact(8);
      }
    } else if (action === 'barrage') {
      this.fireBossBarrage(ent);
    } else if (action === 'run_script') {
      this.runScriptForEntity(ent, 'run', 0.016);
    }
    this.callbacks.onEntityMutated(ent);
  }

  public firePlayerPlasma() {
    this.audio.unlock();
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 0.2;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const origin = this.camera.position.clone().addScaledVector(dir, 1.4);
    const id = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const proj: ProjectileState = {
      id,
      ownerId: 'player',
      x: origin.x,
      y: origin.y - 0.2,
      z: origin.z,
      vx: dir.x * 46,
      vy: dir.y * 46,
      vz: dir.z * 46,
      damage: 42,
      color: '#F59E0B',
      life: 2.2,
      maxLife: 2.2,
      fromEnemy: false,
    };
    this.projectiles.push(proj);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#F59E0B' })
    );
    mesh.position.set(proj.x, proj.y, proj.z);
    this.scene.add(mesh);
    this.projMeshes.set(id, mesh);
    this.audio.playLaser(false);
    this.trauma = Math.min(1, this.trauma + 0.09);
    this.callbacks.onFireProjectile?.(
      [proj.x, proj.y, proj.z],
      [proj.vx, proj.vy, proj.vz],
      proj.damage,
      proj.color
    );
  }

  private fireBossBarrage(ent: WorldEntityInstance) {
    this.audio.playLaser(true);
    this.trauma = Math.min(1, this.trauma + 0.28);
    const target = this.drivingId
      ? this.entities.find((e) => e.instanceId === this.drivingId)?.position ?? [0, 1, 10]
      : [this.camera.position.x, 1.2, this.camera.position.z];
    for (let s = -1; s <= 1; s += 2) {
      const originX = ent.position[0] + Math.cos(ent.rotation[1]) * (s * 2.0);
      const originZ = ent.position[2] - Math.sin(ent.rotation[1]) * (s * 2.0);
      const originY = ent.position[1] + 5.2;
      const dx = target[0] - originX;
      const dy = target[1] - originY;
      const dz = target[2] - originZ;
      const len = Math.max(0.1, Math.hypot(dx, dy, dz));
      const id = `bproj_${Date.now()}_${s}_${Math.random().toString(36).slice(2, 5)}`;
      const proj: ProjectileState = {
        id,
        ownerId: ent.instanceId,
        x: originX,
        y: originY,
        z: originZ,
        vx: (dx / len) * 28,
        vy: (dy / len) * 28,
        vz: (dz / len) * 28,
        damage: 15,
        color: '#EF4444',
        life: 3.0,
        maxLife: 3.0,
        fromEnemy: true,
      };
      this.projectiles.push(proj);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#FF3B30' })
      );
      this.scene.add(mesh);
      this.projMeshes.set(id, mesh);
      this.spawnBurst(originX, originY, originZ, 8, '#EF4444', 5);
    }
  }

  public getEntitiesSnapshot(): WorldEntityInstance[] {
    return this.entities;
  }

  public resetCamera() {
    this.cameraMode = 'orbit';
    this.drivingId = null;
    this.orbitControls.enabled = true;
    this.camera.position.set(16, 11, 22);
    this.orbitControls.target.set(0, 2.2, -1);
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    hexColor: string,
    speed: number,
    maxLife = 0.48,
    maxScale = 0.65
  ) {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      const theta = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speed;
      slot.vx = Math.cos(theta) * spd;
      slot.vy = Math.random() * speed * 0.8 + 1.1;
      slot.vz = Math.sin(theta) * spd;
      slot.life = maxLife * (0.65 + Math.random() * 0.45);
      slot.maxLife = slot.life;
      slot.scale = maxScale * (0.55 + Math.random() * 0.55);
      slot.color.set(hexColor);
    }
  }

  private runScriptForEntity(ent: WorldEntityInstance, event: string, dt: number) {
    if (!ent.scriptCode?.trim()) return;
    const res = runForgeScript(ent.scriptCode, {
      time: this.elapsed,
      dt,
      pos: ent.position,
      rot: ent.rotation,
      vel: [ent.physics.vx, ent.physics.vy, ent.physics.vz],
      speed: ent.physics.speed,
      hp: ent.state.hp,
      active: ent.state.active,
      progress: ent.state.progress,
      state: ent.state.customVars,
      event,
    });
    if (res.error) {
      if (event !== 'tick') this.callbacks.onScriptLog(ent.instanceId, res.error, true);
      return;
    }
    const rig = this.rigs.get(ent.instanceId);
    for (const cmd of res.commands) {
      switch (cmd.kind) {
        case 'move':
          ent.position[0] += cmd.dx;
          ent.position[1] = Math.max(0, ent.position[1] + cmd.dy);
          ent.position[2] += cmd.dz;
          break;
        case 'rotate':
          ent.rotation[0] += cmd.rx;
          ent.rotation[1] += cmd.ry;
          ent.rotation[2] += cmd.rz;
          break;
        case 'setPos':
          ent.position = [cmd.x, Math.max(0, cmd.y), cmd.z];
          break;
        case 'setScale':
          ent.scale = cmd.s;
          break;
        case 'impulse':
          ent.physics.vx += cmd.vx;
          ent.physics.vy += cmd.vy;
          ent.physics.vz += cmd.vz;
          break;
        case 'setPartRot':
          if (rig && rig.roleMap[cmd.role]) {
            for (const part of rig.roleMap[cmd.role]) {
              part.rotation.set(cmd.rx, cmd.ry, cmd.rz);
            }
          }
          break;
        case 'spawnSpark':
          this.spawnBurst(ent.position[0], ent.position[1] + 1.5, ent.position[2], cmd.count, '#F59E0B', 6);
          break;
        case 'playTone':
          this.audio.playTone(cmd.freq, cmd.dur);
          break;
        case 'setStatus':
          ent.state.statusLabel = cmd.label;
          break;
        case 'log':
          this.callbacks.onScriptLog(ent.instanceId, cmd.message, false);
          break;
        case 'broadcast':
          this.callbacks.onScriptBroadcast(ent.instanceId, cmd.event, cmd.val);
          break;
      }
    }
  }

  private animateRigKinematics(ent: WorldEntityInstance, rig: BuiltEntityRig, dt: number) {
    const mode = ent.blueprint.animation.idleMode;
    const t = this.elapsed * (ent.blueprint.animation.speed || 1);
    const amp = ent.blueprint.animation.amplitude || 0.4;

    // 1. Driven / rolling vehicle wheels
    if (ent.blueprint.physics.isDrivable) {
      const steerWheels = rig.roleMap['steer_wheel'];
      if (steerWheels) {
        for (const w of steerWheels) {
          w.rotation.order = 'YXZ';
          w.rotation.y = ent.physics.steerAngle;
          w.rotation.x = ent.physics.wheelAngle;
          w.rotation.z = Math.PI / 2;
        }
      }
      const rearWheels = rig.roleMap['wheel'];
      if (rearWheels) {
        for (const w of rearWheels) {
          w.rotation.order = 'YXZ';
          w.rotation.x = ent.physics.wheelAngle;
          w.rotation.z = Math.PI / 2;
        }
      }
      if (ent.physics.drifting && ent.physics.speed > 5 && Math.random() < 0.72) {
        const backX = Math.sin(ent.rotation[1]);
        const backZ = Math.cos(ent.rotation[1]);
        this.spawnBurst(ent.position[0] + backX * 1.4, ent.position[1] + 0.25, ent.position[2] + backZ * 1.4, 2, '#D8DCE3', 2.8);
      }
      // Live exhaust boost flame bursts when holding Shift + W
      if (
        ent.instanceId === this.drivingId &&
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
        (this.keys.has('KeyW') || this.keys.has('ArrowUp')) &&
        ent.physics.boost > 2
      ) {
        const backX = Math.sin(ent.rotation[1]);
        const backZ = Math.cos(ent.rotation[1]);
        this.spawnBurst(
          ent.position[0] + backX * 2.15 + (Math.random() - 0.5) * 0.65,
          ent.position[1] + 0.48,
          ent.position[2] + backZ * 2.15 + (Math.random() - 0.5) * 0.65,
          2,
          Math.random() > 0.4 ? '#FF7B24' : '#38BDF8',
          4.2
        );
      }
    }

    // 2. Working 3-Axis CNC Milling Machine live G-Code toolpath!
    if (mode === 'cnc_cut' && ent.state.active) {
      ent.state.progress = (ent.state.progress + dt * 9) % 100;
      const gx = Math.sin(t * 1.15) * amp * 1.05;
      const gy = Math.cos(t * 2.3) * 0.36;
      const gz = Math.sin(t * 0.7) * 0.14;
      for (const obj of rig.roleMap['gantry_x'] ?? []) {
        const bp = rig.basePositions.get(obj)!;
        obj.position.x = bp.x + gx;
      }
      for (const obj of rig.roleMap['gantry_y'] ?? []) {
        const bp = rig.basePositions.get(obj)!;
        obj.position.z = bp.z + gy;
      }
      for (const obj of rig.roleMap['spindle_z'] ?? []) {
        const bp = rig.basePositions.get(obj)!;
        obj.position.x = bp.x + gx;
        obj.position.y = bp.y + gz;
        obj.rotation.y += dt * 24;
      }
      for (const obj of rig.roleMap['workpiece'] ?? []) {
        const bp = rig.basePositions.get(obj)!;
        obj.position.z = bp.z + gy;
        const cutScale = 1 - (ent.state.progress / 100) * 0.42;
        obj.scale.y = Math.max(0.5, cutScale);
      }
      if (Math.random() < 0.22) {
        this.spawnBurst(
          ent.position[0] + gx * ent.scale,
          ent.position[1] + 2.0 * ent.scale,
          ent.position[2] + gy * ent.scale,
          1,
          '#FCD34D',
          3.2
        );
      }
      for (const obj of rig.roleMap['beacon'] ?? []) {
        const m = obj as THREE.Mesh;
        if (m.material instanceof THREE.MeshStandardMaterial) {
          m.material.emissive.set('#F59E0B');
          m.material.emissiveIntensity = 0.6 + Math.sin(t * 5) * 0.5;
        }
      }
    }

    // 3. ARC Raiders Queen / Hexapod Spider-Mech articulation!
    if (mode === 'stalk' && ent.state.active && ent.state.koTimer <= 0) {
      const legRoles = ['leg_fl', 'leg_fr', 'leg_ml', 'leg_mr', 'leg_bl', 'leg_br'];
      legRoles.forEach((lr, idx) => {
        const phase = t * 2.1 + idx * 1.05;
        for (const obj of rig.roleMap[lr] ?? []) {
          const br = rig.baseRotations.get(obj)!;
          obj.rotation.x = br.x + Math.sin(phase) * 0.16;
        }
      });
      for (const eye of rig.roleMap['eye_scan'] ?? []) {
        const bp = rig.basePositions.get(eye)!;
        eye.position.x = bp.x + Math.sin(t * 2.6) * 0.68;
      }
      for (const jaw of rig.roleMap['jaw'] ?? []) {
        const br = rig.baseRotations.get(jaw)!;
        jaw.rotation.x = br.x + Math.sin(t * 3.1) * 0.16;
      }
      for (const radar of rig.roleMap['radar'] ?? []) {
        radar.rotation.y += dt * 1.6;
      }
      for (const turret of rig.roleMap['turret_yaw'] ?? []) {
        turret.rotation.y = Math.sin(t * 0.9) * 0.45;
      }
      rig.content.position.y = Math.abs(Math.sin(t * 2.1)) * 0.18;

      // Subtle arena patrol arc
      if (this.appState === 'playing' && !this.drivingId) {
        ent.rotation[1] += Math.sin(t * 0.3) * dt * 0.22;
      }
    }

    // 4. Generic rotors, hover, bob, spin, radar, sway
    for (const r of rig.roleMap['rotor'] ?? []) {
      if (mode === 'spin') r.rotation.z += dt * (ent.state.active ? 2.1 * amp : 0.2);
      else r.rotation.y += dt * (ent.state.active ? 18 : 0);
    }
    if (mode === 'hover' && ent.state.active) {
      rig.content.position.y = Math.sin(t * 1.8) * amp + 0.45;
    } else if (mode === 'bob' && ent.state.active) {
      rig.content.position.y = Math.sin(t * 1.5) * amp;
    } else if (mode === 'spin' && !rig.roleMap['rotor']?.length && ent.state.active) {
      rig.content.rotation.y += dt * amp;
    } else if (mode === 'sway' && ent.state.active) {
      for (const f of rig.roleMap['wing_r'] ?? []) {
        const br = rig.baseRotations.get(f)!;
        f.rotation.y = br.y + Math.sin(t * 1.8) * amp;
      }
    }

    // 5. Living thruster pulse & gentle creature wing breathing
    for (const th of rig.roleMap['thruster'] ?? []) {
      const mesh = th as THREE.Mesh;
      if (mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.emissiveIntensity > 0.1) {
        mesh.material.emissiveIntensity = 1.4 + Math.sin(t * 14) * 0.35;
      }
    }
    if (ent.blueprint.category === 'creature' && ent.state.active && ent.state.koTimer <= 0) {
      const flap = Math.sin(t * 1.9) * 0.08;
      for (const wl of rig.roleMap['wing_l'] ?? []) {
        const br = rig.baseRotations.get(wl)!;
        wl.rotation.z = br.z + flap;
      }
      for (const wr of rig.roleMap['wing_r'] ?? []) {
        const br = rig.baseRotations.get(wr)!;
        wr.rotation.z = br.z - flap;
      }
    }
  }

  private updateParticles(dt: number) {
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      const s = p.scale * (p.life / p.maxLife);
      _pos.set(p.x, p.y, p.z);
      _quat.identity();
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    this.frameCount++;
    if (now - this.lastFpsSample > 500) {
      this.currentFps = Math.round((this.frameCount * 1000) / (now - this.lastFpsSample));
      this.frameCount = 0;
      this.lastFpsSample = now;
    }

    if (this.fireCooldown > 0) this.fireCooldown -= rawDt;
    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - rawDt * 2.2);

    const activeSim = this.appState !== 'paused';
    let simDt = activeSim ? rawDt : 0;
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - rawDt);
      simDt = 0;
    }

    if (activeSim) {
      this.elapsed += simDt;
      this.skyMat.uniforms.uTime.value = this.elapsed;
    }

    const input: InputControls = {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      jumpOrBrake: this.keys.has('Space'),
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };

    // Physics step
    if (simDt > 0) {
      const collisions = stepWorldPhysics(
        this.entities,
        this.rules,
        simDt,
        this.appState === 'playing' ? this.drivingId : null,
        input
      );
      for (const c of collisions) {
        if (c.impactSpeed > 4) {
          this.audio.playImpact(c.impactSpeed);
          this.spawnBurst(c.point[0], c.point[1] + 0.3, c.point[2], Math.min(10, Math.round(c.impactSpeed)), '#CBD5E1', 4.5);
          this.trauma = Math.min(1, this.trauma + Math.min(0.3, c.impactSpeed * 0.014));
          const ea = this.entities.find((e) => e.instanceId === c.entityA);
          if (ea) this.runScriptForEntity(ea, 'collide', simDt);
        }
      }

      // Projectiles & hits
      const hits = stepProjectiles(this.projectiles, this.entities, simDt);
      const aliveProj = new Set(this.projectiles.map((p) => p.id));
      for (const [id, mesh] of this.projMeshes.entries()) {
        if (!aliveProj.has(id)) {
          this.scene.remove(mesh);
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
          this.projMeshes.delete(id);
        } else {
          const p = this.projectiles.find((pr) => pr.id === id);
          if (p) mesh.position.set(p.x, p.y, p.z);
        }
      }
      for (const h of hits) {
        this.spawnBurst(h.point[0], h.point[1], h.point[2], h.killed ? 28 : 12, h.killed ? '#FF4500' : '#F59E0B', h.killed ? 11 : 6);
        this.hitstop = h.killed ? 0.065 : 0.025;
        this.trauma = Math.min(1, this.trauma + (h.killed ? 0.45 : 0.16));
        if (h.killed) {
          this.audio.playExplosion();
          this.score += 100;
        } else {
          this.audio.playImpact(10);
          this.score += 10;
        }
      }

      // Throttled ForgeScript tick loop (20Hz)
      this.scriptAccum += simDt;
      if (this.scriptAccum >= 0.05) {
        const sDt = this.scriptAccum;
        this.scriptAccum = 0;
        for (const ent of this.entities) {
          if (ent.state.active && ent.state.koTimer <= 0) {
            this.runScriptForEntity(ent, 'tick', sDt);
          }
        }
      }
    }

    // Sync Three.js rigs, reconcile server-authoritative physics snapshots & animate kinematics
    let cncActive = 0;
    let drivenSpeed = 0;
    let drivenBoost = false;
    let boss: WorldEntityInstance | null = null;
    for (const ent of this.entities) {
      const target = this.remoteTargets.get(ent.instanceId);
      if (target) {
        reconcileEntityPose(ent, target, rawDt, {
          isLocallyDriven: ent.instanceId === this.drivingId,
          isLocallyDragged: this.isDraggingGizmo && this.draggedEntityId === ent.instanceId,
        });
      }

      if (ent.blueprint.id === 'cnc' && ent.state.active) cncActive++;
      if (ent.instanceId === this.drivingId) {
        drivenSpeed = ent.physics.speed;
        drivenBoost = input.boost && input.forward;
      }
      if (ent.blueprint.category === 'creature') boss = ent;

      const rig = this.rigs.get(ent.instanceId);
      if (rig) {
        if (!this.isDraggingGizmo || this.selectedId !== ent.instanceId) {
          rig.root.position.set(ent.position[0], ent.position[1], ent.position[2]);
          rig.root.rotation.set(ent.rotation[0], ent.rotation[1], ent.rotation[2]);
          rig.content.scale.setScalar(ent.scale);
        }
        rig.shadowDisc.position.y = Math.max(0.02, -ent.position[1] + 0.02);
        this.animateRigKinematics(ent, rig, simDt);
      }
    }

    // Check Victory condition (boss defeated or score target reached)
    if (this.appState === 'playing' && !this.bossDefeatedFired) {
      if (this.rules.winCondition === 'destroy_boss' && boss && boss.state.hp <= 0) {
        this.bossDefeatedFired = true;
        this.callbacks.onVictory(this.score + 500, `${boss.blueprint.name} defeated`);
      } else if (this.rules.winCondition === 'score_target' && this.score >= this.rules.winTarget) {
        this.bossDefeatedFired = true;
        this.callbacks.onVictory(this.score, `Target score reached`);
      }
    }

    // Smooth peer avatars
    for (const peer of this.peers.values()) {
      peer.mesh.position.lerp(peer.targetPos, Math.min(1, rawDt * 10));
      peer.mesh.rotation.y = peer.state.rotationY;
    }

    this.updateParticles(rawDt);
    if (this.dustPoints) {
      this.dustPoints.rotation.y += rawDt * 0.015;
    }
    this.audio.updateContinuous(drivenSpeed, drivenBoost, cncActive, this.appState !== 'playing');

    // Camera choreography
    const shakeAmp = this.trauma * this.trauma * 0.4;
    const shakeX = (Math.random() - 0.5) * shakeAmp;
    const shakeY = (Math.random() - 0.5) * shakeAmp;

    if (this.appState === 'title') {
      // Sweeping live world tour framing CNC Machine, Apex GT Sports Car, and ARC Raiders Queen!
      const orbitA = this.elapsed * 0.14 + 0.18;
      this.camera.position.set(Math.sin(orbitA) * 24, 9.2 + Math.sin(this.elapsed * 0.35) * 0.8, Math.cos(orbitA) * 23);
      this.camera.lookAt(0, 2.8, -1.8);
    } else if (this.cameraMode === 'chase' && this.drivingId) {
      const car = this.entities.find((e) => e.instanceId === this.drivingId);
      if (car) {
        const backX = Math.sin(car.rotation[1]);
        const backZ = Math.cos(car.rotation[1]);
        const boostPull = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) ? 1.4 : 0;
        const speedLag = Math.min(2.2, car.physics.speed * 0.045) + boostPull;
        _desiredCam.set(car.position[0] + backX * (8.6 + speedLag), car.position[1] + 3.65, car.position[2] + backZ * (8.6 + speedLag));
        this.camera.position.lerp(_desiredCam, 1 - Math.exp(-8.5 * rawDt));
        _camTarget.set(car.position[0] - backX * 3.8, car.position[1] + 1.35, car.position[2] - backZ * 3.8);
        this.camera.lookAt(_camTarget);
        const targetFov = 54 + Math.min(20, car.physics.speed * 0.52) + (boostPull > 0 ? 5 : 0);
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, rawDt * 7));
        this.camera.updateProjectionMatrix();
      }
    } else if (this.cameraMode === 'firstperson') {
      const moveSpeed = (input.boost ? 20 : 11) * rawDt;
      const fwdX = -Math.sin(this.fpYaw);
      const fwdZ = -Math.cos(this.fpYaw);
      const rgtX = Math.cos(this.fpYaw);
      const rgtZ = -Math.sin(this.fpYaw);
      if (input.forward) { this.fpPos.x += fwdX * moveSpeed; this.fpPos.z += fwdZ * moveSpeed; }
      if (input.backward) { this.fpPos.x -= fwdX * moveSpeed; this.fpPos.z -= fwdZ * moveSpeed; }
      if (input.right) { this.fpPos.x += rgtX * moveSpeed; this.fpPos.z += rgtZ * moveSpeed; }
      if (input.left) { this.fpPos.x -= rgtX * moveSpeed; this.fpPos.z -= rgtZ * moveSpeed; }
      this.fpPos.x = Math.max(-44, Math.min(44, this.fpPos.x));
      this.fpPos.z = Math.max(-44, Math.min(44, this.fpPos.z));
      this.camera.position.set(this.fpPos.x + shakeX, this.fpPos.y + shakeY, this.fpPos.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.fpYaw;
      this.camera.rotation.x = this.fpPitch;
    } else {
      if (this.camGoalPos && this.camGoalTarget) {
        const k = 1 - Math.exp(-5.5 * rawDt);
        this.camera.position.lerp(this.camGoalPos, k);
        this.orbitControls.target.lerp(this.camGoalTarget, k);
        if (this.camera.position.distanceTo(this.camGoalPos) < 0.08 && this.orbitControls.target.distanceTo(this.camGoalTarget) < 0.08) {
          this.camGoalPos = null;
          this.camGoalTarget = null;
        }
      }
      this.orbitControls.update();
      if (this.camera.fov !== 50) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 50, Math.min(1, rawDt * 6));
        this.camera.updateProjectionMatrix();
      }
    }

    if (shakeAmp > 0.005 && this.cameraMode !== 'firstperson') {
      this.camera.position.x += shakeX;
      this.camera.position.y += shakeY;
    }

    // Render frame (Mono or Stereo Dual-Eye VR Preview!)
    if (this.stereoVR) {
      const w = this.renderer.domElement.clientWidth;
      const h = this.renderer.domElement.clientHeight;
      const eyeOffset = 0.09;
      const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      this.renderer.setScissorTest(true);

      this.camLeft.quaternion.copy(this.camera.quaternion);
      this.camLeft.position.copy(this.camera.position).addScaledVector(rightVec, -eyeOffset);
      this.renderer.setViewport(0, 0, w * 0.5, h);
      this.renderer.setScissor(0, 0, w * 0.5, h);
      this.renderer.render(this.scene, this.camLeft);

      this.camRight.quaternion.copy(this.camera.quaternion);
      this.camRight.position.copy(this.camera.position).addScaledVector(rightVec, eyeOffset);
      this.renderer.setViewport(w * 0.5, 0, w * 0.5, h);
      this.renderer.setScissor(w * 0.5, 0, w * 0.5, h);
      this.renderer.render(this.scene, this.camRight);

      this.renderer.setScissorTest(false);
    } else if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Stream live vehicle input to authoritative server at ~25Hz while driving
    if (this.appState === 'playing' && this.drivingId && now - this.lastVehicleInputEmitAt > 40) {
      this.lastVehicleInputEmitAt = now;
      this.vehicleInputSeq += 1;
      this.callbacks.onVehicleInput?.(this.drivingId, {
        ...input,
        seq: this.vehicleInputSeq,
      });
    }

    // Emit player movement to multiplayer room at ~10Hz
    if (this.appState === 'playing' && now - this.lastPeerEmitAt > 120) {
      this.lastPeerEmitAt = now;
      if (this.drivingId) {
        const car = this.entities.find((e) => e.instanceId === this.drivingId);
        if (car) {
          this.callbacks.onPlayerMove(car.position, car.rotation[1], this.drivingId);
        }
      } else {
        this.callbacks.onPlayerMove([this.fpPos.x, 0, this.fpPos.z], this.fpYaw, null);
      }
    }

    // Throttled telemetry snapshot for React HUD (~8Hz)
    if (now - this.lastTelemetryAt > 130) {
      this.lastTelemetryAt = now;
      const sel = this.entities.find((e) => e.instanceId === this.selectedId) ?? null;
      const driven = this.entities.find((e) => e.instanceId === this.drivingId) ?? null;
      const w = this.renderer.domElement.clientWidth || 1;
      const h = this.renderer.domElement.clientHeight || 1;

      const peerLabels: TelemetrySnapshot['peerLabels'] = [];
      for (const [pid, p] of this.peers.entries()) {
        _projVec.set(p.mesh.position.x, p.mesh.position.y + 2.35, p.mesh.position.z);
        _projVec.project(this.camera);
        const visible = _projVec.z >= -1 && _projVec.z <= 1;
        peerLabels.push({
          id: pid,
          name: p.state.name,
          color: p.state.color,
          x: ((_projVec.x + 1) * 0.5) * w,
          y: ((-_projVec.y + 1) * 0.5) * h,
          visible,
        });
      }

      this.callbacks.onTelemetry({
        speedKmh: Math.round((driven?.physics.speed ?? 0) * 3.6),
        boost: Math.round(driven?.physics.boost ?? 100),
        drifting: Boolean(driven?.physics.drifting),
        entityCount: this.entities.length,
        selectedId: sel?.instanceId ?? null,
        selectedName: sel?.blueprint.name ?? null,
        selectedHp: Math.round(sel?.state.hp ?? 0),
        selectedMaxHp: Math.round(sel?.state.maxHp ?? 0),
        selectedStatus: sel?.state.statusLabel ?? '',
        selectedProgress: Math.round(sel?.state.progress ?? 0),
        bossHp: Math.round(boss?.state.hp ?? 0),
        bossMaxHp: Math.round(boss?.state.maxHp ?? 0),
        bossName: boss?.blueprint.name ?? null,
        score: this.score,
        fpPos: [this.fpPos.x, this.fpPos.y, this.fpPos.z],
        fps: this.currentFps,
        peerLabels,
      });
    }

    // Pace loop properly on Software WebGL to avoid stalling browser screenshots/snapshots
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearInputs);
    document.removeEventListener('visibilitychange', this.clearInputs);
    this.resizeObserver.disconnect();
    this.audio.dispose();
    for (const rig of this.rigs.values()) {
      disposeEntityRig(rig);
    }
    this.rigs.clear();
    if (this.envRenderTarget) this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
