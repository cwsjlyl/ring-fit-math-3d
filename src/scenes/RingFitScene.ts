import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LoadedAssets } from '../core/Preloader';
import { ObjectPool } from '../core/ObjectPool';
import type { ArmPoseSnapshot, LaneIndex, PostureState } from '../controllers/PoseController';
import type { MathQuestion } from '../logic/MathQuizManager';
import type { WorldThemeId } from '../logic/ProgressionManager';
import { JuiceManager } from '../effects/JuiceManager';
import { PlayerAvatar } from './PlayerAvatar';
import { createProceduralTextures, type ProceduralTextureBundle } from './ProceduralTextures';
import {
  createFloweringBushGeometry,
  createHorizonMountainRingGeometry,
  createJaggedBoulderGeometry,
  createMergedStylizedTreeGeometry,
  createMergedWatchtowerGeometry,
  createMultiBladeGrassTuftGeometry,
  createPuffyCanopyGeometry,
  createShadedCloudPuffGeometry,
  createWildflowerClumpGeometry,
} from './EnvironmentProps';
import {
  createAuroraRibbonMesh,
  createCollectibleStarGeometry,
  createCwsjSchoolFinishLandmark,
  createFrozenIceArchGeometry,
  createGalaxyCometMesh,
  createGalaxyPortalVistaGroup,
  createGlacierBridgeAndFloesGeometry,
  createGlacierCrystalAndLanternGeometry,
  createGlacierWaterfallAndCaveGroup,
  createHexBasaltColumnsGeometry,
  createRingedPlanetVistaGeometry,
  createSnowPineTreeGeometry,
  createSpiralGalaxyVistaMesh,
  createStarPillarAndFloraGeometry,
  createTwinklingStarfieldPoints,
  createVolcanicPropsGeometry,
  createVolcanoArchAndScaffoldGeometry,
  createVolcanoCraterVistaGeometry,
  createVolcanoLavaWaterfallGroup,
} from './BiomeBuilders';

export const LANE_X: readonly [number, number, number] = [-2.5, 0, 2.5];

export type GraphicsQuality = 'high' | 'balanced' | 'school';

export interface RenderStats {
  calls: number;
  triangles: number;
  geometries: number;
  quality: GraphicsQuality;
}

interface ObstacleItem {
  group: THREE.Group;
  kind: 'hurdle' | 'overhead';
  lane: LaneIndex;
  z: number;
  active: boolean;
  hit: boolean;
}

interface CoinData {
  active: boolean;
  lane: LaneIndex;
  x: number;
  y: number;
  z: number;
  spinOffset: number;
}

interface GatePanel {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
}

interface ActiveQuizGate {
  group: THREE.Group;
  question: MathQuestion;
  z: number;
  resolved: boolean;
  panel: GatePanel;
  curtainTime: { value: number };
}

interface ScenerySlot {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
}

interface CloudPuffSlot {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

interface TrackMonsterItem {
  group: THREE.Group;
  targetRing: THREE.Mesh;
  lane: LaneIndex;
  z: number;
  active: boolean;
  defeated: boolean;
  bumped: boolean;
  flyVel: THREE.Vector3;
  phase: number;
}

interface SideMonsterItem {
  group: THREE.Group;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeCtx: CanvasRenderingContext2D;
  badgeTex: THREE.CanvasTexture;
  side: 'left' | 'right';
  z: number;
  active: boolean;
  defeated: boolean;
  missed: boolean;
  flyVel: THREE.Vector3;
  phase: number;
}

interface SpringPadItem {
  group: THREE.Group;
  lane: LaneIndex;
  z: number;
  active: boolean;
  triggered: boolean;
}

interface SkyRingItem {
  group: THREE.Group;
  lane: LaneIndex;
  y: number;
  z: number;
  active: boolean;
  collected: boolean;
}

export interface SceneCallbacks {
  onCoinCollected: (pos: THREE.Vector3) => void;
  onObstacleHit: (kind: 'hurdle' | 'overhead', pos: THREE.Vector3) => void;
  onMonsterDefeated: (method: 'jump' | 'sprint' | 'blast', pos: THREE.Vector3) => void;
  onMonsterBumped: (pos: THREE.Vector3) => void;
  onSideMonsterDefeated: (side: 'left' | 'right', pos: THREE.Vector3) => void;
  onSideMonsterHit: (side: 'left' | 'right', pos: THREE.Vector3) => void;
  onSideMonsterMissed: (side: 'left' | 'right') => void;
  onSpringLaunched: (pos: THREE.Vector3) => void;
  onSkyRingCollected: (pos: THREE.Vector3) => void;
  onRiskLaneSpawned: (lane: LaneIndex) => void;
  onGateEntered: (question: MathQuestion, chosenLane: LaneIndex, pos: THREE.Vector3) => void;
  onQuizGateSpawned: (question: MathQuestion) => void;
  onPreQuizClearNotice: () => void;
  onRequestNextQuestion: (isBossUltimate: boolean) => MathQuestion;
  onBossDefeated: (pos: THREE.Vector3) => void;
  onSchoolReached: () => void;
}

const TRACK_LENGTH = 176;
const COIN_POOL_SIZE = 72;
const GRASS_MAX_COUNT = 3600;
const WILDFLOWER_MAX_COUNT = 520;
const BUSH_COUNT = 64;
const BOULDER_COUNT = 26;
const CLOUD_PUFF_COUNT = 48;

const WORLD_PALETTES: Record<
  WorldThemeId,
  {
    skyTop: number;
    skyMid: number;
    skyHorizon: number;
    fog: number;
    fogDensity: number;
    hemiSky: number;
    hemiGround: number;
    sun: number;
    curbTint: number;
    riverDeep: number;
    riverMid: number;
    riverFoam: number;
    monsterTint: number;
    bossTint: number;
  }
> = {
  canyon: {
    skyTop: 0x1589c9,
    skyMid: 0x6fd4ff,
    skyHorizon: 0xfff3d1,
    fog: 0xc4e5ff,
    fogDensity: 0.0068,
    hemiSky: 0x9ce2ff,
    hemiGround: 0x3f8f47,
    sun: 0xfff1cc,
    curbTint: 0xffffff,
    riverDeep: 0x0284c7,
    riverMid: 0x22d3ee,
    riverFoam: 0xf0f9ff,
    monsterTint: 0xffffff,
    bossTint: 0xffffff,
  },
  glacier: {
    skyTop: 0x1a56db,
    skyMid: 0x7dd3fc,
    skyHorizon: 0xf0faff,
    fog: 0xd8f0ff,
    fogDensity: 0.0066,
    hemiSky: 0xa5e4ff,
    hemiGround: 0xbae6fd,
    sun: 0xfffaf0,
    curbTint: 0xbbe8ff,
    riverDeep: 0x0ea5e9,
    riverMid: 0x67e8f9,
    riverFoam: 0xffffff,
    monsterTint: 0x7dd3fc,
    bossTint: 0xbae6fd,
  },
  volcano: {
    skyTop: 0x3b1d5e,
    skyMid: 0xf97316,
    skyHorizon: 0xfde047,
    fog: 0xfba97c,
    fogDensity: 0.007,
    hemiSky: 0xc04678,
    hemiGround: 0xff7b29,
    sun: 0xffd59e,
    curbTint: 0x9b5a4e,
    riverDeep: 0xdc2626,
    riverMid: 0xff7b00,
    riverFoam: 0xfff59d,
    monsterTint: 0xffa94d,
    bossTint: 0xff8a65,
  },
  galaxy: {
    skyTop: 0x0b0f2c,
    skyMid: 0x3b1d82,
    skyHorizon: 0x22d3ee,
    fog: 0x4c36a8,
    fogDensity: 0.0068,
    hemiSky: 0x818cf8,
    hemiGround: 0x22d3ee,
    sun: 0xe0e7ff,
    curbTint: 0x818cf8,
    riverDeep: 0x4f46e5,
    riverMid: 0x38bdf8,
    riverFoam: 0xf0abfc,
    monsterTint: 0xa5f3fc,
    bossTint: 0xd8b4fe,
  },
};

function mergeColoredGeos(
  items: Array<{
    geo: THREE.BufferGeometry;
    color: number;
    pos?: [number, number, number];
    rot?: [number, number, number];
    scale?: [number, number, number];
  }>,
): THREE.BufferGeometry {
  const ready: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();

  for (const it of items) {
    const g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
    it.geo.dispose();
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.tangent) g.deleteAttribute('tangent');
    if (!g.attributes.normal) g.computeVertexNormals();

    pos.set(...(it.pos ?? [0, 0, 0]));
    euler.set(...(it.rot ?? [0, 0, 0]));
    quat.setFromEuler(euler);
    scl.set(...(it.scale ?? [1, 1, 1]));
    mat4.compose(pos, quat, scl);
    g.applyMatrix4(mat4);

    col.setHex(it.color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    ready.push(g);
  }
  const merged = mergeGeometries(ready, false);
  for (const r of ready) r.dispose();
  if (!merged) throw new Error('mergeColoredGeos failed');
  return merged;
}

/**
 * Extracts and consolidates any loaded CC0 .glb model into a SINGLE BufferGeometry + Material
 * so dozens of copies render in 1 Draw Call via THREE.InstancedMesh!
 */
function buildInstancedGltfAsset(
  gltf: GLTF | undefined,
  count: number,
  targetHeight: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.InstancedMesh | null {
  if (!gltf) return null;
  gltf.scene.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      meshes.push(m);
    }
  });
  if (meshes.length === 0) return null;

  // Check if all primitives use the same textured material (e.g. Kenney crate.glb, chest.glb, ruins_arch.glb)
  const firstMat = (Array.isArray(meshes[0].material) ? meshes[0].material[0] : meshes[0].material) as THREE.MeshStandardMaterial | undefined;
  const hasTextureMap = Boolean(firstMat && firstMat.map);

  const parts: THREE.BufferGeometry[] = [];
  const tempCol = new THREE.Color();

  for (const m of meshes) {
    const srcGeo = m.geometry;
    const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    g.applyMatrix4(m.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.attributes.tangent) g.deleteAttribute('tangent');

    if (hasTextureMap) {
      if (g.attributes.color) g.deleteAttribute('color');
      // Keep position, normal, uv only for clean merge
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
          g.deleteAttribute(attr);
        }
      }
      if (!g.attributes.uv) {
        const uvArr = new Float32Array(g.attributes.position.count * 2);
        g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      }
    } else {
      // Untextured multi-material GLB (e.g. tree_detailed, statue_ring, tent_camp): bake material color into vertex colors!
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal') {
          g.deleteAttribute(attr);
        }
      }
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined;
      if (mat && mat.color) {
        tempCol.copy(mat.color);
      } else {
        tempCol.setHex(0xffffff);
      }
      const vCount = g.attributes.position.count;
      const colArr = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        colArr[i * 3] = tempCol.r;
        colArr[i * 3 + 1] = tempCol.g;
        colArr[i * 3 + 2] = tempCol.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    }
    parts.push(g);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return null;

  // Normalize so base rests at y = 0, centered horizontally, and scaled to targetHeight
  merged.computeBoundingBox();
  const box = merged.boundingBox!;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const scale = size.y > 0.001 ? targetHeight / size.y : 1;
  merged.translate(-center.x, -box.min.y, -center.z);
  merged.scale(scale, scale, scale);
  merged.computeBoundingSphere();

  disposables.push(merged);

  let mat: THREE.Material;
  if (hasTextureMap && firstMat) {
    const cloned = firstMat.clone();
    cloned.roughness = Math.max(0.55, cloned.roughness ?? 0.78);
    mat = cloned;
  } else {
    mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.04,
    });
  }
  disposables.push(mat);

  const inst = new THREE.InstancedMesh(merged, mat, count);
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.frustumCulled = false;
  return inst;
}

function createGlowSpriteTexture(innerRgba: string, midRgba: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.4, midRgba);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class RingFitScene {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly juice: JuiceManager;
  public readonly player: PlayerAvatar;

  private readonly container: HTMLElement;
  private readonly callbacks: SceneCallbacks;
  private readonly textures: ProceduralTextureBundle;
  private readonly baseCamPos = new THREE.Vector3(0, 4.35, 7.55);
  private readonly camLookAt = new THREE.Vector3(0, 1.48, -14);

  private qualityPreset: GraphicsQuality = 'high';

  // World theme dynamic handles (Canyon / Glacier / Volcano / Galaxy)
  private readonly skyUniforms = {
    uTopColor: { value: new THREE.Color(0x168aad) },
    uMidColor: { value: new THREE.Color(0x73d4ff) },
    uHorizonColor: { value: new THREE.Color(0xfff1cc) },
  };
  private readonly riverUniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(0x0284c7) },
    uTurquoise: { value: new THREE.Color(0x22d3ee) },
    uFoam: { value: new THREE.Color(0xf0f9ff) },
  };
  private readonly grassUniforms = {
    uTime: { value: 0 },
    uScrollZ: { value: 0 },
    uTrackLen: { value: TRACK_LENGTH },
    uBaseColor: { value: new THREE.Color(0x14833b) },
    uTipColor: { value: new THREE.Color(0xc8f666) },
    uFogColor: { value: new THREE.Color(0xc4e5ff) },
    uFogDensity: { value: 0.0068 },
  };

  private currentWorld: WorldThemeId = 'canyon';
  private meadowMat!: THREE.MeshStandardMaterial;
  private roadMat!: THREE.MeshStandardMaterial;
  private curbMat!: THREE.MeshStandardMaterial;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private sunTarget = new THREE.Object3D();

  // 4 Distinct Biome Scene Groups (instant 0-reload swapping, only active biome draws!)
  private readonly biomeGroups: Record<WorldThemeId, THREE.Group> = {
    canyon: new THREE.Group(),
    glacier: new THREE.Group(),
    volcano: new THREE.Group(),
    galaxy: new THREE.Group(),
  };
  private readonly biomeScrollingLayers: Record<
    WorldThemeId,
    Array<{ mesh: THREE.InstancedMesh; slots: ScenerySlot[] }>
  > = {
    canyon: [],
    glacier: [],
    volcano: [],
    galaxy: [],
  };

  // Biome-themed Monster & Boss shared materials (auto-tinted per biome!)
  private monsterSharedMat!: THREE.MeshStandardMaterial;
  private sideMonsterSharedMat!: THREE.MeshStandardMaterial;
  private bossSharedMat: THREE.MeshStandardMaterial | null = null;

  // 彩雲聖若瑟小學 (CWSJ) 3D School Campus Finish Line!
  private readonly schoolFinishGroup: THREE.Group;
  private schoolFinishActive = false;
  private schoolFinishReached = false;
  private schoolFinishZ = -66;

  // Consolidated Low-Draw-Call Instanced Scenery
  private cloudInst!: THREE.InstancedMesh;
  private readonly cloudSlots: CloudPuffSlot[] = [];

  private grassInst!: THREE.InstancedMesh;
  private wildflowerInst!: THREE.InstancedMesh;

  private floatingIslandInst!: THREE.InstancedMesh;
  private readonly floatingIslandSlots = [
    { x: -34, baseY: 21, z: -80, s: 1.25, phase: 0, rot: 0 },
    { x: 38, baseY: 25, z: -98, s: 1.4, phase: 1.4, rot: 0.8 },
    { x: -16, baseY: 29, z: -120, s: 1.05, phase: 2.8, rot: 1.6 },
    { x: 14, baseY: 20, z: -72, s: 0.82, phase: 4.2, rot: 2.4 },
  ];

  // Instanced Roadside Foliage & Rocks (Canyon/Meadow group)
  private readonly bushInst: THREE.InstancedMesh;
  private readonly bushPositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  private readonly boulderInst: THREE.InstancedMesh;
  private readonly boulderPositions: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rot: number;
  }> = [];

  private landmarkRingsInst!: THREE.InstancedMesh;
  private landmarkRingMat!: THREE.MeshStandardMaterial;
  private readonly landmarkRingSlots: Array<{ x: number; y: number; z: number; phase: number }> = [];

  // Animated CC0 Soaring Parrot (Canyon biome)
  private parrotRoot: THREE.Object3D | null = null;
  private parrotMixer: THREE.AnimationMixer | null = null;
  private parrotAngle = 0;

  // Lightweight Glow Halos (toggleable in School PC mode)
  private readonly glowSprites: THREE.Sprite[] = [];
  private readonly goldHaloTex: THREE.CanvasTexture;

  private galaxyComet: THREE.Mesh | null = null;
  private readonly coinInst: THREE.InstancedMesh;
  private starCoinInst!: THREE.InstancedMesh;
  private readonly coins: CoinData[] = [];

  // Object Pools (Zero GC spikes mid-run!)
  private readonly hurdlePool: ObjectPool<ObstacleItem>;
  private readonly overheadPool: ObjectPool<ObstacleItem>;
  private readonly monsterPool: ObjectPool<TrackMonsterItem>;
  private readonly sideMonsterPool: ObjectPool<SideMonsterItem>;
  private readonly springPool: ObjectPool<SpringPadItem>;
  private readonly skyRingPool: ObjectPool<SkyRingItem>;
  private readonly gatePool: ObjectPool<ActiveQuizGate>;
  private activeGate: ActiveQuizGate | null = null;

  // Ring Blast 3D Shockwave + Risk-Reward Bonus Lane Carpet + Ghost Runner
  private readonly ringBlastMesh: THREE.Mesh;
  private ringBlastActive = false;
  private ringBlastZ = 0;

  private readonly riskCarpetMesh: THREE.Mesh;
  private riskCarpetActive = false;
  private riskCarpetZ = 40;
  private riskSpawnTimer = 12.5;

  private readonly ghostGroup = new THREE.Group();
  private readonly ghostMat: THREE.MeshBasicMaterial;

  // Forgiving 300ms webcam action input buffers
  private jumpBufferSec = 0;
  private squatBufferSec = 0;

  // Multi-Phase Interactive 3-HP Boss ("懶惰數字獸") + Golden Attack Ring Projectile
  private readonly bossGroup = new THREE.Group();
  private readonly bossShield: THREE.Mesh;
  private readonly bossLeftArm = new THREE.Group();
  private readonly bossRightArm = new THREE.Group();
  private readonly bossShotMesh: THREE.Mesh;
  private bossShotActive = false;
  private bossShotZ = 0;
  private bossRecoilTimer = 0;
  private bossDodgeTimer = 0;
  private bossDodgeAttackCooldown = 0;
  private bossVisible = false;
  private bossFlyingAway = false;
  private bossFlyVel = new THREE.Vector3();
  private bossBaseZ = -26;
  private bossUltimateSpawned = false;

  // Spawning & Higher-Frequency Math Quiz Timing (~2x questions!)
  private obstacleSpawnTimer = 1.8;
  private monsterSpawnTimer = 4.2;
  private sideMonsterSpawnTimer = 2.6;
  private springSpawnTimer = 6.5;
  private coinSpawnTimer = 0.7;
  private quizCooldownSec = 4.8;
  private preQuizCleared = false;
  private dustTimer = 0;
  private ambientTimer = 0;
  private flameTimer = 0;
  private sweatTimer = 0;

  // Reusable scratch objects (ZERO per-frame Vector3/Object3D GC allocations!)
  private readonly dummy = new THREE.Object3D();
  private readonly scratchVec = new THREE.Vector3();
  private readonly scratchVec2 = new THREE.Vector3();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    container: HTMLElement,
    lightingCanvas: HTMLCanvasElement,
    assets: LoadedAssets,
    callbacks: SceneCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.textures = createProceduralTextures();

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc4e5ff, 0.0068);

    this.camera = new THREE.PerspectiveCamera(
      59,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      260,
    );
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.camLookAt);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.goldHaloTex = this.track(
      createGlowSpriteTexture('rgba(255,250,210,0.95)', 'rgba(255,190,40,0.45)'),
    );

    this.juice = new JuiceManager(this.scene, lightingCanvas);
    this.juice.setPixelBadgeImage(assets.pixelBadgeImage);

    // Mount all 4 distinct Biome Groups (only the active biome is visible -> 0 wasted draw calls!)
    this.scene.add(
      this.biomeGroups.canyon,
      this.biomeGroups.glacier,
      this.biomeGroups.volcano,
      this.biomeGroups.galaxy,
    );
    this.biomeGroups.glacier.visible = false;
    this.biomeGroups.volcano.visible = false;
    this.biomeGroups.galaxy.visible = false;

    this.monsterSharedMat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }));
    this.sideMonsterSharedMat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 }));

    // 1. Sky Dome, Sun, Instanced Clouds (1 Draw Call!) & Tight Player-Following Shadow Frustum
    this.buildSkyAndLighting();

    // 2. Canyon Terrain, Animated River, Continuous PBR Track, Horizon Mountains, Grass & Wildflowers
    this.buildCanyonAndTrack();
    this.grassInst = this.buildStylizedInstancedGrass();
    this.wildflowerInst = this.buildWildflowerClumps();

    // 3. Distinct Scenery for all 4 Biomes (Meadow/Canyon, Glacier, Volcano, Galaxy)
    this.buildStylizedInstancedTrees();
    this.bushInst = this.buildFloweringBushes();
    this.boulderInst = this.buildJaggedBoulders();
    this.buildRealGltfSceneryAndLandmarks(assets);
    this.buildGlacierVolcanoGalaxyBiomes();

    // 4. Spinning Coins & Pre-Allocated Object Pools
    this.coinInst = this.buildInstancedCoins();

    this.hurdlePool = new ObjectPool<ObstacleItem>({
      initialSize: 8,
      create: () => this.createObstacle('hurdle'),
      onAcquire: (item) => {
        item.active = true;
        item.hit = false;
        item.group.visible = true;
      },
      onRelease: (item) => {
        item.active = false;
        item.group.visible = false;
        item.group.position.set(0, -30, 30);
      },
      onDispose: (item) => this.scene.remove(item.group),
    });

    this.overheadPool = new ObjectPool<ObstacleItem>({
      initialSize: 6,
      create: () => this.createObstacle('overhead'),
      onAcquire: (item) => {
        item.active = true;
        item.hit = false;
        item.group.visible = true;
      },
      onRelease: (item) => {
        item.active = false;
        item.group.visible = false;
        item.group.position.set(0, -30, 30);
      },
      onDispose: (item) => this.scene.remove(item.group),
    });

    this.gatePool = new ObjectPool<ActiveQuizGate>({
      initialSize: 2,
      create: () => this.createRainbowGateSet(),
      onAcquire: (g) => {
        g.resolved = false;
        g.group.visible = true;
      },
      onRelease: (g) => {
        g.resolved = true;
        g.group.visible = false;
        g.group.position.set(0, -40, 40);
      },
      onDispose: (g) => {
        g.panel.texture.dispose();
        this.scene.remove(g.group);
      },
    });

    this.monsterPool = new ObjectPool<TrackMonsterItem>({
      initialSize: 4,
      create: () => this.createTrackMonster(),
      onAcquire: (m) => {
        m.active = true;
        m.defeated = false;
        m.bumped = false;
        m.flyVel.set(0, 0, 0);
        m.group.rotation.set(0, 0, 0);
        m.group.scale.setScalar(1);
        m.group.visible = true;
      },
      onRelease: (m) => {
        m.active = false;
        m.group.visible = false;
        m.group.position.set(0, -30, 30);
      },
      onDispose: (m) => this.scene.remove(m.group),
    });

    this.sideMonsterPool = new ObjectPool<SideMonsterItem>({
      initialSize: 4,
      create: () => this.createSideFlankMonster(),
      onAcquire: (m) => {
        m.active = true;
        m.defeated = false;
        m.missed = false;
        m.flyVel.set(0, 0, 0);
        m.group.rotation.set(0, 0, 0);
        m.group.scale.setScalar(1);
        m.group.visible = true;
      },
      onRelease: (m) => {
        m.active = false;
        m.group.visible = false;
        m.group.position.set(0, -30, 30);
      },
      onDispose: (m) => {
        m.badgeTex.dispose();
        this.scene.remove(m.group);
      },
    });

    this.springPool = new ObjectPool<SpringPadItem>({
      initialSize: 3,
      create: () => this.createSpringPad(),
      onAcquire: (s) => {
        s.active = true;
        s.triggered = false;
        s.group.visible = true;
      },
      onRelease: (s) => {
        s.active = false;
        s.group.visible = false;
        s.group.position.set(0, -30, 30);
      },
      onDispose: (s) => this.scene.remove(s.group),
    });

    this.skyRingPool = new ObjectPool<SkyRingItem>({
      initialSize: 4,
      create: () => this.createSkyBonusRing(),
      onAcquire: (r) => {
        r.active = true;
        r.collected = false;
        r.group.visible = true;
      },
      onRelease: (r) => {
        r.active = false;
        r.group.visible = false;
        r.group.position.set(0, -30, 30);
      },
      onDispose: (r) => this.scene.remove(r.group),
    });

    // 5. High-Craft Draw-Call-Batched Player Avatar
    this.player = new PlayerAvatar(assets.models.player);
    this.scene.add(this.player.root);

    // Ring Blast Expanding 3D Shockwave Mesh
    this.ringBlastMesh = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(2.6, 0.24, 10, 32)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffd166,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    this.ringBlastMesh.visible = false;
    this.scene.add(this.ringBlastMesh);

    // Risk-Reward Golden Bonus Lane Shimmer Carpet
    this.riskCarpetMesh = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(2.15, 22)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        }),
      ),
    );
    this.riskCarpetMesh.rotation.x = -Math.PI * 0.5;
    this.riskCarpetMesh.visible = false;
    this.scene.add(this.riskCarpetMesh);

    // Translucent Cyan 3D Ghost Runner (Merged into 1 Draw Call!)
    this.ghostMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const ghostGeo = this.track(
      mergeColoredGeos([
        { geo: new THREE.CapsuleGeometry(0.26, 0.72, 6, 12), color: 0xffffff, pos: [0, 0.95, 0] },
        { geo: new THREE.SphereGeometry(0.22, 12, 10), color: 0xffffff, pos: [0, 1.68, 0] },
        { geo: new THREE.TorusGeometry(0.45, 0.04, 8, 20), color: 0xffffff, pos: [0, 0.12, 0], rot: [Math.PI * 0.5, 0, 0] },
      ]),
    );
    this.ghostGroup.add(new THREE.Mesh(ghostGeo, this.ghostMat));
    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);

    // Multi-Phase Boss ("懶惰數字獸") + Golden Attack Ring Projectile
    this.bossShield = this.buildLazyNumberBoss(assets.models.boss?.scene);
    this.scene.add(this.bossGroup);
    this.bossGroup.visible = false;

    this.bossShotMesh = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(1.1, 0.16, 10, 24)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffe600,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    this.bossShotMesh.visible = false;
    this.scene.add(this.bossShotMesh);

    // 彩雲聖若瑟小學 (CWSJ) 3D School Campus Finish Line Landmark (hidden until Boss defeated!)
    this.schoolFinishGroup = createCwsjSchoolFinishLandmark();
    this.scene.add(this.schoolFinishGroup);

    // Seed decorative coin ribbons
    this.spawnCoinRibbon(1, -18, 5);
    this.spawnCoinRibbon(0, -38, 4);
    this.spawnCoinRibbon(2, -56, 4);
    this.syncCoinsInstanceBuffer(0);
  }

  public setQualityPreset(quality: GraphicsQuality): void {
    this.qualityPreset = quality;
    const dpr = window.devicePixelRatio || 1;
    if (quality === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.grassInst.count = GRASS_MAX_COUNT;
      this.wildflowerInst.count = WILDFLOWER_MAX_COUNT;
      this.player.setGlowHaloVisible(true);
      for (const s of this.glowSprites) s.visible = true;
    } else if (quality === 'balanced') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.grassInst.count = Math.floor(GRASS_MAX_COUNT * 0.5);
      this.wildflowerInst.count = Math.floor(WILDFLOWER_MAX_COUNT * 0.5);
      this.player.setGlowHaloVisible(true);
      for (const s of this.glowSprites) s.visible = true;
    } else {
      // School PC Mode: maximum 60 FPS on classroom Chromebooks / integrated GPUs!
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.grassInst.count = 600;
      this.wildflowerInst.count = 80;
      this.player.setGlowHaloVisible(false);
      for (const s of this.glowSprites) s.visible = false;
    }
    this.renderer.setSize(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight));
  }

  public getQualityPreset(): GraphicsQuality {
    return this.qualityPreset;
  }

  public getRenderStats(): RenderStats {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      quality: this.qualityPreset,
    };
  }

  public applyWorldTheme(worldId: WorldThemeId): void {
    this.currentWorld = worldId;
    const pal = WORLD_PALETTES[worldId] ?? WORLD_PALETTES.canyon;
    this.skyUniforms.uTopColor.value.setHex(pal.skyTop);
    this.skyUniforms.uMidColor.value.setHex(pal.skyMid);
    this.skyUniforms.uHorizonColor.value.setHex(pal.skyHorizon);
    this.riverUniforms.uDeep.value.setHex(pal.riverDeep);
    this.riverUniforms.uTurquoise.value.setHex(pal.riverMid);
    this.riverUniforms.uFoam.value.setHex(pal.riverFoam);
    this.grassUniforms.uFogColor.value.setHex(pal.fog);
    this.grassUniforms.uFogDensity.value = pal.fogDensity;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(pal.fog);
      this.scene.fog.density = pal.fogDensity;
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(pal.hemiSky);
      this.hemiLight.groundColor.setHex(pal.hemiGround);
    }
    if (this.sunLight) {
      this.sunLight.color.setHex(pal.sun);
    }
    if (this.roadMat) {
      this.roadMat.map = this.textures.biomeTrails[worldId];
      this.roadMat.roughness = worldId === 'galaxy' ? 0.22 : worldId === 'glacier' ? 0.36 : 0.86;
      this.roadMat.metalness = worldId === 'galaxy' ? 0.24 : 0.04;
      this.roadMat.needsUpdate = true;
    }
    if (this.meadowMat) {
      this.meadowMat.color.setHex(0xffffff);
      this.meadowMat.map = this.textures.biomeGrounds[worldId];
      this.meadowMat.roughness = worldId === 'glacier' ? 0.42 : 0.88;
      this.meadowMat.needsUpdate = true;
    }
    if (this.curbMat) {
      this.curbMat.color.setHex(pal.curbTint);
      this.curbMat.roughness = worldId === 'glacier' || worldId === 'galaxy' ? 0.2 : 0.86;
    }
    this.renderer.toneMappingExposure = worldId === 'galaxy' ? 1.18 : 1.15;

    // Swap active biome scenery group instantaneously (0 reload, < 60 draw calls!)
    for (const id of ['canyon', 'glacier', 'volcano', 'galaxy'] as const) {
      this.biomeGroups[id].visible = id === worldId;
    }
    if (this.coinInst && this.starCoinInst) {
      this.coinInst.visible = worldId !== 'galaxy';
      this.starCoinInst.visible = worldId === 'galaxy';
      this.syncCoinsInstanceBuffer(0);
    }
    this.syncBiomeLayers(worldId);

    // Biome-themed Monster & Boss color tints!
    this.monsterSharedMat.color.setHex(pal.monsterTint);
    this.sideMonsterSharedMat.color.setHex(pal.monsterTint);
    if (this.bossSharedMat) {
      this.bossSharedMat.color.setHex(pal.bossTint);
    }
  }

  public fireRingBlast(): void {
    if (this.ringBlastActive) return;
    this.ringBlastActive = true;
    this.ringBlastZ = 0;
    this.ringBlastMesh.visible = true;
    this.ringBlastMesh.position.set(0, 1.4, 0);
    this.ringBlastMesh.scale.setScalar(0.5);
    this.scratchVec.set(this.player.root.position.x, 1.4, -1);
    this.juice.triggerRingBlast(this.scratchVec);
  }

  public triggerBossHitProjectile(bossRemainingHp: number): void {
    if (!this.bossVisible) return;
    this.bossShotActive = true;
    this.bossShotZ = 0;
    this.bossShotMesh.visible = true;
    this.bossShotMesh.position.set(this.player.root.position.x, 1.8, 0);
    this.bossRecoilTimer = 0.65;
    if (bossRemainingHp <= 0) {
      this.launchBossIntoSky();
    } else {
      this.bossDodgeTimer = 3.2;
      this.bossDodgeAttackCooldown = 0.6;
      this.bossUltimateSpawned = false;
    }
  }

  public updateGhostRunner(visible: boolean, deltaDist: number, ghostLane: LaneIndex): void {
    if (!visible || Math.abs(deltaDist) > 48) {
      this.ghostGroup.visible = false;
      return;
    }
    this.ghostGroup.visible = true;
    const targetZ = -deltaDist;
    this.ghostGroup.position.x += (LANE_X[ghostLane] - this.ghostGroup.position.x) * 0.14;
    this.ghostGroup.position.z += (targetZ - this.ghostGroup.position.z) * 0.2;
    this.ghostGroup.position.y = Math.abs(Math.sin(performance.now() * 0.012)) * 0.14;
  }

  public spawnRiskRewardLane(lane?: LaneIndex): LaneIndex {
    const picked = lane ?? (Math.floor(Math.random() * 3) as LaneIndex);
    this.riskCarpetActive = true;
    this.riskCarpetZ = -66;
    this.riskCarpetMesh.visible = true;
    this.riskCarpetMesh.position.set(LANE_X[picked], 0.03, this.riskCarpetZ);

    const h = this.hurdlePool.acquire();
    h.lane = picked;
    h.z = -58;
    h.group.position.set(LANE_X[picked], 0, h.z);
    this.spawnCoinRibbon(picked, -58, 6, 2.2);
    this.spawnMonsterNow(picked, -67);
    this.spawnSpringHighJumpNow(picked, -75);

    this.callbacks.onRiskLaneSpawned(picked);
    return picked;
  }

  public spawnSideMonsterNow(side?: 'left' | 'right', z = -22): 'left' | 'right' {
    const picked: 'left' | 'right' = side ?? (Math.random() < 0.5 ? 'left' : 'right');
    const m = this.sideMonsterPool.acquire();
    m.side = picked;
    m.z = z;
    this.paintSideMonsterBadge(m, picked);
    const offsetX = picked === 'left' ? -1.42 : 1.42;
    m.group.position.set(this.player.root.position.x + offsetX, 1.55, z);
    return picked;
  }

  /**
   * Called when player swings Left Hand (defeats left-side flank monsters)
   * or Right Hand (defeats right-side flank monsters)!
   */
  public handleHandSwing(side: 'left' | 'right'): boolean {
    let hitAny = false;
    this.sideMonsterPool.forEachActive((m) => {
      if (m.defeated || m.missed || m.side !== side) return;
      if (m.z >= -13.5 && m.z <= 3.5) {
        m.defeated = true;
        hitAny = true;
        const dirX = side === 'left' ? -14 : 14;
        m.flyVel.set(dirX, 14, -22);
        this.scratchVec.copy(m.group.position);
        this.juice.triggerMonsterSmash(this.scratchVec);
        this.callbacks.onSideMonsterDefeated(side, this.scratchVec.clone());
      }
    });
    return hitAny;
  }

  public resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.juice.resize();
  }

  public resetForNewRun(): void {
    this.player.reset();
    this.hurdlePool.releaseAll();
    this.overheadPool.releaseAll();
    this.monsterPool.releaseAll();
    this.sideMonsterPool.releaseAll();
    this.springPool.releaseAll();
    this.skyRingPool.releaseAll();
    this.gatePool.releaseAll();
    this.activeGate = null;

    this.ringBlastActive = false;
    this.ringBlastMesh.visible = false;
    this.riskCarpetActive = false;
    this.riskCarpetMesh.visible = false;
    this.riskSpawnTimer = 12.5;
    this.ghostGroup.visible = false;
    this.bossShotActive = false;
    this.bossShotMesh.visible = false;
    this.bossRecoilTimer = 0;
    this.bossDodgeTimer = 0;

    for (const c of this.coins) c.active = false;
    this.spawnCoinRibbon(1, -20, 5);
    this.spawnCoinRibbon(2, -38, 5);
    this.syncCoinsInstanceBuffer(0);

    this.obstacleSpawnTimer = 1.8;
    this.monsterSpawnTimer = 4.2;
    this.sideMonsterSpawnTimer = 1.6;
    this.springSpawnTimer = 6.5;
    this.coinSpawnTimer = 1.0;
    this.quizCooldownSec = 4.8; // More frequent math questions (~2x!)
    this.preQuizCleared = false;
    this.jumpBufferSec = 0;
    this.squatBufferSec = 0;

    this.bossVisible = false;
    this.bossFlyingAway = false;
    this.bossUltimateSpawned = false;
    this.bossGroup.visible = false;
    this.bossGroup.position.set(0, 0, -68);
    this.bossGroup.rotation.set(0, 0, 0);

    this.schoolFinishActive = false;
    this.schoolFinishReached = false;
    this.schoolFinishZ = -66;
    this.schoolFinishGroup.visible = false;
    this.schoolFinishGroup.position.set(0, 0, -66);
  }

  /**
   * Called after Boss is defeated: scatters a huge fountain of Boss-dropped gold coins
   * across all 3 lanes leading directly to the 彩雲聖若瑟小學 (CWSJ) 3D School Campus Finish Line!
   */
  public triggerSchoolFinishRun(): void {
    if (this.schoolFinishActive) return;
    this.clearUpcomingObstacles(false);
    this.schoolFinishActive = true;
    this.schoolFinishReached = false;
    this.schoolFinishZ = -58;
    this.schoolFinishGroup.visible = true;
    this.schoolFinishGroup.position.set(0, 0, this.schoolFinishZ);

    // Boss drops a huge celebratory gold coin shower across all 3 lanes!
    for (const c of this.coins) c.active = false;
    this.spawnCoinRibbon(0, -12, 10, 0.95);
    this.spawnCoinRibbon(1, -10, 12, 0.95);
    this.spawnCoinRibbon(2, -12, 10, 0.95);
    this.syncCoinsInstanceBuffer(0);
  }

  public activateBossEncounter(): void {
    if (this.bossVisible) return;
    if (this.activeGate && !this.activeGate.question.isBossUltimate) {
      this.gatePool.release(this.activeGate);
      this.activeGate = null;
    }
    this.bossVisible = true;
    this.bossFlyingAway = false;
    this.bossUltimateSpawned = false;
    this.bossGroup.visible = true;
    this.bossGroup.position.set(0, 0.2, -56);
    this.bossGroup.rotation.set(0, 0, 0);
    this.clearUpcomingObstacles(false);
  }

  /**
   * When onlyFar=true (normal quiz prep), NEVER abruptly delete hurdles/monsters already close
   * to the player (z >= -42) so they finish passing naturally instead of popping out of existence!
   * Also NEVER delete active side-flank monsters so they always finish swooping at the player!
   */
  public clearUpcomingObstacles(onlyFar = true): void {
    const zCutoff = onlyFar ? -42 : 2;
    this.hurdlePool.forEachActive((o) => {
      if (o.z < zCutoff) this.hurdlePool.release(o);
    });
    this.overheadPool.forEachActive((o) => {
      if (o.z < zCutoff) this.overheadPool.release(o);
    });
    this.monsterPool.forEachActive((m) => {
      if (!m.defeated && m.z < zCutoff) this.monsterPool.release(m);
    });
    if (!onlyFar) {
      this.sideMonsterPool.forEachActive((m) => {
        if (!m.defeated && m.z < -6) this.sideMonsterPool.release(m);
      });
    }
  }

  public spawnMonsterNow(lane: LaneIndex = 1, z = -34): void {
    const m = this.monsterPool.acquire();
    m.lane = lane;
    m.z = z;
    m.group.position.set(LANE_X[lane], 0, z);
  }

  public spawnSpringHighJumpNow(lane: LaneIndex = 1, z = -28): void {
    const pad = this.springPool.acquire();
    pad.lane = lane;
    pad.z = z;
    pad.group.position.set(LANE_X[lane], 0.04, z);

    const ring = this.skyRingPool.acquire();
    ring.lane = lane;
    ring.y = 3.25;
    ring.z = z - 8.5;
    ring.group.position.set(LANE_X[lane], ring.y, ring.z);

    this.spawnCoinRibbon(lane, z - 4.5, 4, 3.15);
  }

  public registerBufferedJump(): void {
    this.jumpBufferSec = 0.30;
  }

  public registerBufferedSquat(): void {
    this.squatBufferSec = 0.30;
  }

  public spawnQuizGateNow(isBossUltimate = false, spawnZ = -56): MathQuestion {
    if (this.activeGate) {
      this.gatePool.release(this.activeGate);
      this.activeGate = null;
    }
    this.clearUpcomingObstacles();
    const question = this.callbacks.onRequestNextQuestion(isBossUltimate);
    const gate = this.gatePool.acquire();
    gate.question = question;
    gate.z = spawnZ;
    gate.resolved = false;
    gate.group.position.set(0, 0, spawnZ);
    this.paintGateChoices(gate, question);
    this.activeGate = gate;
    this.preQuizCleared = true;
    this.callbacks.onQuizGateSpawned(question);
    return question;
  }

  public getActiveQuestion(): MathQuestion | null {
    return this.activeGate && !this.activeGate.resolved ? this.activeGate.question : null;
  }

  public renderAmbient(dt: number): void {
    this.riverUniforms.uTime.value += dt;
    this.grassUniforms.uTime.value += dt;
    this.scrollEnvironment(dt, 4.5);
    this.player.update(dt, 0, 'stand', 0.36, false);
    this.updateShadowFrustumToPlayer();
    this.syncCoinsInstanceBuffer(dt);
    this.juice.update(dt, this.camera, this.baseCamPos, this.player.root.position, 0.25, false);
    this.camera.lookAt(this.camLookAt);
    this.renderer.render(this.scene, this.camera);
  }

  public updateGameplay(
    dt: number,
    lane: LaneIndex,
    posture: PostureState,
    runIntensity: number,
    feverActive: boolean,
    isBossActive: boolean,
    bossCharge: number,
    allowProgress: boolean,
    comboStreak = 0,
    armPose?: ArmPoseSnapshot,
  ): { distanceDelta: number } {
    this.riverUniforms.uTime.value += dt;
    this.grassUniforms.uTime.value += dt;
    this.jumpBufferSec = Math.max(0, this.jumpBufferSec - dt);
    this.squatBufferSec = Math.max(0, this.squatBufferSec - dt);
    if (posture === 'squat') {
      this.squatBufferSec = Math.max(this.squatBufferSec, 0.16);
    }

    const inHitStop = this.juice.update(
      dt,
      this.camera,
      this.baseCamPos,
      this.player.root.position,
      runIntensity,
      feverActive,
      comboStreak,
    );
    this.camera.lookAt(this.camLookAt);

    if (inHitStop || !allowProgress) {
      if (!allowProgress) {
        this.player.update(dt, LANE_X[lane], posture, 0, feverActive, armPose);
        this.updateShadowFrustumToPlayer();
      }
      this.renderer.render(this.scene, this.camera);
      return { distanceDelta: 0 };
    }

    const surgeMul = this.juice.getSprintSurgeMultiplier();
    const feverMul = comboStreak >= 8 ? 1.24 : feverActive ? 1.15 : 1.0;
    const readingGate =
      this.activeGate && !this.activeGate.resolved && this.activeGate.z > -46 && this.activeGate.z < -4;
    const focusSlowMul = readingGate ? 0.78 : 1.0;

    // Linear frequency-proportional world speed (no sudden hyperspeed jumps!)
    const clampedIntensity = Math.max(0, Math.min(1, runIntensity));
    const worldSpeed = (3.6 + clampedIntensity * 14.2) * surgeMul * feverMul * focusSlowMul;
    const distanceDelta = worldSpeed * dt;

    // 1. Update player avatar with smooth spring lane transition + 1:1 mirrored arms
    const targetX = LANE_X[lane];
    this.player.update(dt, targetX, posture, clampedIntensity, feverActive, armPose);
    this.updateShadowFrustumToPlayer();
    const pPos = this.player.root.position;

    if (clampedIntensity > 0.25 && !this.player.isJumping()) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = Math.max(0.07, 0.21 - clampedIntensity * 0.12);
        this.scratchVec.set(pPos.x, 0.1, pPos.z + 0.32);
        this.juice.spawnDust(this.scratchVec, this.currentWorld);
      }
    }
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = this.currentWorld === 'glacier' || this.currentWorld === 'volcano' ? 0.14 : 0.28;
      this.scratchVec.set(
        pPos.x + (Math.random() - 0.5) * 14,
        this.currentWorld === 'glacier' ? 5.2 : this.currentWorld === 'volcano' ? 0.3 : 2.8,
        -6 - Math.random() * 18,
      );
      this.juice.spawnBiomeAmbient(this.scratchVec, this.currentWorld);
    }
    if (clampedIntensity > 0.8) {
      this.sweatTimer -= dt;
      if (this.sweatTimer <= 0) {
        this.sweatTimer = 0.28;
        this.scratchVec.set(pPos.x, 1.55 + this.player.getHeight(), pPos.z);
        this.juice.spawnSweat(this.scratchVec);
      }
    }
    if (feverActive) {
      this.flameTimer -= dt;
      if (this.flameTimer <= 0) {
        this.flameTimer = 0.055;
        this.scratchVec.set(pPos.x, 0.55 + this.player.getHeight(), pPos.z + 0.2);
        this.juice.spawnFeverFlame(this.scratchVec);
      }
    }

    // 2. Scroll GPU-instanced biome scenery, grass/wildflowers, landmarks, parrot & clouds
    this.scrollEnvironment(dt, worldSpeed, comboStreak);

    // 2b. Advance 彩雲聖若瑟小學 (CWSJ) 3D School Finish Line during post-Boss victory coin sprint!
    if (this.schoolFinishActive) {
      this.schoolFinishZ += worldSpeed * dt;
      this.schoolFinishGroup.position.z = this.schoolFinishZ;
      if (!this.schoolFinishReached && this.schoolFinishZ >= -7.2) {
        this.schoolFinishReached = true;
        this.scratchVec.set(pPos.x, 2.2, -1);
        this.juice.spawnGateConfetti(this.scratchVec);
        this.callbacks.onSchoolReached();
      }
    }

    // 3. Higher-Frequency Math Quiz Sprint Zone (~2x questions!) + Boss Encounter
    if (!this.activeGate && !this.schoolFinishActive) {
      if (isBossActive && !this.bossFlyingAway) {
        if (this.bossDodgeTimer > 0) {
          this.bossDodgeTimer = Math.max(0, this.bossDodgeTimer - dt);
          this.bossDodgeAttackCooldown -= dt;
          if (this.bossDodgeAttackCooldown <= 0) {
            this.bossDodgeAttackCooldown = 1.5;
            this.spawnRandomObstacle();
          }
        } else if (bossCharge >= 100 && !this.bossUltimateSpawned) {
          this.bossUltimateSpawned = true;
          this.spawnQuizGateNow(true, -52);
        }
      } else {
        this.quizCooldownSec -= dt;
        if (this.quizCooldownSec <= 2.2 && !this.preQuizCleared) {
          this.preQuizCleared = true;
          this.clearUpcomingObstacles();
          this.callbacks.onPreQuizClearNotice();
        }
        if (this.quizCooldownSec <= 0) {
          this.spawnQuizGateNow(false, -58);
        }
      }
    }

    // 4. Spawn Side-Flank Little Monsters reliably so they visibly swoop in to collide with the player!
    if ((!this.activeGate || this.activeGate.z < -34) && !isBossActive && !this.schoolFinishActive) {
      this.sideMonsterSpawnTimer -= dt;
      if (this.sideMonsterSpawnTimer <= 0) {
        this.sideMonsterSpawnTimer = 5.2;
        this.spawnSideMonsterNow(undefined, -22);
      }
    }

    // 4b. Spawn lane obstacles, track monsters, spring pads & Risk-Reward Golden Lane
    const canSpawnObstacles = !this.preQuizCleared && !this.activeGate && !isBossActive && !this.schoolFinishActive;
    if (canSpawnObstacles) {
      this.obstacleSpawnTimer -= dt;
      if (this.obstacleSpawnTimer <= 0) {
        this.obstacleSpawnTimer = Math.max(1.6, 2.7 - clampedIntensity * 0.5);
        this.spawnRandomObstacle();
      }
      this.monsterSpawnTimer -= dt;
      if (this.monsterSpawnTimer <= 0) {
        this.monsterSpawnTimer = 6.2;
        const mLane = Math.floor(Math.random() * 3) as LaneIndex;
        this.spawnMonsterNow(mLane, -70);
      }
      this.springSpawnTimer -= dt;
      if (this.springSpawnTimer <= 0) {
        this.springSpawnTimer = 8.6;
        const sLane = Math.floor(Math.random() * 3) as LaneIndex;
        this.spawnSpringHighJumpNow(sLane, -74);
      }
      this.riskSpawnTimer -= dt;
      if (this.riskSpawnTimer <= 0) {
        this.riskSpawnTimer = 16.5;
        this.spawnRiskRewardLane();
      }
    }

    if (this.riskCarpetActive) {
      this.riskCarpetZ += worldSpeed * dt;
      this.riskCarpetMesh.position.z = this.riskCarpetZ;
      if (this.riskCarpetZ > 22) {
        this.riskCarpetActive = false;
        this.riskCarpetMesh.visible = false;
      }
    }

    // Ring Blast Expanding Shockwave sweeps obstacles, track monsters & flank monsters!
    if (this.ringBlastActive) {
      this.ringBlastZ -= dt * 52;
      this.ringBlastMesh.position.z = this.ringBlastZ;
      const s = 0.6 + Math.min(2.1, Math.abs(this.ringBlastZ) * 0.045);
      this.ringBlastMesh.scale.set(s, s * 0.65, 1);

      this.hurdlePool.forEachActive((obs) => {
        if (Math.abs(obs.z - this.ringBlastZ) < 3.5) {
          this.juice.spawnCoinBurst(obs.group.position);
          this.hurdlePool.release(obs);
        }
      });
      this.overheadPool.forEachActive((obs) => {
        if (Math.abs(obs.z - this.ringBlastZ) < 3.5) {
          this.juice.spawnCoinBurst(obs.group.position);
          this.overheadPool.release(obs);
        }
      });
      this.monsterPool.forEachActive((m) => {
        if (!m.defeated && Math.abs(m.z - this.ringBlastZ) < 4.0) {
          m.defeated = true;
          m.flyVel.set((Math.random() - 0.5) * 10, 20, -24);
          this.scratchVec.copy(m.group.position).add(this.scratchVec2.set(0, 1.0, 0));
          this.juice.triggerMonsterSmash(this.scratchVec);
          this.callbacks.onMonsterDefeated('blast', this.scratchVec.clone());
        }
      });
      this.sideMonsterPool.forEachActive((m) => {
        if (!m.defeated && Math.abs(m.z - this.ringBlastZ) < 4.2) {
          m.defeated = true;
          m.flyVel.set(m.side === 'left' ? -14 : 14, 16, -24);
          this.juice.triggerMonsterSmash(m.group.position);
          this.callbacks.onSideMonsterDefeated(m.side, m.group.position.clone());
        }
      });

      if (this.ringBlastZ < -78) {
        this.ringBlastActive = false;
        this.ringBlastMesh.visible = false;
      }
    }

    this.updateObstacles(dt, worldSpeed, lane, posture);
    this.updateTrackMonsters(dt, worldSpeed, lane, clampedIntensity, feverActive);
    this.updateSideMonsters(dt, worldSpeed, pPos);
    this.updateSpringsAndSkyRings(dt, worldSpeed, lane);

    // 5. Spawn & update InstancedMesh coins
    this.coinSpawnTimer -= dt;
    if (this.coinSpawnTimer <= 0) {
      this.coinSpawnTimer = 1.35;
      const coinLane = Math.floor(Math.random() * 3) as LaneIndex;
      const aerial = !this.preQuizCleared && Math.random() < 0.28;
      this.spawnCoinRibbon(coinLane, -64, 5, aerial ? 2.25 : 0.95);
    }
    this.updateCoins(dt, worldSpeed, pPos, feverActive);

    // 6. Update Active Rainbow Answer Gate
    this.updateActiveGate(dt, worldSpeed, lane, pPos);

    // 7. Update Multi-Phase Boss & Attack Projectile
    this.updateBoss(dt, bossCharge);

    this.renderer.render(this.scene, this.camera);
    return { distanceDelta };
  }

  private updateShadowFrustumToPlayer(): void {
    const px = this.player.root.position.x;
    this.sunTarget.position.set(px, 0, -6);
    this.sunTarget.updateMatrixWorld();
    this.sunLight.position.set(px + 16, 28, 12);
  }

  private buildSkyAndLighting(): void {
    const skyGeo = this.track(new THREE.SphereGeometry(195, 24, 16));
    const skyMat = this.track(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: this.skyUniforms,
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
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          varying vec3 vWorldPos;
          void main() {
            vec3 dir = normalize(vWorldPos);
            float h = dir.y;
            vec3 col = mix(uHorizonColor, uMidColor, smoothstep(-0.05, 0.28, h));
            col = mix(col, uTopColor, smoothstep(0.28, 0.85, h));
            vec3 sunDir = normalize(vec3(42.0, 54.0, -125.0));
            float sunDot = max(0.0, dot(dir, sunDir));
            float sunCorona = pow(sunDot, 28.0) * 0.45;
            float sunDisc = smoothstep(0.9965, 0.9988, sunDot);
            col += vec3(1.0, 0.96, 0.78) * (sunCorona + sunDisc * 1.15);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Hand-painted Vertex-Shaded Fluffy Cumulus Clouds (48 puffs in 1 single draw call!)
    const cloudMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0,
        emissive: 0xfff8e6,
        emissiveIntensity: 0.14,
      }),
    );
    const puffGeo = this.track(createShadedCloudPuffGeometry());
    this.cloudInst = new THREE.InstancedMesh(puffGeo, cloudMat, CLOUD_PUFF_COUNT);
    this.cloudInst.frustumCulled = false;
    this.cloudInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < 16; i++) {
      const cx = (Math.random() - 0.5) * 115;
      const cy = 22 + Math.random() * 15;
      const cz = -12 - i * 10;
      const s = 0.95 + (i % 3) * 0.26;
      for (let p = 0; p < 3; p++) {
        this.cloudSlots.push({
          x: cx + (p - 1) * 2.4 * s,
          y: cy + (p === 1 ? 0.85 * s : 0),
          z: cz + (p % 2) * 0.7 * s,
          sx: (p === 1 ? 1.35 : 1.1) * s,
          sy: (p === 1 ? 0.78 : 0.62) * s,
          sz: 0.92 * s,
        });
      }
    }
    this.syncCloudInstances();
    this.scene.add(this.cloudInst);

    // Console-Grade Nintendo Lighting:
    // 1. Cool sky-blue / lush bounce-green HemisphereLight so shadows have a clean teal-blue tint (zero black mud!)
    this.hemiLight = new THREE.HemisphereLight(0x9ce2ff, 0x3f8f47, 1.16);
    this.scene.add(this.hemiLight);

    // 2. Warm golden Sun DirectionalLight w/ tight moving ±18 PCFSoftShadowMap frustum
    this.scene.add(this.sunTarget);
    this.sunLight = new THREE.DirectionalLight(0xfff1cc, 2.35);
    this.sunLight.position.set(16, 28, 12);
    this.sunLight.target = this.sunTarget;
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 76;
    this.sunLight.shadow.camera.left = -18;
    this.sunLight.shadow.camera.right = 18;
    this.sunLight.shadow.camera.top = 18;
    this.sunLight.shadow.camera.bottom = -18;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    // 3. Soft warm golden Rim Backlight (no shadow pass = 0 draw calls!) so matte foliage & hero catch luminous edges
    const rimLight = new THREE.DirectionalLight(0xffe6b8, 0.56);
    rimLight.position.set(-24, 15, -26);
    this.scene.add(rimLight);
  }

  private syncCloudInstances(): void {
    for (let i = 0; i < this.cloudSlots.length; i++) {
      const c = this.cloudSlots[i];
      this.dummy.position.set(c.x, c.y, c.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(c.sx, c.sy, c.sz);
      this.dummy.updateMatrix();
      this.cloudInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.cloudInst.instanceMatrix.needsUpdate = true;
  }

  private buildCanyonAndTrack(): void {
    this.meadowMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.textures.biomeGrounds.canyon,
        bumpMap: this.textures.meadowBump,
        bumpScale: 0.045,
        roughnessMap: this.textures.meadowRoughness,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    const meadow = new THREE.Mesh(this.track(new THREE.PlaneGeometry(290, 290)), this.meadowMat);
    meadow.rotation.x = -Math.PI * 0.5;
    meadow.position.set(0, -0.15, -78);
    meadow.receiveShadow = true;
    this.scene.add(meadow);

    // Grand Sweeping Horizon Mountain & Canyon Mesa Ring (1 draw call, melts into pale cyan-lavender FogExp2!)
    const horizonGeo = this.track(createHorizonMountainRingGeometry());
    const horizonMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.02,
        flatShading: true,
      }),
    );
    const horizonMountains = new THREE.Mesh(horizonGeo, horizonMat);
    this.scene.add(horizonMountains);

    const riverMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: this.riverUniforms,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uDeep;
          uniform vec3 uTurquoise;
          uniform vec3 uFoam;
          varying vec2 vUv;
          void main() {
            float ripple = sin(vUv.y * 62.0 - uTime * 5.2 + sin(vUv.x * 18.0) * 1.6) * 0.5 + 0.5;
            float shimmer = smoothstep(0.72, 0.98, ripple);
            float bankDist = min(vUv.x, 1.0 - vUv.x);
            float bankFoam = smoothstep(0.16, 0.02, bankDist + sin(vUv.y * 44.0 - uTime * 3.8) * 0.03);
            vec3 waterCol = mix(uDeep, uTurquoise, smoothstep(0.12, 0.85, ripple) * 0.65);
            vec3 col = mix(waterCol, uFoam, clamp(shimmer * 0.55 + bankFoam * 0.88, 0.0, 1.0));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const river = new THREE.Mesh(this.track(new THREE.PlaneGeometry(13.5, 210)), riverMat);
    river.rotation.x = -Math.PI * 0.5;
    river.position.set(17.5, -0.08, -72);
    this.scene.add(river);

    // Distant Cascading Waterfall (2 draw calls total: merged cliff+mist + animated curtain!)
    const wfGroup = new THREE.Group();
    wfGroup.position.set(18.5, -0.2, -118);
    wfGroup.rotation.y = -0.22;
    const wfCliffGeo = this.track(
      mergeColoredGeos([
        { geo: createJaggedBoulderGeometry(), color: 0x8b7e74, pos: [-9.5, 11, -2], scale: [7.5, 14.5, 6.2] },
        { geo: createJaggedBoulderGeometry(), color: 0x8b7e74, pos: [9.5, 10, -2], scale: [7.2, 13.5, 6.0] },
        { geo: createJaggedBoulderGeometry(), color: 0x73695f, pos: [0, 16, -6], scale: [14, 10.5, 6.5] },
        { geo: new THREE.DodecahedronGeometry(2.8, 1), color: 0xe0f7ff, pos: [-3.4, 0.6, 2.2], scale: [1.3, 0.6, 1.0] },
        { geo: new THREE.DodecahedronGeometry(2.8, 1), color: 0xe0f7ff, pos: [0, 0.8, 2.8], scale: [1.5, 0.7, 1.1] },
        { geo: new THREE.DodecahedronGeometry(2.8, 1), color: 0xe0f7ff, pos: [3.4, 0.6, 2.2], scale: [1.3, 0.6, 1.0] },
      ]),
    );
    wfGroup.add(
      new THREE.Mesh(
        wfCliffGeo,
        this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })),
      ),
    );
    const waterfallMat = this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: { uTime: this.riverUniforms.uTime },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float flow = sin(vUv.y * 28.0 + uTime * 9.5 + sin(vUv.x * 16.0) * 1.4) * 0.5 + 0.5;
            float streaks = smoothstep(0.62, 0.95, flow);
            float foamBottom = smoothstep(0.24, 0.0, vUv.y);
            float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
            vec3 col = mix(vec3(0.14, 0.76, 0.96), vec3(0.95, 0.99, 1.0), clamp(streaks * 0.65 + foamBottom * 0.85, 0.0, 1.0));
            gl_FragColor = vec4(col, edge * 0.92);
          }
        `,
      }),
    );
    const wfCurtain = new THREE.Mesh(this.track(new THREE.PlaneGeometry(11.5, 25)), waterfallMat);
    wfCurtain.position.set(0, 12.2, 0.5);
    wfGroup.add(wfCurtain);
    this.biomeGroups.canyon.add(wfGroup);

    // Consolidated UV-Scrolling PBR Trail + Carved Stone Curbs (2 draw calls total!)
    for (const tex of Object.values(this.textures.biomeTrails)) {
      tex.repeat.set(1, 16);
    }
    this.textures.trailBump.repeat.set(1, 16);
    this.textures.trailRoughness.repeat.set(1, 16);
    this.roadMat = this.track(
      new THREE.MeshStandardMaterial({
        map: this.textures.biomeTrails.canyon,
        bumpMap: this.textures.trailBump,
        bumpScale: 0.055,
        roughnessMap: this.textures.trailRoughness,
        roughness: 0.86,
        metalness: 0.04,
      }),
    );
    const roadMesh = new THREE.Mesh(this.track(new THREE.PlaneGeometry(8.6, TRACK_LENGTH)), this.roadMat);
    roadMesh.rotation.x = -Math.PI * 0.5;
    roadMesh.position.set(0, 0, 16 - TRACK_LENGTH * 0.5);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    this.textures.stoneColor.repeat.set(1, 22);
    this.textures.stoneBump.repeat.set(1, 22);
    this.textures.stoneRoughness.repeat.set(1, 22);
    this.curbMat = this.track(
      new THREE.MeshStandardMaterial({
        map: this.textures.stoneColor,
        bumpMap: this.textures.stoneBump,
        bumpScale: 0.09,
        roughnessMap: this.textures.stoneRoughness,
        roughness: 0.86,
        metalness: 0.05,
      }),
    );
    const leftCurb = new THREE.BoxGeometry(0.58, 0.36, TRACK_LENGTH);
    leftCurb.translate(-4.58, 0.04, 16 - TRACK_LENGTH * 0.5);
    const rightCurb = new THREE.BoxGeometry(0.58, 0.36, TRACK_LENGTH);
    rightCurb.translate(4.58, 0.04, 16 - TRACK_LENGTH * 0.5);
    const mergedCurbs = this.track(mergeGeometries([leftCurb, rightCurb], false)!);
    leftCurb.dispose();
    rightCurb.dispose();
    const curbMesh = new THREE.Mesh(mergedCurbs, this.curbMat);
    curbMesh.receiveShadow = true;
    this.scene.add(curbMesh);

    // Consolidated Floating Fantasy Sky Islands + Glowing Crystals (Canyon biome, 1 draw call!)
    const islandGeo = this.track(
      mergeColoredGeos([
        { geo: createJaggedBoulderGeometry(), color: 0x8d8276, pos: [0, -2.2, 0], scale: [4.1, 5.2, 3.8] },
        { geo: new THREE.CylinderGeometry(4.5, 4.1, 1.1, 8), color: 0x52cc5c, pos: [0, 0.7, 0] },
        { geo: createPuffyCanopyGeometry('autumn'), color: 0xf97316, pos: [-1.2, 0.2, 0.3], scale: [0.55, 0.55, 0.55] },
        { geo: new THREE.OctahedronGeometry(0.95, 0), color: 0x38bdf8, pos: [1.5, 2.0, -0.5] },
      ]),
    );
    this.floatingIslandInst = new THREE.InstancedMesh(
      islandGeo,
      this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true })),
      this.floatingIslandSlots.length,
    );
    this.floatingIslandInst.frustumCulled = false;
    this.syncFloatingIslands(0);
    this.biomeGroups.canyon.add(this.floatingIslandInst);
  }

  private syncFloatingIslands(dt: number): void {
    const t = performance.now() * 0.0014;
    for (let i = 0; i < this.floatingIslandSlots.length; i++) {
      const isl = this.floatingIslandSlots[i];
      isl.rot += dt * 0.06;
      const y = isl.baseY + Math.sin(t + isl.phase) * 1.15;
      this.dummy.position.set(isl.x, y, isl.z);
      this.dummy.rotation.set(0, isl.rot, 0);
      this.dummy.scale.setScalar(isl.s);
      this.dummy.updateMatrix();
      this.floatingIslandInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.floatingIslandInst.instanceMatrix.needsUpdate = true;
  }

  /**
   * Zero-Lag Lush Multi-Blade Grass Tuft Shader (3,600 tufts = 10,800 curved blades in 1 Draw Call,
   * 100% GPU Wind Wave + Infinite Treadmill Scrolling + FogExp2!).
   */
  private buildStylizedInstancedGrass(): THREE.InstancedMesh {
    const tuftGeo = this.track(createMultiBladeGrassTuftGeometry());
    const grassMat = this.track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: this.grassUniforms,
        vertexShader: `
          uniform float uTime;
          uniform float uScrollZ;
          uniform float uTrackLen;
          varying float vHeight;
          varying float vPhase;
          varying float vFogDepth;

          void main() {
            vHeight = uv.y;
            vPhase = uv.x;
            vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float wrappedZ = mod(instOrigin.z + uScrollZ + uTrackLen - 18.0, uTrackLen) - (uTrackLen - 18.0);
            float deltaZ = wrappedZ - instOrigin.z;

            vec3 localPos = position;
            float sway = sin(uTime * 3.0 + instOrigin.x * 0.42 + wrappedZ * 0.16 + vPhase * 4.5) * 0.24 * (uv.y * uv.y);
            float gust = cos(uTime * 1.85 + wrappedZ * 0.09 + vPhase * 2.0) * 0.11 * (uv.y * uv.y);
            localPos.x += sway;
            localPos.z += gust;

            vec4 worldPos = instanceMatrix * vec4(localPos, 1.0);
            worldPos.z += deltaZ;

            vec4 mvPosition = viewMatrix * worldPos;
            vFogDepth = -mvPosition.z;
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform vec3 uBaseColor;
          uniform vec3 uTipColor;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying float vHeight;
          varying float vPhase;
          varying float vFogDepth;

          void main() {
            vec3 col = mix(uBaseColor, uTipColor, smoothstep(0.06, 0.94, vHeight));
            // Subtle warm golden sunlight rim glaze on upper curved tips
            col += vec3(0.18, 0.16, 0.04) * smoothstep(0.68, 1.0, vHeight) * (0.7 + 0.3 * vPhase);
            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );

    const inst = new THREE.InstancedMesh(tuftGeo, grassMat, GRASS_MAX_COUNT);
    inst.frustumCulled = false;

    for (let i = 0; i < GRASS_MAX_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      // Concentrate lush grass tufts along both track shoulders + wider sunlit meadow (avoiding river channel x=11..24)
      const nearShoulder = i % 3 === 0;
      const x =
        side < 0
          ? nearShoulder
            ? -4.85 - Math.random() * 4.2
            : -8.6 - Math.random() * 14.0
          : nearShoulder
            ? 4.85 + Math.random() * 3.8
            : Math.random() < 0.62
              ? 8.2 + Math.random() * 2.5
              : 24.4 + Math.random() * 10.0;
      const z = 18 - Math.random() * TRACK_LENGTH;
      const scaleY = nearShoulder ? 0.65 + Math.random() * 0.65 : 0.85 + Math.random() * 0.95;
      const scaleX = 0.85 + Math.random() * 0.65;
      this.dummy.position.set(x, -0.14, z);
      this.dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      this.dummy.scale.set(scaleX, scaleY, scaleX);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.biomeGroups.canyon.add(inst);
    return inst;
  }

  /**
   * 520 Cheerful White & Sunny-Yellow Wildflower Clumps (1 Draw Call, 100% GPU Wind + Scrolling!)
   */
  private buildWildflowerClumps(): THREE.InstancedMesh {
    const geo = this.track(createWildflowerClumpGeometry());
    const mat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: this.grassUniforms.uTime,
          uScrollZ: this.grassUniforms.uScrollZ,
          uTrackLen: this.grassUniforms.uTrackLen,
          uFogColor: this.grassUniforms.uFogColor,
          uFogDensity: this.grassUniforms.uFogDensity,
        },
        vertexShader: `
          attribute vec3 color;
          uniform float uTime;
          uniform float uScrollZ;
          uniform float uTrackLen;
          varying vec3 vColor;
          varying float vFogDepth;

          void main() {
            vColor = color;
            vec3 instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float wrappedZ = mod(instOrigin.z + uScrollZ + uTrackLen - 18.0, uTrackLen) - (uTrackLen - 18.0);
            float deltaZ = wrappedZ - instOrigin.z;

            vec3 localPos = position;
            float sway = sin(uTime * 2.8 + instOrigin.x * 0.5 + wrappedZ * 0.2) * 0.14 * clamp(localPos.y * 2.0, 0.0, 1.0);
            localPos.x += sway;

            vec4 worldPos = instanceMatrix * vec4(localPos, 1.0);
            worldPos.z += deltaZ;

            vec4 mvPosition = viewMatrix * worldPos;
            vFogDepth = -mvPosition.z;
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec3 vColor;
          varying float vFogDepth;

          void main() {
            // Convert linear vertex color subtly brighter for crisp sunlit Nintendo petals
            vec3 col = pow(vColor, vec3(0.88)) * 1.08;
            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );

    const inst = new THREE.InstancedMesh(geo, mat, WILDFLOWER_MAX_COUNT);
    inst.frustumCulled = false;

    for (let i = 0; i < WILDFLOWER_MAX_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x =
        side < 0
          ? -5.1 - Math.random() * 14.0
          : Math.random() < 0.78
            ? 5.1 + Math.random() * 5.2
            : 24.5 + Math.random() * 7.5;
      const z = 18 - Math.random() * TRACK_LENGTH;
      const s = 0.8 + Math.random() * 0.6;
      this.dummy.position.set(x, -0.14, z);
      this.dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.biomeGroups.canyon.add(inst);
    return inst;
  }

  /**
   * 54 Lush Multi-Cluster Puffy Stylized Ring Fit Trees across 3 vibrant sunlit palettes
   * (Emerald-Lime, Autumn-Orange, Vibrant-Coral) — 1 single InstancedMesh Draw Call per palette (3 total)!
   */
  private buildStylizedInstancedTrees(): void {
    const palettes = ['lime', 'autumn', 'coral'] as const;
    const perPalette = 18;
    const sharedMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.84,
        metalness: 0.04,
      }),
    );

    palettes.forEach((pal, pIdx) => {
      const geo = this.track(createMergedStylizedTreeGeometry(pal));
      const inst = new THREE.InstancedMesh(geo, sharedMat, perPalette);
      inst.receiveShadow = true;
      inst.frustumCulled = false;

      const slots: ScenerySlot[] = [];
      for (let i = 0; i < perPalette; i++) {
        const globalIdx = i * 3 + pIdx;
        const side = globalIdx % 2 === 0 ? -1 : 1;
        const isDistant = globalIdx % 4 === 0;
        const x = isDistant
          ? side < 0
            ? -18.5 - Math.random() * 13.0
            : 26.0 + Math.random() * 12.0
          : side < 0
            ? -7.8 - Math.random() * 8.2
            : 7.3 + Math.random() * 2.8;
        const z = 14 - (globalIdx / (perPalette * 3)) * TRACK_LENGTH + (Math.random() - 0.5) * 3.2;
        const scale = isDistant ? 1.28 + Math.random() * 0.58 : 0.88 + Math.random() * 0.46;
        slots.push({ x, y: -0.1, z, scale, rotY: Math.random() * Math.PI * 2 });
      }
      this.biomeGroups.canyon.add(inst);
      this.biomeScrollingLayers.canyon.push({ mesh: inst, slots });
    });
  }

  private buildFloweringBushes(): THREE.InstancedMesh {
    const geo = this.track(createFloweringBushGeometry());
    const mat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
    const inst = new THREE.InstancedMesh(geo, mat, BUSH_COUNT);
    inst.receiveShadow = true;
    inst.frustumCulled = false;

    for (let i = 0; i < BUSH_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (5.4 + Math.random() * 4.2);
      const z = 14 - Math.random() * TRACK_LENGTH;
      const scale = 0.72 + Math.random() * 0.62;
      const rot = Math.random() * Math.PI * 2;
      this.bushPositions.push({ x, z, scale, rot });
    }
    this.biomeGroups.canyon.add(inst);
    this.syncBushInstances(inst);
    return inst;
  }

  private syncBushInstances(inst: THREE.InstancedMesh): void {
    for (let i = 0; i < BUSH_COUNT; i++) {
      const b = this.bushPositions[i];
      this.dummy.position.set(b.x, -0.08, b.z);
      this.dummy.rotation.set(0, b.rot, 0);
      this.dummy.scale.setScalar(b.scale);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  private buildJaggedBoulders(): THREE.InstancedMesh {
    const geo = this.track(createJaggedBoulderGeometry());
    const mat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        flatShading: true,
      }),
    );
    const inst = new THREE.InstancedMesh(geo, mat, BOULDER_COUNT);
    inst.receiveShadow = true;
    inst.frustumCulled = false;

    for (let i = 0; i < BOULDER_COUNT; i++) {
      const isBigCliff = i % 2 === 0;
      const side = i % 4 < 2 ? -1 : 1;
      const x = isBigCliff
        ? side < 0
          ? -22 - (i % 3) * 3.2
          : 31 + (i % 2) * 3.5
        : side < 0
          ? -6.6 - Math.random() * 2.5
          : 6.4 + Math.random() * 1.8;
      const z = 12 - (i / BOULDER_COUNT) * TRACK_LENGTH;
      const sx = isBigCliff ? 5.8 + (i % 3) * 1.4 : 0.85 + Math.random() * 0.7;
      const sy = isBigCliff ? 6.8 + (i % 2) * 2.2 : 0.75 + Math.random() * 0.6;
      const sz = isBigCliff ? 5.2 + (i % 3) * 1.2 : 0.85 + Math.random() * 0.6;
      const y = isBigCliff ? sy * 0.48 : sy * 0.35;
      this.boulderPositions.push({ x, y, z, sx, sy, sz, rot: i * 1.1 });
    }
    this.biomeGroups.canyon.add(inst);
    this.syncBoulderInstances(inst);
    return inst;
  }

  private syncBoulderInstances(inst: THREE.InstancedMesh): void {
    for (let i = 0; i < BOULDER_COUNT; i++) {
      const b = this.boulderPositions[i];
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(0, b.rot, 0);
      this.dummy.scale.set(b.sx, b.sy, b.sz);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  /**
   * Mounts grand ancient watchtower landmarks + CC0 .glb architectural & wildlife props
   * (ruins arches, ring statues, camp tents, crates, treasure chests, and animated soaring parrot)
   * consolidated into single-draw-call InstancedMeshes!
   */
  private buildRealGltfSceneryAndLandmarks(assets: LoadedAssets): void {
    const registerLayer = (mesh: THREE.InstancedMesh | null, slots: ScenerySlot[]) => {
      if (!mesh) return;
      mesh.frustumCulled = false;
      this.biomeGroups.canyon.add(mesh);
      this.biomeScrollingLayers.canyon.push({ mesh, slots });
    };

    // 1. Towering Ancient Stone & Wood Watchtowers w/ ivy & orange pennants (4 grand landmarks = 1 draw call!)
    const watchtowerGeo = this.track(createMergedWatchtowerGeometry());
    const watchtowerMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.04,
      }),
    );
    const watchtowerInst = new THREE.InstancedMesh(watchtowerGeo, watchtowerMat, 4);
    watchtowerInst.receiveShadow = true;
    const watchtowerSlots: ScenerySlot[] = [
      { x: -16.8, y: -0.15, z: -48, scale: 1.15, rotY: 0.55 },
      { x: 28.5, y: -0.15, z: -86, scale: 1.25, rotY: -0.7 },
      { x: -17.5, y: -0.15, z: -124, scale: 1.1, rotY: 0.42 },
      { x: 27.8, y: -0.15, z: -158, scale: 1.2, rotY: -0.52 },
    ];
    registerLayer(watchtowerInst, watchtowerSlots);

    // 2. CC0 Kenney Ancient Stone Ruin Arches (4 tall arches = 1 draw call!)
    const ruinsSlots: ScenerySlot[] = [
      { x: -12.8, y: -0.1, z: -26, scale: 1.12, rotY: 0.45 },
      { x: -13.8, y: -0.1, z: -78, scale: 1.16, rotY: 0.28 },
      { x: 25.8, y: -0.1, z: -54, scale: 1.12, rotY: -0.58 },
      { x: -12.9, y: -0.1, z: -136, scale: 1.08, rotY: 0.52 },
    ];
    registerLayer(buildInstancedGltfAsset(assets.models.ruinsArch, 4, 9.2, this.disposables), ruinsSlots);

    // 4. CC0 Kenney Ring Landmark Statues (6 roadside pillars = 1 draw call!) + Floating Glowing Rings (1 draw call!)
    const statueSlots: ScenerySlot[] = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * 5.75;
      const z = -14 - i * 29;
      statueSlots.push({ x, y: -0.05, z, scale: 1.0, rotY: side < 0 ? 0.4 : -0.4 });
      this.landmarkRingSlots.push({ x, y: 4.55, z, phase: i * 1.1 });
    }
    registerLayer(buildInstancedGltfAsset(assets.models.statueRing, 6, 3.8, this.disposables), statueSlots);

    this.landmarkRingMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xe0f7ff,
        emissiveIntensity: 1.85,
        roughness: 0.12,
      }),
    );
    const ringEmblemGeo = this.track(
      mergeColoredGeos([
        { geo: new THREE.TorusGeometry(0.52, 0.095, 8, 22), color: 0xffffff },
        { geo: new THREE.OctahedronGeometry(0.18, 0), color: 0xffffff },
      ]),
    );
    this.landmarkRingsInst = new THREE.InstancedMesh(ringEmblemGeo, this.landmarkRingMat, 6);
    this.landmarkRingsInst.frustumCulled = false;
    this.landmarkRingsInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.biomeGroups.canyon.add(this.landmarkRingsInst);

    // 5. CC0 Kenney Adventurer Camp Tents (4 tents = 1 draw call!)
    const tentSlots: ScenerySlot[] = [
      { x: -10.8, y: -0.1, z: -42, scale: 1.0, rotY: 0.6 },
      { x: -11.4, y: -0.1, z: -104, scale: 1.05, rotY: 0.4 },
      { x: 25.2, y: -0.1, z: -32, scale: 1.0, rotY: -0.9 },
      { x: 25.8, y: -0.1, z: -120, scale: 1.1, rotY: -0.7 },
    ];
    registerLayer(buildInstancedGltfAsset(assets.models.tentCamp, 4, 3.1, this.disposables), tentSlots);

    // 6. CC0 Kenney Wooden Crates (12 roadside crates = 1 draw call — was 225 draw calls!)
    const crateSlots: ScenerySlot[] = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const baseZ = -22 - i * 28;
      crateSlots.push(
        { x: side * 5.95, y: -0.05, z: baseZ, scale: 1.0, rotY: 0.25 },
        { x: side * 6.85, y: -0.05, z: baseZ + 0.55, scale: 0.85, rotY: -0.35 },
      );
    }
    registerLayer(buildInstancedGltfAsset(assets.models.crate, 12, 1.15, this.disposables), crateSlots);

    // 7. CC0 Kenney Treasure Chests (5 glowing roadside chests = 1 draw call!)
    const chestSlots: ScenerySlot[] = [];
    for (let i = 0; i < 5; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      chestSlots.push({
        x: side * 6.1,
        y: -0.05,
        z: -34 - i * 33,
        scale: 1.0,
        rotY: side < 0 ? 0.55 : -0.55,
      });
    }
    registerLayer(buildInstancedGltfAsset(assets.models.chest, 5, 1.05, this.disposables), chestSlots);

    // 8. CC0 Three.js Animated Soaring Parrot flying overhead in the canyon sky (1 draw call!)
    if (assets.models.parrot) {
      const parrot = assets.models.parrot.scene;
      parrot.scale.setScalar(0.032);
      parrot.position.set(-8, 12, -26);
      this.biomeGroups.canyon.add(parrot);
      this.parrotRoot = parrot;
      if (assets.models.parrot.animations.length > 0) {
        this.parrotMixer = new THREE.AnimationMixer(parrot);
        this.parrotMixer.clipAction(assets.models.parrot.animations[0]).play();
      }
    }

    this.syncBiomeLayers('canyon');
  }

  /**
   * Builds rich, console-grade stylized 3D environments for Glacier Adventure,
   * Volcano Adventure, and Galaxy Track (each under 10 extra draw calls via InstancedMesh!).
   */
  private buildGlacierVolcanoGalaxyBiomes(): void {
    const addBiomeLayer = (
      worldId: WorldThemeId,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      slots: ScenerySlot[],
    ) => {
      const inst = new THREE.InstancedMesh(this.track(geo), this.track(mat), slots.length);
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      this.biomeGroups[worldId].add(inst);
      this.biomeScrollingLayers[worldId].push({ mesh: inst, slots });
    };

    // ==================== 1. GLACIER ADVENTURE BIOME (冰川滑道) ====================
    // Shimmering Stylized Aurora Borealis Ribbon high in the arctic sky (1 draw call)
    const aurora = createAuroraRibbonMesh(this.riverUniforms.uTime);
    this.biomeGroups.glacier.add(aurora);

    // Towering Frozen Waterfall + Glowing Blue Ice Cave Tunnel on the horizon (2 draw calls)
    const glacierVista = createGlacierWaterfallAndCaveGroup(this.riverUniforms.uTime);
    this.biomeGroups.glacier.add(glacierVista);

    // 36 Multi-Tiered Snow-Laden Pine Trees (1 draw call)
    const pineSlots: ScenerySlot[] = [];
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const isDistant = i % 3 === 0;
      const x = isDistant
        ? side < 0
          ? -17 - Math.random() * 14
          : 25 + Math.random() * 12
        : side < 0
          ? -7.6 - Math.random() * 7.5
          : 7.4 + Math.random() * 3.0;
      const z = 14 - (i / 36) * TRACK_LENGTH;
      pineSlots.push({
        x,
        y: -0.1,
        z,
        scale: isDistant ? 1.3 + Math.random() * 0.55 : 0.85 + Math.random() * 0.45,
        rotY: Math.random() * Math.PI * 2,
      });
    }
    addBiomeLayer(
      'glacier',
      createSnowPineTreeGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.04 }),
      pineSlots,
    );

    // 4 Monumental Translucent Frozen Ice Arches w/ icicles, cyan >>> boost chevrons & hanging icy rings (1 draw call)
    const iceArchSlots: ScenerySlot[] = [
      { x: 0, y: -0.1, z: -26, scale: 1.0, rotY: 0 },
      { x: 0, y: -0.1, z: -70, scale: 1.06, rotY: 0 },
      { x: 0, y: -0.1, z: -114, scale: 1.02, rotY: 0 },
      { x: 0, y: -0.1, z: -158, scale: 1.08, rotY: 0 },
    ];
    addBiomeLayer(
      'glacier',
      createFrozenIceArchGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.16,
        metalness: 0.12,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.24,
        flatShading: true,
      }),
      iceArchSlots,
    );

    // 14 Cozy Glacier Landmarks: Penguins, Snow Rabbits, Snowflake Signposts, Snow Fences & Amber Lanterns (1 draw call)
    const glacierPropSlots: ScenerySlot[] = [];
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      glacierPropSlots.push({
        x: side * (6.2 + (i % 2) * 1.1),
        y: -0.1,
        z: 10 - (i / 14) * TRACK_LENGTH,
        scale: 0.92 + (i % 3) * 0.1,
        rotY: side < 0 ? 0.22 : -0.22,
      });
    }
    addBiomeLayer(
      'glacier',
      createGlacierCrystalAndLanternGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.28,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.14,
        flatShading: true,
      }),
      glacierPropSlots,
    );

    // 4 Wooden Rope-and-Plank Suspension Bridges spanning the Glacial River + Floating Ice Floes (1 draw call)
    const glacierBridgeSlots: ScenerySlot[] = [
      { x: 17.5, y: -0.05, z: -22, scale: 1.0, rotY: 0 },
      { x: 17.5, y: -0.05, z: -66, scale: 1.0, rotY: 0 },
      { x: 17.5, y: -0.05, z: -110, scale: 1.0, rotY: 0 },
      { x: 17.5, y: -0.05, z: -154, scale: 1.0, rotY: 0 },
    ];
    addBiomeLayer(
      'glacier',
      createGlacierBridgeAndFloesGeometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, flatShading: true }),
      glacierBridgeSlots,
    );
    this.syncBiomeLayers('glacier');

    // ==================== 2. VOLCANO ADVENTURE BIOME (火山遺跡) ====================
    // Massive Erupting Volcano Cone w/ molten fissures & sunlit billowing smoke plume (1 draw call)
    const craterMesh = new THREE.Mesh(
      this.track(createVolcanoCraterVistaGeometry()),
      this.track(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.82,
          emissive: 0x9a3412,
          emissiveIntensity: 0.3,
          flatShading: true,
        }),
      ),
    );
    craterMesh.position.set(-14, -2, -128);
    this.biomeGroups.volcano.add(craterMesh);

    // Flowing Lava Waterfall cascading into the glowing magma river (2 draw calls)
    const lavaWf = createVolcanoLavaWaterfallGroup(this.riverUniforms.uTime);
    this.biomeGroups.volcano.add(lavaWf);

    // 4 Weathered Stone Arch Bridges + Rustic Wooden Scaffolding Towers + Overhead Stars & Rings (1 draw call)
    const volcanoArchSlots: ScenerySlot[] = [
      { x: 0, y: -0.1, z: -30, scale: 1.0, rotY: 0 },
      { x: 0, y: -0.1, z: -74, scale: 1.05, rotY: 0 },
      { x: 0, y: -0.1, z: -118, scale: 1.0, rotY: 0 },
      { x: 0, y: -0.1, z: -162, scale: 1.06, rotY: 0 },
    ];
    addBiomeLayer(
      'volcano',
      createVolcanoArchAndScaffoldGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        emissive: 0xd97706,
        emissiveIntensity: 0.16,
        flatShading: true,
      }),
      volcanoArchSlots,
    );

    // 16 Tiered Hexagonal Basalt Columns, Floating Volcanic Rock Islands & Glowing >>> Boost Chevrons (1 draw call)
    const basaltSlots: ScenerySlot[] = [];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      basaltSlots.push({
        x: side < 0 ? -11.5 - (i % 3) * 3.0 : 25.5 + (i % 3) * 3.0,
        y: -0.2,
        z: 10 - (i / 16) * TRACK_LENGTH,
        scale: 0.95 + (i % 3) * 0.22,
        rotY: side < 0 ? 0.15 : Math.PI - 0.15,
      });
    }
    addBiomeLayer(
      'volcano',
      createHexBasaltColumnsGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.74,
        emissive: 0xea580c,
        emissiveIntensity: 0.2,
        flatShading: true,
      }),
      basaltSlots,
    );

    // 22 Roadside Steam/Geyser Vents, Obsidian Boulders, Magma Crystals & Volcanic Ferns (1 draw call)
    const volcanoPropSlots: ScenerySlot[] = [];
    for (let i = 0; i < 22; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      volcanoPropSlots.push({
        x: side < 0 ? -6.3 - (i % 3) * 1.4 : 6.1 + (i % 3) * 1.3,
        y: -0.1,
        z: 12 - (i / 22) * TRACK_LENGTH,
        scale: 0.88 + (i % 3) * 0.15,
        rotY: i * 1.15,
      });
    }
    addBiomeLayer(
      'volcano',
      createVolcanicPropsGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.62,
        emissive: 0xf97316,
        emissiveIntensity: 0.22,
        flatShading: true,
      }),
      volcanoPropSlots,
    );
    this.syncBiomeLayers('volcano');

    // ==================== 3. GALAXY / STARLIGHT TRACK BIOME (星空跑道) ====================
    // Massive Tilted Rotating Spiral Galaxy in deep space background (1 draw call)
    this.biomeGroups.galaxy.add(createSpiralGalaxyVistaMesh(this.riverUniforms.uTime));

    // Multi-layered Twinkling Cosmic Starfield (420 stars in 1 Points draw call)
    this.biomeGroups.galaxy.add(createTwinklingStarfieldPoints(this.riverUniforms.uTime));

    // Monumental Ornate Cosmic Stone Gateway w/ Swirling Cyan/Violet Warp Portal + Domed Observatory (2 draw calls)
    this.biomeGroups.galaxy.add(createGalaxyPortalVistaGroup(this.riverUniforms.uTime));

    // Dynamic Streaking Blue-White Comet across the cosmic sky (1 draw call)
    this.galaxyComet = createGalaxyCometMesh();
    this.biomeGroups.galaxy.add(this.galaxyComet);

    // Stylized Ringed Gas-Giant Planets (warm gold Saturn + cool teal planet + golden moon, 1 draw call)
    const planetMesh = new THREE.Mesh(
      this.track(createRingedPlanetVistaGeometry()),
      this.track(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.32,
          emissive: 0x6366f1,
          emissiveIntensity: 0.36,
        }),
      ),
    );
    planetMesh.position.set(24, 34, -125);
    this.biomeGroups.galaxy.add(planetMesh);

    // 18 Floating Crystal Rock Islands, Observatory Columns, Golden Grind Rails & Star Boost Pads (1 draw call)
    const galaxyPropSlots: ScenerySlot[] = [];
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      galaxyPropSlots.push({
        x: side * (6.8 + (i % 3) * 2.1),
        y: -0.1,
        z: 12 - (i / 18) * TRACK_LENGTH,
        scale: 0.92 + (i % 3) * 0.16,
        rotY: side < 0 ? 0 : Math.PI,
      });
    }
    addBiomeLayer(
      'galaxy',
      createStarPillarAndFloraGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.24,
        metalness: 0.25,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.34,
        flatShading: true,
      }),
      galaxyPropSlots,
    );
    this.syncBiomeLayers('galaxy');
  }

  private syncBiomeLayers(worldId: WorldThemeId): void {
    const layers = this.biomeScrollingLayers[worldId];
    for (const layer of layers) {
      for (let i = 0; i < layer.slots.length; i++) {
        const s = layer.slots[i];
        this.dummy.position.set(s.x, s.y, s.z);
        this.dummy.rotation.set(0, s.rotY, 0);
        this.dummy.scale.setScalar(s.scale);
        this.dummy.updateMatrix();
        layer.mesh.setMatrixAt(i, this.dummy.matrix);
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private buildInstancedCoins(): THREE.InstancedMesh {
    const coinGeo = this.track(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 14));
    coinGeo.rotateX(Math.PI * 0.5);
    const coinMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xd97706,
        emissiveIntensity: 0.48,
        metalness: 0.68,
        roughness: 0.2,
      }),
    );
    const inst = new THREE.InstancedMesh(coinGeo, coinMat, COIN_POOL_SIZE);
    inst.castShadow = false;
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Chunky glossy 3D Nintendo-style Star Collectibles for Starlight/Galaxy biome!
    const starGeo = this.track(createCollectibleStarGeometry());
    const starMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.55,
        metalness: 0.38,
        roughness: 0.18,
      }),
    );
    this.starCoinInst = new THREE.InstancedMesh(starGeo, starMat, COIN_POOL_SIZE);
    this.starCoinInst.castShadow = false;
    this.starCoinInst.frustumCulled = false;
    this.starCoinInst.visible = false;
    this.starCoinInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.starCoinInst);

    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      this.coins.push({
        active: false,
        lane: 1,
        x: 0,
        y: -20,
        z: 20,
        spinOffset: i * 0.4,
      });
    }
    this.scene.add(inst);
    return inst;
  }

  private createObstacle(kind: 'hurdle' | 'overhead'): ObstacleItem {
    const group = new THREE.Group();
    const mergedGeo = this.track(
      kind === 'hurdle'
        ? mergeColoredGeos([
            { geo: new THREE.BoxGeometry(0.18, 0.95, 0.18), color: 0xa16207, pos: [-0.92, 0.48, 0] },
            { geo: new THREE.BoxGeometry(0.18, 0.95, 0.18), color: 0xa16207, pos: [0.92, 0.48, 0] },
            { geo: new THREE.BoxGeometry(2.05, 0.34, 0.24), color: 0xfacc15, pos: [0, 0.78, 0] },
          ])
        : mergeColoredGeos([
            { geo: new THREE.CylinderGeometry(0.14, 0.16, 3.1, 8), color: 0xa16207, pos: [-1.05, 1.55, 0] },
            { geo: new THREE.CylinderGeometry(0.14, 0.16, 3.1, 8), color: 0xa16207, pos: [1.05, 1.55, 0] },
            { geo: new THREE.BoxGeometry(2.38, 0.78, 0.48), color: 0x0284c7, pos: [0, 2.02, 0] },
            { geo: new THREE.BoxGeometry(1.7, 0.16, 0.54), color: 0xfef08a, pos: [0, 1.84, 0] },
          ]),
    );
    const mat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.48,
      }),
    );
    const mesh = new THREE.Mesh(mergedGeo, mat);
    group.add(mesh);

    group.visible = false;
    this.scene.add(group);
    return { group, kind, lane: 1, z: 30, active: false, hit: false };
  }

  private createRainbowGateSet(): ActiveQuizGate {
    const group = new THREE.Group();
    const gateColors = [0x38bdf8, 0xfacc15, 0xf43f5e];

    // 1. All 3 gate frames merged into 1 single vertex-colored mesh (1 draw call!)
    const frameParts: Array<{ geo: THREE.BufferGeometry; color: number; pos: [number, number, number] }> = [];
    for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
      const lx = LANE_X[laneIdx];
      const hex = gateColors[laneIdx];
      frameParts.push(
        { geo: new THREE.CylinderGeometry(0.18, 0.22, 3.6, 10), color: hex, pos: [lx - 1.05, 1.8, 0] },
        { geo: new THREE.CylinderGeometry(0.18, 0.22, 3.6, 10), color: hex, pos: [lx + 1.05, 1.8, 0] },
        { geo: new THREE.BoxGeometry(2.35, 0.36, 0.36), color: hex, pos: [lx, 3.62, 0] },
      );
    }
    const framesMesh = new THREE.Mesh(
      this.track(mergeColoredGeos(frameParts)),
      this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.18 })),
    );
    group.add(framesMesh);

    // 2. Unified 3-lane shimmering Rainbow Energy Curtain Shader (1 draw call instead of 3!)
    const curtainTime = { value: 0 };
    const curtainMat = this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        uniforms: { uTime: curtainTime },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            // Map across 3 lanes spanning [-3.55..+3.55] -> 7.1 units wide
            float wx = (vUv.x - 0.5) * 7.1;
            float d0 = abs(wx + 2.5);
            float d1 = abs(wx);
            float d2 = abs(wx - 2.5);
            float m0 = smoothstep(1.04, 0.86, d0);
            float m1 = smoothstep(1.04, 0.86, d1);
            float m2 = smoothstep(1.04, 0.86, d2);
            float mask = max(m0, max(m1, m2));
            if (mask < 0.02) discard;

            vec3 c0 = vec3(0.22, 0.74, 0.97);
            vec3 c1 = vec3(0.98, 0.80, 0.08);
            vec3 c2 = vec3(0.96, 0.25, 0.37);
            vec3 baseCol = m0 > 0.5 ? c0 : (m1 > 0.5 ? c1 : c2);
            float band = sin(vUv.y * 18.0 - uTime * 7.0) * 0.5 + 0.5;
            vec3 col = mix(baseCol, vec3(1.0), band * 0.36);
            float alpha = (0.28 + band * 0.22) * mask;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );
    const curtainMesh = new THREE.Mesh(this.track(new THREE.PlaneGeometry(7.1, 3.2)), curtainMat);
    curtainMesh.position.set(0, 1.75, 0);
    group.add(curtainMesh);

    // 3. Unified 3-lane Answer Badges Canvas Plane (1 draw call instead of 3!)
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const badgeMesh = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(7.25, 1.15)),
      this.track(new THREE.MeshBasicMaterial({ map: texture, transparent: true })),
    );
    badgeMesh.position.set(0, 2.35, 0.24);
    group.add(badgeMesh);

    group.visible = false;
    this.scene.add(group);

    return {
      group,
      question: {
        id: 0,
        a: 2,
        b: 3,
        product: 6,
        mode: 'standard',
        prompt: '2 × 3 = ?',
        fullEquation: '2 × 3 = 6',
        explanation: '',
        correctValue: 6,
        choices: [4, 6, 8],
        correctLane: 1,
        isReview: false,
        isBossUltimate: false,
        isWordProblem: false,
      },
      z: 40,
      resolved: true,
      panel: { canvas, ctx, texture },
      curtainTime,
    };
  }

  private paintGateChoices(gate: ActiveQuizGate, q: MathQuestion): void {
    const fills = ['#0284c7', '#eab308', '#e11d48'];
    const shapes = ['▲', '●', '★'];
    const { ctx, canvas } = gate.panel;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Centers match LANE_X [-2.5, 0, +2.5] inside 7.25-unit wide plane -> [119, 384, 649]
    const centers = [119, 384, 649];
    const cardW = 212;
    const cardH = 140;

    for (let idx = 0; idx < 3; idx++) {
      const x = centers[idx] - cardW * 0.5;
      const y = 10;

      ctx.fillStyle = fills[idx];
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 26);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = idx === 1 ? '#1e293b' : '#ffffff';
      ctx.font = '900 32px "M PLUS Rounded 1c", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(shapes[idx], x + 18, y + 52);

      ctx.font = '900 72px "M PLUS Rounded 1c", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(q.choices[idx]), x + cardW * 0.56, y + 104);
    }

    gate.panel.texture.needsUpdate = true;
  }

  private buildLazyNumberBoss(externalBoss?: THREE.Object3D): THREE.Mesh {
    if (externalBoss) {
      const clone = externalBoss.clone();
      clone.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = false;
      });
      this.bossGroup.add(clone);
    } else {
      // Consolidated 1-draw-call Boss Body + 2 animated arms!
      const bossBodyGeo = this.track(
        mergeColoredGeos([
          { geo: new THREE.SphereGeometry(2.6, 18, 16), color: 0x7c3aed, pos: [0, 2.8, 0], scale: [1.1, 0.96, 0.92] },
          { geo: new THREE.SphereGeometry(1.75, 14, 12), color: 0xfde68a, pos: [0, 2.35, 1.45] },
          { geo: new THREE.SphereGeometry(0.46, 10, 10), color: 0xffffff, pos: [-0.88, 3.65, 2.02] },
          { geo: new THREE.SphereGeometry(0.46, 10, 10), color: 0xffffff, pos: [0.88, 3.65, 2.02] },
          { geo: new THREE.SphereGeometry(0.2, 8, 8), color: 0x0f172a, pos: [-0.88, 3.55, 2.42] },
          { geo: new THREE.SphereGeometry(0.2, 8, 8), color: 0x0f172a, pos: [0.88, 3.55, 2.42] },
          { geo: new THREE.BoxGeometry(0.95, 0.26, 0.5), color: 0x7c3aed, pos: [-0.88, 3.92, 2.15], rot: [0, 0, -0.22] },
          { geo: new THREE.BoxGeometry(0.95, 0.26, 0.5), color: 0x7c3aed, pos: [0.88, 3.92, 2.15], rot: [0, 0, 0.22] },
          { geo: new THREE.ConeGeometry(0.36, 1.1, 8), color: 0xfb923c, pos: [-1.45, 5.15, 0.2], rot: [0, 0, 0.38] },
          { geo: new THREE.ConeGeometry(0.36, 1.1, 8), color: 0xfb923c, pos: [1.45, 5.15, 0.2], rot: [0, 0, -0.38] },
          { geo: new THREE.CylinderGeometry(0.78, 0.62, 0.68, 6), color: 0xffd166, pos: [0, 5.45, 0.15] },
        ]),
      );
      this.bossSharedMat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
      const bossBody = new THREE.Mesh(bossBodyGeo, this.bossSharedMat);
      bossBody.castShadow = false;
      this.bossGroup.add(bossBody);

      const armMat = this.bossSharedMat;
      const armGeo = this.track(new THREE.CapsuleGeometry(0.48, 1.35, 6, 10));
      this.bossLeftArm.position.set(-2.75, 3.0, 0.3);
      const la = new THREE.Mesh(armGeo, armMat);
      la.rotation.z = 0.7;
      this.bossLeftArm.add(la);
      this.bossGroup.add(this.bossLeftArm);

      this.bossRightArm.position.set(2.75, 3.0, 0.3);
      const ra = new THREE.Mesh(armGeo, armMat);
      ra.rotation.z = -0.7;
      this.bossRightArm.add(ra);
      this.bossGroup.add(this.bossRightArm);
    }

    const shield = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(3.8, 18, 14)),
      this.track(
        new THREE.MeshBasicMaterial({
          color: 0xc084fc,
          transparent: true,
          opacity: 0.22,
          wireframe: true,
        }),
      ),
    );
    shield.position.set(0, 2.9, 0);
    this.bossGroup.add(shield);
    return shield;
  }

  private scrollEnvironment(dt: number, worldSpeed: number, comboStreak = 0): void {
    const dz = worldSpeed * dt;

    // 1. Scroll active biome trail, curb & ground PBR UVs smoothly (0 geometry movement!)
    const activeTrail = this.textures.biomeTrails[this.currentWorld];
    const trailOffset = (activeTrail.offset.y + (dz / TRACK_LENGTH) * 16) % 1;
    activeTrail.offset.y = trailOffset;
    this.textures.trailBump.offset.y = trailOffset;
    this.textures.trailRoughness.offset.y = trailOffset;

    const stoneOffset = (this.textures.stoneColor.offset.y + (dz / TRACK_LENGTH) * 22) % 1;
    this.textures.stoneColor.offset.y = stoneOffset;
    this.textures.stoneBump.offset.y = stoneOffset;
    this.textures.stoneRoughness.offset.y = stoneOffset;

    const activeGround = this.textures.biomeGrounds[this.currentWorld];
    const groundOffset = (activeGround.offset.y + (dz / 290) * 15) % 1;
    activeGround.offset.y = groundOffset;
    this.textures.meadowBump.offset.y = groundOffset;
    this.textures.meadowRoughness.offset.y = groundOffset;

    // 2. Scroll active biome instanced prop layers (zero wasted CPU on hidden biomes!)
    const layers = this.biomeScrollingLayers[this.currentWorld];
    for (const layer of layers) {
      for (const s of layer.slots) {
        s.z += dz;
        if (s.z > 20) s.z -= TRACK_LENGTH;
      }
    }
    this.syncBiomeLayers(this.currentWorld);

    // 3. Scroll instanced shaded cumulus clouds (shared across sky domes)
    for (const c of this.cloudSlots) {
      c.z += dz * 0.18;
      if (c.z > 25) c.z -= 160;
    }
    this.syncCloudInstances();

    // 4. Canyon-exclusive animated grass, landmark rings, floating islands, parrot, bushes & boulders
    if (this.currentWorld === 'canyon') {
      this.grassUniforms.uScrollZ.value = (this.grassUniforms.uScrollZ.value + dz) % TRACK_LENGTH;

      const now = performance.now() * 0.004;
      const rainbowPillars = comboStreak >= 5;
      if (rainbowPillars) {
        this.landmarkRingMat.emissive.setHSL((now * 0.22) % 1, 0.95, 0.58);
        this.landmarkRingMat.emissiveIntensity = 2.4;
      } else {
        this.landmarkRingMat.emissive.setHex(0xe0f7ff);
        this.landmarkRingMat.emissiveIntensity = 1.85;
      }
      for (let i = 0; i < this.landmarkRingSlots.length; i++) {
        const r = this.landmarkRingSlots[i];
        r.z += dz;
        if (r.z > 20) r.z -= TRACK_LENGTH;
        this.dummy.position.set(r.x, r.y + Math.sin(now + r.phase) * 0.16, r.z);
        this.dummy.rotation.set(0, now * (rainbowPillars ? 2.2 : 1.0) + r.phase, 0);
        this.dummy.scale.setScalar(rainbowPillars ? 1.25 : 1.0);
        this.dummy.updateMatrix();
        this.landmarkRingsInst.setMatrixAt(i, this.dummy.matrix);
      }
      this.landmarkRingsInst.instanceMatrix.needsUpdate = true;

      this.syncFloatingIslands(dt);

      if (this.parrotRoot) {
        this.parrotAngle += dt * 0.55;
        const px = Math.sin(this.parrotAngle) * 14;
        const py = 10.5 + Math.sin(this.parrotAngle * 2) * 1.8;
        const pz = -32 + Math.cos(this.parrotAngle) * 12;
        this.parrotRoot.position.set(px, py, pz);
        this.parrotRoot.rotation.y = Math.atan2(
          Math.cos(this.parrotAngle) * 14,
          -Math.sin(this.parrotAngle) * 12,
        );
        this.parrotMixer?.update(dt);
      }

      for (const b of this.bushPositions) {
        b.z += dz;
        if (b.z > 18) b.z -= TRACK_LENGTH;
      }
      this.syncBushInstances(this.bushInst);

      for (const r of this.boulderPositions) {
        r.z += dz;
        if (r.z > 22) r.z -= TRACK_LENGTH;
      }
      this.syncBoulderInstances(this.boulderInst);
    } else if (this.currentWorld === 'galaxy' && this.galaxyComet) {
      this.galaxyComet.position.x -= dt * 26;
      this.galaxyComet.position.y -= dt * 7;
      if (this.galaxyComet.position.x < -75) {
        this.galaxyComet.position.set(68, 42 + Math.random() * 14, -75 - Math.random() * 35);
      }
    }
  }

  private spawnRandomObstacle(): void {
    const lane = Math.floor(Math.random() * 3) as LaneIndex;
    const kind = Math.random() < 0.54 ? 'hurdle' : 'overhead';
    const pool = kind === 'hurdle' ? this.hurdlePool : this.overheadPool;
    const item = pool.acquire();
    item.lane = lane;
    item.z = -72;
    item.group.position.set(LANE_X[lane], 0, item.z);

    if (kind === 'hurdle') {
      this.spawnCoinRibbon(lane, -72, 3, 2.25);
    }
  }

  private updateObstacles(
    dt: number,
    worldSpeed: number,
    playerLane: LaneIndex,
    posture: PostureState,
  ): void {
    const dz = worldSpeed * dt;
    const stepPool = (pool: ObjectPool<ObstacleItem>) => {
      pool.forEachActive((obs) => {
        obs.z += dz;
        obs.group.position.z = obs.z;

        if (!obs.hit && obs.lane === playerLane && Math.abs(obs.z) < 0.72) {
          const clearedHurdle =
            obs.kind === 'hurdle' && (this.player.isJumping() || this.jumpBufferSec > 0);
          const clearedOverhead =
            obs.kind === 'overhead' &&
            (posture === 'squat' || this.squatBufferSec > 0) &&
            !this.player.isJumping();
          if (!clearedHurdle && !clearedOverhead) {
            obs.hit = true;
            this.juice.addShake(0.35);
            this.callbacks.onObstacleHit(obs.kind, obs.group.position.clone());
          }
        }

        if (obs.z > 12) {
          pool.release(obs);
        }
      });
    };

    stepPool(this.hurdlePool);
    stepPool(this.overheadPool);
  }

  private spawnCoinRibbon(lane: LaneIndex, startZ: number, count: number, y = 0.95): void {
    let spawned = 0;
    for (let i = 0; i < COIN_POOL_SIZE && spawned < count; i++) {
      const c = this.coins[i];
      if (c.active) continue;
      c.active = true;
      c.lane = lane;
      c.x = LANE_X[lane];
      c.y = y;
      c.z = startZ - spawned * 2.4;
      spawned += 1;
    }
  }

  private updateCoins(dt: number, worldSpeed: number, playerPos: THREE.Vector3, feverActive: boolean): void {
    const dz = worldSpeed * dt;
    const pY = 0.95 + this.player.getHeight();

    for (const c of this.coins) {
      if (!c.active) continue;
      c.z += dz;

      if (feverActive && c.z > -12 && c.z < 2.5) {
        c.x += (playerPos.x - c.x) * Math.min(1, dt * 11);
        c.y += (pY - c.y) * Math.min(1, dt * 11);
      }

      const distSq = (c.x - playerPos.x) ** 2 + (c.y - pY) ** 2 + (c.z - playerPos.z) ** 2;
      if (distSq < (feverActive ? 2.4 : 1.35) ** 2) {
        c.active = false;
        this.scratchVec.set(c.x, c.y, c.z);
        this.juice.spawnCoinBurst(this.scratchVec);
        this.callbacks.onCoinCollected(this.scratchVec.clone());
        continue;
      }

      if (c.z > 12) {
        c.active = false;
      }
    }

    this.syncCoinsInstanceBuffer(dt);
  }

  private syncCoinsInstanceBuffer(_dt: number): void {
    const now = performance.now() * 0.0045;
    const activeInst = this.currentWorld === 'galaxy' && this.starCoinInst ? this.starCoinInst : this.coinInst;
    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      const c = this.coins[i];
      if (!c.active) {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        activeInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      this.dummy.position.set(c.x, c.y + Math.sin(now + c.spinOffset) * 0.14, c.z);
      this.dummy.rotation.set(0, now + c.spinOffset, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      activeInst.setMatrixAt(i, this.dummy.matrix);
    }
    activeInst.instanceMatrix.needsUpdate = true;
  }

  private updateActiveGate(
    dt: number,
    worldSpeed: number,
    playerLane: LaneIndex,
    playerPos: THREE.Vector3,
  ): void {
    const gate = this.activeGate;
    if (!gate) return;

    gate.curtainTime.value += dt;

    gate.z += worldSpeed * 0.88 * dt;
    gate.group.position.z = gate.z;

    if (!gate.resolved && gate.z >= -0.4) {
      gate.resolved = true;
      const question = gate.question;
      this.scratchVec.set(playerPos.x, 1.8, 0);
      this.callbacks.onGateEntered(question, playerLane, this.scratchVec.clone());

      if (question.isBossUltimate && playerLane !== question.correctLane) {
        this.bossUltimateSpawned = false;
      }
    }

    if (gate.z > 10) {
      this.gatePool.release(gate);
      this.activeGate = null;
      this.preQuizCleared = false;
      this.quizCooldownSec = 5.2; // ~2x more math questions!
    }
  }

  public launchBossIntoSky(): void {
    if (!this.bossVisible || this.bossFlyingAway) return;
    this.bossFlyingAway = true;
    this.bossFlyVel.set(6.5, 22, -26);
    const pos = this.bossGroup.position.clone().add(this.scratchVec2.set(0, 2.5, 0));
    this.juice.triggerBossVictory(pos);
    this.triggerSchoolFinishRun();
    this.callbacks.onBossDefeated(pos);
  }

  private updateBoss(dt: number, bossCharge: number): void {
    if (this.bossShotActive) {
      this.bossShotZ -= dt * 44;
      this.bossShotMesh.position.z = this.bossShotZ;
      this.bossShotMesh.position.x +=
        (this.bossGroup.position.x - this.bossShotMesh.position.x) * Math.min(1, dt * 8);
      this.bossShotMesh.rotation.z += dt * 10;
      if (this.bossShotZ <= this.bossGroup.position.z) {
        this.bossShotActive = false;
        this.bossShotMesh.visible = false;
        this.scratchVec.copy(this.bossGroup.position).add(this.scratchVec2.set(0, 2.4, 0));
        this.juice.spawnGateConfetti(this.scratchVec);
      }
    }

    if (!this.bossVisible) return;

    if (this.bossFlyingAway) {
      this.bossGroup.position.addScaledVector(this.bossFlyVel, dt);
      this.bossGroup.rotation.x += dt * 7;
      this.bossGroup.rotation.z += dt * 9;
      if (this.bossGroup.position.y > 65) {
        this.bossGroup.visible = false;
      }
      return;
    }

    if (this.bossRecoilTimer > 0) {
      this.bossRecoilTimer = Math.max(0, this.bossRecoilTimer - dt);
    }

    const t = performance.now() * 0.004;
    this.bossGroup.position.z += (this.bossBaseZ - this.bossGroup.position.z) * Math.min(1, dt * 2.5);
    this.bossGroup.position.x =
      Math.sin(t * 0.8) * 1.9 + (this.bossRecoilTimer > 0 ? Math.sin(t * 32) * 0.65 : 0);
    this.bossGroup.position.y = Math.abs(Math.sin(t * 1.5)) * 0.65;
    this.bossLeftArm.rotation.z = Math.sin(t * 2.4) * 0.55;
    this.bossRightArm.rotation.z = -Math.sin(t * 2.4) * 0.55;
    this.bossShield.rotation.y += dt * 1.4;
    const shieldMat = this.bossShield.material as THREE.MeshBasicMaterial;
    shieldMat.opacity = Math.max(0.06, 0.28 - (bossCharge / 100) * 0.2);
  }

  private createTrackMonster(): TrackMonsterItem {
    const group = new THREE.Group();
    // Consolidated 1-draw-call vertex-colored track monster!
    const monsterGeo = this.track(
      mergeColoredGeos([
        { geo: new THREE.SphereGeometry(0.76, 12, 10), color: 0xc026d3, pos: [0, 0.82, 0], scale: [1.08, 0.94, 0.95] },
        { geo: new THREE.SphereGeometry(0.48, 10, 8), color: 0xfde047, pos: [0, 0.72, 0.46] },
        { geo: new THREE.SphereGeometry(0.17, 8, 8), color: 0xffffff, pos: [-0.28, 1.05, 0.62] },
        { geo: new THREE.SphereGeometry(0.17, 8, 8), color: 0xffffff, pos: [0.28, 1.05, 0.62] },
        { geo: new THREE.SphereGeometry(0.08, 6, 6), color: 0x0f172a, pos: [-0.28, 1.04, 0.75] },
        { geo: new THREE.SphereGeometry(0.08, 6, 6), color: 0x0f172a, pos: [0.28, 1.04, 0.75] },
        { geo: new THREE.ConeGeometry(0.16, 0.48, 7), color: 0xff6b35, pos: [-0.44, 1.56, 0.05], rot: [0, 0, 0.35] },
        { geo: new THREE.ConeGeometry(0.16, 0.48, 7), color: 0xff6b35, pos: [0.44, 1.56, 0.05], rot: [0, 0, -0.35] },
        { geo: new THREE.CapsuleGeometry(0.14, 0.36, 4, 8), color: 0xc026d3, pos: [-0.82, 0.88, 0.12], rot: [0, 0, -0.65] },
        { geo: new THREE.CapsuleGeometry(0.14, 0.36, 4, 8), color: 0xc026d3, pos: [0.82, 0.88, 0.12], rot: [0, 0, 0.65] },
      ]),
    );
    const body = new THREE.Mesh(monsterGeo, this.monsterSharedMat);
    group.add(body);

    const targetRing = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(1.02, 0.07, 8, 22)),
      this.track(new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.85 })),
    );
    targetRing.position.set(0, 0.95, 0.18);
    group.add(targetRing);

    group.visible = false;
    this.scene.add(group);
    return {
      group,
      targetRing,
      lane: 1,
      z: 30,
      active: false,
      defeated: false,
      bumped: false,
      flyVel: new THREE.Vector3(),
      phase: Math.random() * Math.PI * 2,
    };
  }

  /**
   * Cute winged flank little monster approaching from player's LEFT or RIGHT shoulder!
   * Swing Left Hand to knock away left monsters; swing Right Hand to knock away right monsters!
   */
  private createSideFlankMonster(): SideMonsterItem {
    const group = new THREE.Group();
    const impGeo = this.track(
      mergeColoredGeos([
        { geo: new THREE.SphereGeometry(0.54, 12, 10), color: 0xef4444, scale: [1.05, 0.95, 0.92] },
        { geo: new THREE.SphereGeometry(0.32, 10, 8), color: 0xfef08a, pos: [0, -0.06, 0.34] },
        { geo: new THREE.SphereGeometry(0.13, 8, 8), color: 0xffffff, pos: [-0.2, 0.16, 0.44] },
        { geo: new THREE.SphereGeometry(0.13, 8, 8), color: 0xffffff, pos: [0.2, 0.16, 0.44] },
        { geo: new THREE.SphereGeometry(0.06, 6, 6), color: 0x0f172a, pos: [-0.2, 0.15, 0.54] },
        { geo: new THREE.SphereGeometry(0.06, 6, 6), color: 0x0f172a, pos: [0.2, 0.15, 0.54] },
        { geo: new THREE.ConeGeometry(0.12, 0.36, 6), color: 0xfacc15, pos: [-0.28, 0.58, 0], rot: [0, 0, 0.3] },
        { geo: new THREE.ConeGeometry(0.12, 0.36, 6), color: 0xfacc15, pos: [0.28, 0.58, 0], rot: [0, 0, -0.3] },
        { geo: new THREE.ConeGeometry(0.28, 0.62, 4), color: 0xf97316, pos: [-0.62, 0.14, -0.05], rot: [0, 0, Math.PI * 0.5] },
        { geo: new THREE.ConeGeometry(0.28, 0.62, 4), color: 0xf97316, pos: [0.62, 0.14, -0.05], rot: [0, 0, -Math.PI * 0.5] },
      ]),
    );
    const body = new THREE.Mesh(impGeo, this.sideMonsterSharedMat);
    group.add(body);

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 220;
    badgeCanvas.height = 76;
    const badgeCtx = badgeCanvas.getContext('2d')!;
    const badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    const badgeSprite = new THREE.Sprite(
      this.track(new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false })),
    );
    badgeSprite.position.set(0, 1.05, 0);
    badgeSprite.scale.set(1.85, 0.64, 1);
    group.add(badgeSprite);

    group.visible = false;
    this.scene.add(group);
    return {
      group,
      badgeSprite,
      badgeCanvas,
      badgeCtx,
      badgeTex,
      side: 'left',
      z: 30,
      active: false,
      defeated: false,
      missed: false,
      flyVel: new THREE.Vector3(),
      phase: Math.random() * Math.PI * 2,
    };
  }

  private paintSideMonsterBadge(m: SideMonsterItem, side: 'left' | 'right'): void {
    const { badgeCtx: ctx, badgeCanvas: c } = m;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = side === 'left' ? '#0284c7' : '#ea580c';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(6, 6, c.width - 12, c.height - 12, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px "M PLUS Rounded 1c", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(side === 'left' ? '🫲 揮左手!' : '🫱 揮右手!', c.width * 0.5, 49);
    m.badgeTex.needsUpdate = true;
  }

  private createSpringPad(): SpringPadItem {
    const group = new THREE.Group();
    const padGeo = this.track(
      mergeColoredGeos([
        { geo: new THREE.CylinderGeometry(0.92, 1.05, 0.2, 14), color: 0x0284c7, pos: [0, 0.1, 0] },
        { geo: new THREE.CylinderGeometry(0.76, 0.76, 0.14, 14), color: 0xfacc15, pos: [0, 0.28, 0] },
        { geo: new THREE.TorusGeometry(0.98, 0.075, 8, 20), color: 0x38bdf8, pos: [0, 0.22, 0], rot: [Math.PI * 0.5, 0, 0] },
      ]),
    );
    group.add(new THREE.Mesh(padGeo, this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }))));
    group.visible = false;
    this.scene.add(group);
    return { group, lane: 1, z: 30, active: false, triggered: false };
  }

  private createSkyBonusRing(): SkyRingItem {
    const group = new THREE.Group();
    const ringGeo = this.track(
      mergeColoredGeos([
        { geo: new THREE.TorusGeometry(1.05, 0.12, 8, 24), color: 0xffd166 },
        { geo: new THREE.OctahedronGeometry(0.36, 0), color: 0x7dd3fc },
      ]),
    );
    group.add(
      new THREE.Mesh(
        ringGeo,
        this.track(
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            emissive: 0xff9f1c,
            emissiveIntensity: 0.55,
            roughness: 0.25,
          }),
        ),
      ),
    );
    const glow = new THREE.Sprite(
      this.track(
        new THREE.SpriteMaterial({
          map: this.goldHaloTex,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    glow.scale.set(3.2, 3.2, 1);
    group.add(glow);
    this.glowSprites.push(glow);

    group.visible = false;
    this.scene.add(group);
    return { group, lane: 1, y: 3.25, z: 30, active: false, collected: false };
  }

  private updateTrackMonsters(
    dt: number,
    worldSpeed: number,
    playerLane: LaneIndex,
    runIntensity: number,
    feverActive: boolean,
  ): void {
    const dz = worldSpeed * dt;
    const now = performance.now() * 0.006;

    this.monsterPool.forEachActive((m) => {
      if (m.defeated) {
        m.group.position.addScaledVector(m.flyVel, dt);
        m.group.rotation.x += dt * 9;
        m.group.rotation.z += dt * 11;
        if (m.group.position.y > 36 || m.group.position.z < -80) {
          this.monsterPool.release(m);
        }
        return;
      }

      m.z += dz;
      const bounce = Math.abs(Math.sin(now + m.phase)) * 0.35;
      m.group.position.set(LANE_X[m.lane], bounce, m.z);
      m.targetRing.rotation.z += dt * 3.2;

      if (!m.bumped && m.lane === playerLane && Math.abs(m.z) < 1.15) {
        const isJumpAttack = this.player.isJumping() || this.jumpBufferSec > 0;
        const isSprintBlast = runIntensity >= 0.7 || feverActive;
        if (isJumpAttack || isSprintBlast) {
          m.defeated = true;
          m.flyVel.set((Math.random() - 0.5) * 9, 18, -22);
          this.scratchVec.copy(m.group.position).add(this.scratchVec2.set(0, 1.0, 0));
          this.juice.triggerMonsterSmash(this.scratchVec);
          this.callbacks.onMonsterDefeated(isJumpAttack ? 'jump' : 'sprint', this.scratchVec.clone());
          if (isJumpAttack) {
            this.player.triggerJump(10.8);
          }
        } else {
          m.bumped = true;
          this.juice.addShake(0.35);
          this.callbacks.onMonsterBumped(m.group.position.clone());
        }
      }

      if (m.z > 12) {
        this.monsterPool.release(m);
      }
    });
  }

  private updateSideMonsters(dt: number, worldSpeed: number, playerPos: THREE.Vector3): void {
    const now = performance.now() * 0.012;

    this.sideMonsterPool.forEachActive((m) => {
      if (m.defeated) {
        m.group.position.addScaledVector(m.flyVel, dt);
        m.group.rotation.x += dt * 11;
        m.group.rotation.z += dt * 13;
        if (m.group.position.y > 32 || Math.abs(m.group.position.x) > 36) {
          this.sideMonsterPool.release(m);
        }
        return;
      }

      const approachMul = m.z > -12.0 && m.z < 1.5 ? 0.56 : 0.98;
      m.z += worldSpeed * approachMul * dt;

      // Visibly swoop inward from ±2.6m flank straight into the runner's chest (±0.1m) to collide!
      const sign = m.side === 'left' ? -1 : 1;
      const swoopT = Math.max(0, Math.min(1, (m.z + 12.0) / 12.0));
      const sideOffset = sign * (2.6 - swoopT * 2.5);
      const targetX = playerPos.x + sideOffset;
      const curX = m.group.position.x + (targetX - m.group.position.x) * Math.min(1, dt * 10);
      const hoverY = 1.65 - swoopT * 0.55 + Math.sin(now + m.phase) * 0.14;
      m.group.position.set(curX, hoverY, m.z);

      // Lean menacingly inward as it dives straight into the player
      m.group.rotation.z = -sign * swoopT * 0.42 + Math.sin(now * 2.1 + m.phase) * 0.1;

      if (!m.missed && m.z >= -0.5 && m.z <= 1.15) {
        m.missed = true;
        this.player.triggerStumble();
        this.juice.addShake(0.55);
        this.juice.triggerWrongGate(m.group.position);
        this.callbacks.onSideMonsterHit(m.side, m.group.position.clone());
        // Bounce off visibly after colliding with the player
        m.defeated = true;
        m.flyVel.set(sign * 9, 7, 9);
      } else if (!m.missed && m.z > 3.6) {
        m.missed = true;
        this.callbacks.onSideMonsterMissed(m.side);
      }
      if (m.z > 12) {
        this.sideMonsterPool.release(m);
      }
    });
  }

  private updateSpringsAndSkyRings(
    dt: number,
    worldSpeed: number,
    playerLane: LaneIndex,
  ): void {
    const dz = worldSpeed * dt;
    const pY = 0.95 + this.player.getHeight();

    this.springPool.forEachActive((s) => {
      s.z += dz;
      s.group.position.z = s.z;
      s.group.rotation.y += dt * 2.5;

      if (!s.triggered && s.lane === playerLane && Math.abs(s.z) < 1.1 && this.player.getHeight() < 1.1) {
        s.triggered = true;
        this.player.triggerJump(13.8);
        this.scratchVec.copy(s.group.position).add(this.scratchVec2.set(0, 0.5, 0));
        this.juice.triggerSpringBounce(this.scratchVec);
        this.callbacks.onSpringLaunched(this.scratchVec.clone());
      }

      if (s.z > 12) {
        this.springPool.release(s);
      }
    });

    this.skyRingPool.forEachActive((r) => {
      r.z += dz;
      r.group.position.z = r.z;
      r.group.rotation.z += dt * 2.6;

      if (
        !r.collected &&
        r.lane === playerLane &&
        Math.abs(r.z) < 1.35 &&
        Math.abs(pY - r.y) < 1.85
      ) {
        r.collected = true;
        const pos = r.group.position.clone();
        this.juice.spawnGateConfetti(pos);
        this.callbacks.onSkyRingCollected(pos);
        this.skyRingPool.release(r);
        return;
      }

      if (r.z > 12) {
        this.skyRingPool.release(r);
      }
    });
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  public dispose(): void {
    this.hurdlePool.dispose();
    this.overheadPool.dispose();
    this.monsterPool.dispose();
    this.sideMonsterPool.dispose();
    this.springPool.dispose();
    this.skyRingPool.dispose();
    this.gatePool.dispose();
    this.player.dispose();
    this.juice.dispose();
    this.textures.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
