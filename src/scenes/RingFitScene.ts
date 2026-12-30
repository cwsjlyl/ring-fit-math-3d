import * as THREE from 'three';
import type { LoadedAssets } from '../core/Preloader';
import { ObjectPool } from '../core/ObjectPool';
import type { LaneIndex, PostureState } from '../controllers/PoseController';
import type { MathQuestion } from '../logic/MathQuizManager';
import type { WorldThemeId } from '../logic/ProgressionManager';
import { JuiceManager } from '../effects/JuiceManager';
import { PlayerAvatar } from './PlayerAvatar';
import { createProceduralTextures, type ProceduralTextureBundle } from './ProceduralTextures';
import {
  createAncientWatchtower,
  createBeveledWoodenCrate,
  createFloweringBushGeometry,
  createJaggedBoulderGeometry,
  createLandmarkPillar,
  createOrganicTrunkGeometry,
  createPuffyCanopyGeometry,
  createWaterfallVista,
  type AnimatedArchitectureHandles,
  type FoliagePalette,
} from './EnvironmentProps';

export const LANE_X: readonly [number, number, number] = [-2.5, 0, 2.5];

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
  panels: [GatePanel, GatePanel, GatePanel];
  curtainUniforms: Array<{ uTime: { value: number } }>;
}

interface TreeSlot {
  x: number;
  z: number;
  scale: number;
  rot: number;
  palette: FoliagePalette;
  paletteIndex: number;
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
  onSpringLaunched: (pos: THREE.Vector3) => void;
  onSkyRingCollected: (pos: THREE.Vector3) => void;
  onRiskLaneSpawned: (lane: LaneIndex) => void;
  onGateEntered: (question: MathQuestion, chosenLane: LaneIndex, pos: THREE.Vector3) => void;
  onQuizGateSpawned: (question: MathQuestion) => void;
  onPreQuizClearNotice: () => void;
  onRequestNextQuestion: (isBossUltimate: boolean) => MathQuestion;
  onBossDefeated: (pos: THREE.Vector3) => void;
}

const TREE_COUNT = 56;
const BUSH_COUNT = 72;
const BOULDER_COUNT = 30;
const COIN_POOL_SIZE = 72;
const TRACK_LENGTH = 176;

const WORLD_PALETTES: Record<
  WorldThemeId,
  {
    skyTop: number;
    skyMid: number;
    skyHorizon: number;
    fog: number;
    meadow: number;
    sun: number;
    riverDeep: number;
    riverMid: number;
    riverFoam: number;
  }
> = {
  canyon: {
    skyTop: 0x168aad,
    skyMid: 0x66d2ff,
    skyHorizon: 0xfff2c6,
    fog: 0x9be2ff,
    meadow: 0x59ba47,
    sun: 0xfff4d2,
    riverDeep: 0x0284c7,
    riverMid: 0x22d3ee,
    riverFoam: 0xf0f9ff,
  },
  glacier: {
    skyTop: 0x1d4ed8,
    skyMid: 0x93c5fd,
    skyHorizon: 0xe0f2fe,
    fog: 0xcbeafe,
    meadow: 0xdbeafe,
    sun: 0xf0f9ff,
    riverDeep: 0x0369a1,
    riverMid: 0x7dd3fc,
    riverFoam: 0xffffff,
  },
  volcano: {
    skyTop: 0x450a0a,
    skyMid: 0xc2410c,
    skyHorizon: 0xfdba74,
    fog: 0xfb923c,
    meadow: 0x573b2c,
    sun: 0xffd199,
    riverDeep: 0xdc2626,
    riverMid: 0xf97316,
    riverFoam: 0xfef08a,
  },
  galaxy: {
    skyTop: 0x090d24,
    skyMid: 0x312e81,
    skyHorizon: 0x7c3aed,
    fog: 0x4338ca,
    meadow: 0x1e1b4b,
    sun: 0xe0e7ff,
    riverDeep: 0x4f46e5,
    riverMid: 0x38bdf8,
    riverFoam: 0xf0abfc,
  },
};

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

  // World theme dynamic handles (Canyon / Glacier / Volcano / Galaxy)
  private readonly skyUniforms = {
    uTopColor: { value: new THREE.Color(0x168aad) },
    uMidColor: { value: new THREE.Color(0x66d2ff) },
    uHorizonColor: { value: new THREE.Color(0xfff2c6) },
  };
  private readonly riverUniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(0x0284c7) },
    uTurquoise: { value: new THREE.Color(0x22d3ee) },
    uFoam: { value: new THREE.Color(0xf0f9ff) },
  };
  private meadowMat!: THREE.MeshStandardMaterial;
  private sunLight!: THREE.DirectionalLight;

  // Scenery scrolling & InstancedMesh handles
  private readonly trackTiles: THREE.Group[] = [];
  private readonly clouds: THREE.Group[] = [];
  private readonly floatingIslands: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  private readonly scrollingProps: THREE.Group[] = [];
  private readonly archAnim: AnimatedArchitectureHandles = {
    flags: [],
    rings: [],
    disposables: [],
  };

  private readonly treeTrunkInst: THREE.InstancedMesh;
  private readonly canopyInsts: Record<FoliagePalette, THREE.InstancedMesh>;
  private readonly treeSlots: TreeSlot[] = [];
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

  private readonly coinInst: THREE.InstancedMesh;
  private readonly coins: CoinData[] = [];

  // Object Pools
  private readonly hurdlePool: ObjectPool<ObstacleItem>;
  private readonly overheadPool: ObjectPool<ObstacleItem>;
  private readonly monsterPool: ObjectPool<TrackMonsterItem>;
  private readonly springPool: ObjectPool<SpringPadItem>;
  private readonly skyRingPool: ObjectPool<SkyRingItem>;
  private readonly gatePool: ObjectPool<ActiveQuizGate>;
  private activeGate: ActiveQuizGate | null = null;

  // #3 Ring Blast 3D Shockwave + #4 Risk-Reward Bonus Lane Carpet + #7 Ghost Runner
  private readonly ringBlastMesh: THREE.Mesh;
  private ringBlastActive = false;
  private ringBlastZ = 0;

  private readonly riskCarpetMesh: THREE.Mesh;
  private riskCarpetActive = false;
  private riskCarpetZ = 40;
  private riskSpawnTimer = 11.5;

  private readonly ghostGroup = new THREE.Group();
  private readonly ghostMat: THREE.MeshBasicMaterial;

  // Forgiving 280-300ms webcam action input buffers
  private jumpBufferSec = 0;
  private squatBufferSec = 0;

  // #6 Multi-Phase Interactive 3-HP Boss ("懶惰數字獸") + Boss Projectile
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

  // Spawning & Quiz timing
  private obstacleSpawnTimer = 1.6;
  private monsterSpawnTimer = 3.2;
  private springSpawnTimer = 5.4;
  private coinSpawnTimer = 0.7;
  private quizCooldownSec = 10.5;
  private preQuizCleared = false;
  private dustTimer = 0;
  private flameTimer = 0;
  private sweatTimer = 0;

  private readonly dummy = new THREE.Object3D();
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
    this.scene.fog = new THREE.Fog(0x9be2ff, 46, 148);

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.juice = new JuiceManager(this.scene, lightingCanvas);
    this.juice.setPixelBadgeImage(assets.pixelBadgeImage);

    // 1. Sky Dome, Sun, Floating Sky Islands & Real-time Shadows
    this.buildSkyAndLighting();

    // 2. Canyon Terrain, Shimmering River w/ Foam Banks, Distant Waterfall & Sunlit Dirt Track
    this.buildCanyonAndTrack();

    // 3. InstancedMesh High-Craft Foliage (Organic Bark Trees w/ Autumn/Coral/Lime Puffy Canopies, Flowering Bushes, Jagged Mossy Boulders)
    const trees = this.buildStylizedInstancedTrees();
    this.treeTrunkInst = trees.trunks;
    this.canopyInsts = trees.canopies;
    this.bushInst = this.buildFloweringBushes();
    this.boulderInst = this.buildJaggedBoulders();

    // 4. Detailed Architecture & Props (Ancient Stone Watchtowers w/ Ivy & Flags, Glowing Landmark Pillars, Beveled Wooden Crates)
    this.buildArchitectureAndRoadsideProps(assets);

    // 5. Spinning Coins & Object Pools
    this.coinInst = this.buildInstancedCoins();

    this.hurdlePool = new ObjectPool<ObstacleItem>({
      initialSize: 10,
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
      initialSize: 8,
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
        g.panels.forEach((p) => p.texture.dispose());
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

    // 6. Articulated Athletic Player Avatar (supports Mixamo player.glb or procedural runner)
    this.player = new PlayerAvatar(assets.models.player);
    this.scene.add(this.player.root);

    // #3 Ring Blast Expanding 3D Shockwave Mesh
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

    // #4 Risk-Reward Golden Bonus Lane Shimmer Carpet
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

    // #7 Translucent Cyan 3D Ghost Runner (Personal Best Racer!)
    this.ghostMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const ghostBody = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.26, 0.72, 6, 12)), this.ghostMat);
    ghostBody.position.y = 0.95;
    const ghostHead = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.22, 12, 10)), this.ghostMat);
    ghostHead.position.y = 1.68;
    const ghostHalo = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.45, 0.04, 8, 20)), this.ghostMat);
    ghostHalo.rotation.x = Math.PI * 0.5;
    ghostHalo.position.y = 0.12;
    this.ghostGroup.add(ghostBody, ghostHead, ghostHalo);
    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);

    // 7. Original Humorous 3D Multi-Phase Boss ("懶惰數字獸") + Golden Attack Ring Projectile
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

    // Seed decorative coin ribbons
    this.spawnCoinRibbon(1, -18, 5);
    this.spawnCoinRibbon(0, -38, 4);
    this.spawnCoinRibbon(2, -56, 4);
    this.syncCoinsInstanceBuffer(0);
  }

  public applyWorldTheme(worldId: WorldThemeId): void {
    const pal = WORLD_PALETTES[worldId] ?? WORLD_PALETTES.canyon;
    this.skyUniforms.uTopColor.value.setHex(pal.skyTop);
    this.skyUniforms.uMidColor.value.setHex(pal.skyMid);
    this.skyUniforms.uHorizonColor.value.setHex(pal.skyHorizon);
    this.riverUniforms.uDeep.value.setHex(pal.riverDeep);
    this.riverUniforms.uTurquoise.value.setHex(pal.riverMid);
    this.riverUniforms.uFoam.value.setHex(pal.riverFoam);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(pal.fog);
    }
    if (this.meadowMat) {
      this.meadowMat.color.setHex(pal.meadow);
    }
    if (this.sunLight) {
      this.sunLight.color.setHex(pal.sun);
    }
  }

  public fireRingBlast(): void {
    if (this.ringBlastActive) return;
    this.ringBlastActive = true;
    this.ringBlastZ = 0;
    this.ringBlastMesh.visible = true;
    this.ringBlastMesh.position.set(0, 1.4, 0);
    this.ringBlastMesh.scale.setScalar(0.5);
    this.juice.triggerRingBlast(new THREE.Vector3(this.player.root.position.x, 1.4, -1));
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
      // Multi-phase Boss enters angry Dodge Phase (throws boulder + sleepy beam!)
      this.bossDodgeTimer = 3.8;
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
    const targetZ = -deltaDist; // Positive deltaDist means Ghost is ahead (-Z)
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

    // Risk-Reward gauntlet: Hurdle + Triple Coin Ribbon + Track Monster + High-Jump Spring Pad!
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
    this.springPool.releaseAll();
    this.skyRingPool.releaseAll();
    this.gatePool.releaseAll();
    this.activeGate = null;

    this.ringBlastActive = false;
    this.ringBlastMesh.visible = false;
    this.riskCarpetActive = false;
    this.riskCarpetMesh.visible = false;
    this.riskSpawnTimer = 11.5;
    this.ghostGroup.visible = false;
    this.bossShotActive = false;
    this.bossShotMesh.visible = false;
    this.bossRecoilTimer = 0;
    this.bossDodgeTimer = 0;

    for (const c of this.coins) c.active = false;
    this.spawnCoinRibbon(1, -20, 5);
    this.spawnCoinRibbon(2, -38, 5);
    this.syncCoinsInstanceBuffer(0);

    this.obstacleSpawnTimer = 2.0;
    this.monsterSpawnTimer = 3.2;
    this.springSpawnTimer = 5.4;
    this.coinSpawnTimer = 1.0;
    this.quizCooldownSec = 9.5;
    this.preQuizCleared = false;
    this.jumpBufferSec = 0;
    this.squatBufferSec = 0;

    this.bossVisible = false;
    this.bossFlyingAway = false;
    this.bossUltimateSpawned = false;
    this.bossGroup.visible = false;
    this.bossGroup.position.set(0, 0, -68);
    this.bossGroup.rotation.set(0, 0, 0);
  }

  public activateBossEncounter(): void {
    if (this.bossVisible) return;
    this.bossVisible = true;
    this.bossFlyingAway = false;
    this.bossUltimateSpawned = false;
    this.bossGroup.visible = true;
    this.bossGroup.position.set(0, 0.2, -56);
    this.bossGroup.rotation.set(0, 0, 0);
    this.clearUpcomingObstacles();
  }

  public clearUpcomingObstacles(): void {
    this.hurdlePool.forEachActive((o) => {
      if (o.z < 2) this.hurdlePool.release(o);
    });
    this.overheadPool.forEachActive((o) => {
      if (o.z < 2) this.overheadPool.release(o);
    });
    this.monsterPool.forEachActive((m) => {
      if (!m.defeated && m.z < 2) this.monsterPool.release(m);
    });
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

    // Floating high-altitude sky ring + coin arc rewarding the big jump!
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

  public spawnQuizGateNow(isBossUltimate = false, spawnZ = -58): MathQuestion {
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
    this.scrollEnvironment(dt, 4.5);
    this.player.update(dt, 0, 'stand', 0.38, false);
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
  ): { distanceDelta: number } {
    this.riverUniforms.uTime.value += dt;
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
        this.player.update(dt, LANE_X[lane], posture, 0, feverActive);
      }
      this.renderer.render(this.scene, this.camera);
      return { distanceDelta: 0 };
    }

    const surgeMul = this.juice.getSprintSurgeMultiplier();
    const feverMul = comboStreak >= 8 ? 1.32 : feverActive ? 1.2 : 1.0;
    const readingGate =
      this.activeGate && !this.activeGate.resolved && this.activeGate.z > -48 && this.activeGate.z < -4;
    const focusSlowMul = readingGate ? 0.74 : 1.0;
    // Dynamic arm+leg velocity curve: faster pumping noticeably boosts forward sprint speed!
    const speedCurve = Math.pow(Math.max(0, Math.min(1, runIntensity)), 1.12);
    const worldSpeed = (3.8 + speedCurve * 22.8) * surgeMul * feverMul * focusSlowMul;
    const distanceDelta = worldSpeed * dt;

    // 1. Update player avatar & lane position
    const targetX = LANE_X[lane];
    this.player.update(dt, targetX, posture, runIntensity, feverActive);
    const pPos = this.player.root.position;

    if (runIntensity > 0.25 && !this.player.isJumping()) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = Math.max(0.06, 0.22 - runIntensity * 0.13);
        this.juice.spawnDust(new THREE.Vector3(pPos.x, 0.1, pPos.z + 0.3));
      }
    }
    if (runIntensity > 0.8) {
      this.sweatTimer -= dt;
      if (this.sweatTimer <= 0) {
        this.sweatTimer = 0.28;
        this.juice.spawnSweat(new THREE.Vector3(pPos.x, 1.55 + this.player.getHeight(), pPos.z));
      }
    }
    if (feverActive) {
      this.flameTimer -= dt;
      if (this.flameTimer <= 0) {
        this.flameTimer = 0.055;
        this.juice.spawnFeverFlame(new THREE.Vector3(pPos.x, 0.55 + this.player.getHeight(), pPos.z + 0.2));
      }
    }

    // 2. Scroll sunlit canyon track, ruins, pillars (x5 Rainbow glow!), crates, trees, bushes, boulders & clouds
    this.scrollEnvironment(dt, worldSpeed, comboStreak);

    // 3. Quiz Sprint Zone, Multi-Phase Boss Dodge Attacks & 5-Second Pre-Question Obstacle Clearing!
    if (!this.activeGate) {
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
        if (this.quizCooldownSec <= 5.0 && !this.preQuizCleared) {
          this.preQuizCleared = true;
          this.clearUpcomingObstacles();
          this.callbacks.onPreQuizClearNotice();
        }
        if (this.quizCooldownSec <= 0) {
          this.spawnQuizGateNow(false, -64);
        }
      }
    }

    // 4. Spawn & update obstacles, track monsters, spring pads & Risk-Reward Golden Lane
    const canSpawnObstacles = !this.preQuizCleared && !this.activeGate && !isBossActive;
    if (canSpawnObstacles) {
      this.obstacleSpawnTimer -= dt;
      if (this.obstacleSpawnTimer <= 0) {
        this.obstacleSpawnTimer = Math.max(1.35, 2.5 - runIntensity * 0.55);
        this.spawnRandomObstacle();
      }
      this.monsterSpawnTimer -= dt;
      if (this.monsterSpawnTimer <= 0) {
        this.monsterSpawnTimer = 6.2;
        const mLane = Math.floor(Math.random() * 3) as LaneIndex;
        this.spawnMonsterNow(mLane, -74);
      }
      this.springSpawnTimer -= dt;
      if (this.springSpawnTimer <= 0) {
        this.springSpawnTimer = 8.4;
        const sLane = Math.floor(Math.random() * 3) as LaneIndex;
        this.spawnSpringHighJumpNow(sLane, -76);
      }
      this.riskSpawnTimer -= dt;
      if (this.riskSpawnTimer <= 0) {
        this.riskSpawnTimer = 14.5;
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

    // #3 Ring Blast Expanding Shockwave sweeps obstacles & monsters!
    if (this.ringBlastActive) {
      this.ringBlastZ -= dt * 52;
      this.ringBlastMesh.position.z = this.ringBlastZ;
      const s = 0.6 + Math.min(2.1, Math.abs(this.ringBlastZ) * 0.045);
      this.ringBlastMesh.scale.set(s, s * 0.65, 1);

      this.hurdlePool.forEachActive((obs) => {
        if (Math.abs(obs.z - this.ringBlastZ) < 3.5) {
          this.juice.spawnCoinBurst(obs.group.position.clone());
          this.hurdlePool.release(obs);
        }
      });
      this.overheadPool.forEachActive((obs) => {
        if (Math.abs(obs.z - this.ringBlastZ) < 3.5) {
          this.juice.spawnCoinBurst(obs.group.position.clone());
          this.overheadPool.release(obs);
        }
      });
      this.monsterPool.forEachActive((m) => {
        if (!m.defeated && Math.abs(m.z - this.ringBlastZ) < 4.0) {
          m.defeated = true;
          m.flyVel.set((Math.random() - 0.5) * 10, 20, -24);
          const hitPos = m.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
          this.juice.triggerMonsterSmash(hitPos);
          this.callbacks.onMonsterDefeated('blast', hitPos);
        }
      });

      if (this.ringBlastZ < -78) {
        this.ringBlastActive = false;
        this.ringBlastMesh.visible = false;
      }
    }

    this.updateObstacles(dt, worldSpeed, lane, posture);
    this.updateTrackMonsters(dt, worldSpeed, lane, runIntensity, feverActive);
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
            float h = normalize(vWorldPos).y;
            vec3 col = mix(uHorizonColor, uMidColor, smoothstep(-0.05, 0.28, h));
            col = mix(col, uTopColor, smoothstep(0.28, 0.85, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));

    const sunMesh = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(9, 16, 16)),
      this.track(new THREE.MeshBasicMaterial({ color: 0xfff8cc })),
    );
    sunMesh.position.set(42, 54, -125);
    this.scene.add(sunMesh);

    const cloudMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.9,
        emissive: 0xfff6dd,
        emissiveIntensity: 0.16,
      }),
    );
    const puffGeo = this.track(new THREE.DodecahedronGeometry(2.4, 1));
    for (let i = 0; i < 12; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set((p - 1) * 2.3, p === 1 ? 0.7 : 0, (p % 2) * 0.7);
        puff.scale.set(1.2, 0.65, 0.9);
        cg.add(puff);
      }
      cg.position.set((Math.random() - 0.5) * 95, 22 + Math.random() * 14, -15 - i * 13);
      this.clouds.push(cg);
      this.scene.add(cg);
    }

    const hemi = new THREE.HemisphereLight(0xbbeeff, 0x5fb848, 0.96);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff4d2, 2.15);
    this.sunLight.position.set(18, 30, 14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 96;
    this.sunLight.shadow.camera.left = -20;
    this.sunLight.shadow.camera.right = 20;
    this.sunLight.shadow.camera.top = 28;
    this.sunLight.shadow.camera.bottom = -20;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
  }

  private buildCanyonAndTrack(): void {
    this.meadowMat = this.track(new THREE.MeshStandardMaterial({ color: 0x59ba47, roughness: 0.92 }));
    const meadow = new THREE.Mesh(this.track(new THREE.PlaneGeometry(260, 270)), this.meadowMat);
    meadow.rotation.x = -Math.PI * 0.5;
    meadow.position.set(0, -0.15, -78);
    meadow.receiveShadow = true;
    this.scene.add(meadow);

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
            // White frothy foam lining both riverbanks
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

    // Distant Cascading Waterfall pouring off a sculpted rocky cliff into the river!
    const waterfall = createWaterfallVista(this.riverUniforms.uTime, this.disposables);
    waterfall.position.set(18.5, -0.2, -118);
    waterfall.rotation.y = -0.22;
    this.scene.add(waterfall);

    // Repeating Sunlit Pebble Dirt Trail Segments + Carved Stone Curbs
    const roadMat = this.track(
      new THREE.MeshStandardMaterial({
        map: this.textures.trailColor,
        roughness: 0.82,
      }),
    );
    const stripeMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xfff8e6, roughness: 0.65, transparent: true, opacity: 0.78 }),
    );
    const curbMat = this.track(
      new THREE.MeshStandardMaterial({
        map: this.textures.stoneColor,
        bumpMap: this.textures.stoneBump,
        bumpScale: 0.08,
        roughness: 0.86,
      }),
    );
    const chevronMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 }),
    );

    const tileLen = 16;
    const tileCount = Math.ceil(TRACK_LENGTH / tileLen);
    const roadGeo = this.track(new THREE.BoxGeometry(8.6, 0.2, tileLen));
    const stripeGeo = this.track(new THREE.BoxGeometry(0.14, 0.22, tileLen * 0.48));
    const curbGeo = this.track(new THREE.BoxGeometry(0.58, 0.36, tileLen));
    const chevronGeo = this.track(new THREE.PlaneGeometry(1.15, 0.65));

    for (let i = 0; i < tileCount; i++) {
      const tile = new THREE.Group();
      tile.position.set(0, 0, 12 - i * tileLen);

      const road = new THREE.Mesh(roadGeo, roadMat);
      road.position.y = -0.1;
      road.receiveShadow = true;
      tile.add(road);

      for (const sx of [-1.25, 1.25]) {
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        stripe.position.set(sx, -0.09, 0);
        stripe.receiveShadow = true;
        tile.add(stripe);
      }

      for (const cx of [-4.58, 4.58]) {
        const curb = new THREE.Mesh(curbGeo, curbMat);
        curb.position.set(cx, 0.04, 0);
        curb.castShadow = true;
        curb.receiveShadow = true;
        tile.add(curb);
      }

      const chevron = new THREE.Mesh(chevronGeo, chevronMat);
      chevron.rotation.x = -Math.PI * 0.5;
      chevron.position.set(0, 0.02, 0);
      tile.add(chevron);

      this.trackTiles.push(tile);
      this.scene.add(tile);
    }

    // Stylized Floating Fantasy Sky Islands with lush grass caps & glowing crystals
    const islandRockGeo = this.track(createJaggedBoulderGeometry());
    const islandRockMat = this.track(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }),
    );
    const islandTopMat = this.track(new THREE.MeshStandardMaterial({ color: 0x52cc5c, roughness: 0.8 }));
    const crystalMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.6,
        roughness: 0.2,
      }),
    );
    const miniCanopyGeo = this.track(createPuffyCanopyGeometry('autumn'));
    const miniCanopyMat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }));

    const islandSpecs = [
      { x: -34, y: 21, z: -80, s: 1.25 },
      { x: 38, y: 25, z: -98, s: 1.4 },
      { x: -16, y: 29, z: -120, s: 1.05 },
      { x: 14, y: 20, z: -72, s: 0.82 },
    ];
    for (let idx = 0; idx < islandSpecs.length; idx++) {
      const spec = islandSpecs[idx];
      const ig = new THREE.Group();
      const underRock = new THREE.Mesh(islandRockGeo, islandRockMat);
      underRock.scale.set(4.1, 5.2, 3.8);
      underRock.position.y = -2.2;
      const grassCap = new THREE.Mesh(this.track(new THREE.CylinderGeometry(4.5, 4.1, 1.1, 8)), islandTopMat);
      grassCap.position.y = 0.7;
      const miniTree = new THREE.Mesh(miniCanopyGeo, miniCanopyMat);
      miniTree.scale.setScalar(0.55);
      miniTree.position.set(-1.2, 0.2, 0.3);
      const crystal = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.95, 0)), crystalMat);
      crystal.position.set(1.5, 2.0, -0.5);
      ig.add(underRock, grassCap, miniTree, crystal);
      ig.position.set(spec.x, spec.y, spec.z);
      ig.scale.setScalar(spec.s);
      this.scene.add(ig);
      this.floatingIslands.push({ group: ig, baseY: spec.y, phase: idx * 1.4 });
    }
  }

  private buildStylizedInstancedTrees(): {
    trunks: THREE.InstancedMesh;
    canopies: Record<FoliagePalette, THREE.InstancedMesh>;
  } {
    const trunkGeo = this.track(createOrganicTrunkGeometry());
    const trunkMat = this.track(
      new THREE.MeshStandardMaterial({
        map: this.textures.barkColor,
        bumpMap: this.textures.barkBump,
        bumpScale: 0.12,
        roughness: 0.9,
      }),
    );

    const canopyMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.76,
        metalness: 0.02,
      }),
    );

    const limeGeo = this.track(createPuffyCanopyGeometry('lime'));
    const autumnGeo = this.track(createPuffyCanopyGeometry('autumn'));
    const coralGeo = this.track(createPuffyCanopyGeometry('coral'));

    const palettes: FoliagePalette[] = ['lime', 'lime', 'autumn', 'coral'];
    const counts: Record<FoliagePalette, number> = { lime: 0, autumn: 0, coral: 0 };

    for (let i = 0; i < TREE_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const isDistantCluster = i % 5 === 0;
      const x = isDistantCluster
        ? side < 0
          ? -18 - Math.random() * 14
          : 26 + Math.random() * 12
        : side < 0
          ? -7.6 - Math.random() * 7.5
          : 7.4 + Math.random() * 2.8;
      const z = 14 - (i / TREE_COUNT) * TRACK_LENGTH + (Math.random() - 0.5) * 3.5;
      const scale = isDistantCluster ? 1.25 + Math.random() * 0.65 : 0.78 + Math.random() * 0.55;
      const rot = Math.random() * Math.PI * 2;
      const palette = palettes[i % palettes.length];
      const paletteIndex = counts[palette];
      counts[palette] += 1;
      this.treeSlots.push({ x, z, scale, rot, palette, paletteIndex });
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);
    trunks.castShadow = true;
    trunks.receiveShadow = false;

    const canopies: Record<FoliagePalette, THREE.InstancedMesh> = {
      lime: new THREE.InstancedMesh(limeGeo, canopyMat, Math.max(1, counts.lime)),
      autumn: new THREE.InstancedMesh(autumnGeo, canopyMat, Math.max(1, counts.autumn)),
      coral: new THREE.InstancedMesh(coralGeo, canopyMat, Math.max(1, counts.coral)),
    };
    for (const key of ['lime', 'autumn', 'coral'] as const) {
      canopies[key].castShadow = true;
      canopies[key].receiveShadow = false;
    }

    this.scene.add(trunks, canopies.lime, canopies.autumn, canopies.coral);
    this.syncStylizedTreeInstances(trunks, canopies);
    return { trunks, canopies };
  }

  private syncStylizedTreeInstances(
    trunks: THREE.InstancedMesh,
    canopies: Record<FoliagePalette, THREE.InstancedMesh>,
  ): void {
    for (let i = 0; i < this.treeSlots.length; i++) {
      const t = this.treeSlots[i];
      this.dummy.position.set(t.x, -0.08, t.z);
      this.dummy.rotation.set(0, t.rot, 0);
      this.dummy.scale.setScalar(t.scale);
      this.dummy.updateMatrix();
      trunks.setMatrixAt(i, this.dummy.matrix);
      canopies[t.palette].setMatrixAt(t.paletteIndex, this.dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.lime.instanceMatrix.needsUpdate = true;
    canopies.autumn.instanceMatrix.needsUpdate = true;
    canopies.coral.instanceMatrix.needsUpdate = true;
  }

  private buildFloweringBushes(): THREE.InstancedMesh {
    const geo = this.track(createFloweringBushGeometry());
    const mat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
    const inst = new THREE.InstancedMesh(geo, mat, BUSH_COUNT);
    inst.castShadow = false;
    inst.receiveShadow = true;

    for (let i = 0; i < BUSH_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (5.4 + Math.random() * 4.4);
      const z = 14 - Math.random() * TRACK_LENGTH;
      const scale = 0.72 + Math.random() * 0.62;
      const rot = Math.random() * Math.PI * 2;
      this.bushPositions.push({ x, z, scale, rot });
    }
    this.scene.add(inst);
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
    inst.castShadow = false;
    inst.receiveShadow = true;

    for (let i = 0; i < BOULDER_COUNT; i++) {
      const isBigCliff = i % 2 === 0;
      const side = i % 4 < 2 ? -1 : 1;
      const x = isBigCliff
        ? side < 0
          ? -21 - (i % 3) * 3.2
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
    this.scene.add(inst);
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

  private buildArchitectureAndRoadsideProps(assets: LoadedAssets): void {
    // 1. Ancient Stone Ruin Watchtowers (w/ ivy vines, wood scaffolding, ropes & fluttering orange flags)
    const towerSpots = [
      { x: -13.5, z: -28, rotY: 0.48 },
      { x: -14.8, z: -86, rotY: 0.32 },
      { x: 26.5, z: -56, rotY: -0.62 },
      { x: -13.8, z: -142, rotY: 0.55 },
    ];
    for (const spot of towerSpots) {
      const tower = assets.models.ruins
        ? assets.models.ruins.scene.clone()
        : createAncientWatchtower(this.textures, this.archAnim);
      tower.position.set(spot.x, -0.1, spot.z);
      tower.rotation.y = spot.rotY;
      this.scene.add(tower);
      this.scrollingProps.push(tower);
    }

    // 2. Glowing Landmark Lantern Pillars (dark metallic base + floating glowing white energy ring)
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const pillar = createLandmarkPillar(this.textures, this.archAnim);
      pillar.position.set(side * 5.75, -0.05, -14 - i * 29);
      this.scene.add(pillar);
      this.scrollingProps.push(pillar);
    }

    // 3. Roadside Beveled Wooden Plank Crate Clusters (not plain cubes!)
    for (let i = 0; i < 5; i++) {
      const cluster = new THREE.Group();
      const side = i % 2 === 0 ? -1 : 1;
      const c1 = createBeveledWoodenCrate(this.textures, this.disposables);
      c1.position.set(0, 0.52, 0);
      c1.rotation.y = 0.25;
      const c2 = createBeveledWoodenCrate(this.textures, this.disposables);
      c2.scale.setScalar(0.82);
      c2.position.set(side * -0.95, 0.42, 0.48);
      c2.rotation.y = -0.35;
      const c3 = createBeveledWoodenCrate(this.textures, this.disposables);
      c3.scale.setScalar(0.76);
      c3.position.set(side * -0.18, 1.38, 0.12);
      c3.rotation.y = 0.58;
      cluster.add(c1, c2, c3);
      cluster.position.set(side * 6.0, -0.05, -24 - i * 34);
      this.scene.add(cluster);
      this.scrollingProps.push(cluster);
    }
  }

  private buildInstancedCoins(): THREE.InstancedMesh {
    const coinGeo = this.track(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 16));
    coinGeo.rotateX(Math.PI * 0.5);
    const coinMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xd97706,
        emissiveIntensity: 0.42,
        metalness: 0.68,
        roughness: 0.2,
      }),
    );
    const inst = new THREE.InstancedMesh(coinGeo, coinMat, COIN_POOL_SIZE);
    inst.castShadow = true;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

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
    const woodMat = this.track(new THREE.MeshStandardMaterial({ map: this.textures.crateColor, roughness: 0.85 }));
    const stripeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: kind === 'hurdle' ? 0xfacc15 : 0x0284c7,
        emissive: kind === 'hurdle' ? 0xb45309 : 0x0369a1,
        emissiveIntensity: 0.35,
        roughness: 0.35,
      }),
    );

    if (kind === 'hurdle') {
      const postGeo = this.track(new THREE.BoxGeometry(0.18, 0.95, 0.18));
      const leftPost = new THREE.Mesh(postGeo, woodMat);
      leftPost.position.set(-0.92, 0.48, 0);
      leftPost.castShadow = true;
      const rightPost = new THREE.Mesh(postGeo, woodMat);
      rightPost.position.set(0.92, 0.48, 0);
      rightPost.castShadow = true;

      const bar = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.05, 0.34, 0.24)), stripeMat);
      bar.position.set(0, 0.78, 0);
      bar.castShadow = true;
      group.add(leftPost, rightPost, bar);
    } else {
      const tallPostGeo = this.track(new THREE.CylinderGeometry(0.14, 0.16, 3.1, 8));
      const lp = new THREE.Mesh(tallPostGeo, woodMat);
      lp.position.set(-1.05, 1.55, 0);
      lp.castShadow = true;
      const rp = new THREE.Mesh(tallPostGeo, woodMat);
      rp.position.set(1.05, 1.55, 0);
      rp.castShadow = true;

      const crossBeam = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.38, 0.78, 0.48)), stripeMat);
      crossBeam.position.set(0, 2.02, 0);
      crossBeam.castShadow = true;

      const accent = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(1.7, 0.16, 0.54)),
        this.track(new THREE.MeshBasicMaterial({ color: 0xfef08a })),
      );
      accent.position.set(0, 1.84, 0);

      group.add(lp, rp, crossBeam, accent);
    }

    group.visible = false;
    this.scene.add(group);
    return { group, kind, lane: 1, z: 30, active: false, hit: false };
  }

  private createRainbowGateSet(): ActiveQuizGate {
    const group = new THREE.Group();
    const gateColors = [0x38bdf8, 0xfacc15, 0xf43f5e];
    const panels: GatePanel[] = [];
    const curtainUniforms: Array<{ uTime: { value: number } }> = [];

    const pillarGeo = this.track(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 10));
    const archGeo = this.track(new THREE.BoxGeometry(2.35, 0.36, 0.36));
    const curtainGeo = this.track(new THREE.PlaneGeometry(2.05, 3.2));
    const badgePlaneGeo = this.track(new THREE.PlaneGeometry(1.9, 1.15));

    for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
      const sub = new THREE.Group();
      sub.position.set(LANE_X[laneIdx], 0, 0);
      const hex = gateColors[laneIdx];

      const frameMat = this.track(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.2,
        }),
      );

      const leftP = new THREE.Mesh(pillarGeo, frameMat);
      leftP.position.set(-1.05, 1.8, 0);
      leftP.castShadow = true;
      const rightP = new THREE.Mesh(pillarGeo, frameMat);
      rightP.position.set(1.05, 1.8, 0);
      rightP.castShadow = true;
      const topArch = new THREE.Mesh(archGeo, frameMat);
      topArch.position.set(0, 3.62, 0);
      topArch.castShadow = true;
      sub.add(leftP, rightP, topArch);

      const uTime = { value: 0 };
      curtainUniforms.push({ uTime });
      const curtainMat = this.track(
        new THREE.ShaderMaterial({
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          uniforms: {
            uTime,
            uColor: { value: new THREE.Color(hex) },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
              float band = sin(vUv.y * 18.0 - uTime * 7.0) * 0.5 + 0.5;
              float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
              float alpha = (0.28 + band * 0.22) * edge;
              vec3 col = mix(uColor, vec3(1.0), band * 0.38);
              gl_FragColor = vec4(col, alpha);
            }
          `,
        }),
      );
      const curtain = new THREE.Mesh(curtainGeo, curtainMat);
      curtain.position.set(0, 1.75, 0);
      sub.add(curtain);

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 160;
      const ctx = canvas.getContext('2d')!;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const panelMat = this.track(new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
      const badgeMesh = new THREE.Mesh(badgePlaneGeo, panelMat);
      badgeMesh.position.set(0, 2.35, 0.24);
      sub.add(badgeMesh);

      panels.push({ canvas, ctx, texture });
      group.add(sub);
    }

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
      panels: panels as [GatePanel, GatePanel, GatePanel],
      curtainUniforms,
    };
  }

  private paintGateChoices(gate: ActiveQuizGate, q: MathQuestion): void {
    const fills = ['#0284c7', '#eab308', '#e11d48'];
    const shapes = ['▲', '●', '★'];

    gate.panels.forEach((panel, idx) => {
      const { ctx, canvas } = panel;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = fills[idx];
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(10, 10, canvas.width - 20, canvas.height - 20, 28);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = idx === 1 ? '#1e293b' : '#ffffff';
      ctx.font = '900 34px "M PLUS Rounded 1c", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(shapes[idx], 28, 62);

      ctx.font = '900 76px "M PLUS Rounded 1c", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(q.choices[idx]), canvas.width * 0.56, 114);

      panel.texture.needsUpdate = true;
    });
  }

  private buildLazyNumberBoss(externalBoss?: THREE.Object3D): THREE.Mesh {
    if (externalBoss) {
      const clone = externalBoss.clone();
      clone.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
        }
      });
      this.bossGroup.add(clone);
    } else {
      const bodyMat = this.track(new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.45 }));
      const bellyMat = this.track(new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 }));
      const hornMat = this.track(new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.35 }));
      const eyeWhite = this.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
      const pupilMat = this.track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }));
      const crownMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xffd166,
          emissive: 0xd97706,
          emissiveIntensity: 0.5,
          metalness: 0.6,
          roughness: 0.25,
        }),
      );

      const body = new THREE.Mesh(this.track(new THREE.SphereGeometry(2.6, 20, 18)), bodyMat);
      body.position.y = 2.8;
      body.scale.set(1.1, 0.96, 0.92);
      body.castShadow = true;
      this.bossGroup.add(body);

      const belly = new THREE.Mesh(this.track(new THREE.SphereGeometry(1.75, 16, 14)), bellyMat);
      belly.position.set(0, 2.35, 1.45);
      this.bossGroup.add(belly);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.46, 12, 12)), eyeWhite);
        eye.position.set(side * 0.88, 3.65, 2.02);
        const pupil = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.2, 10, 10)), pupilMat);
        pupil.position.set(side * 0.88, 3.55, 2.42);
        const eyelid = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.95, 0.26, 0.5)), bodyMat);
        eyelid.position.set(side * 0.88, 3.92, 2.15);
        eyelid.rotation.z = side * 0.22;
        this.bossGroup.add(eye, pupil, eyelid);

        const horn = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.36, 1.1, 8)), hornMat);
        horn.position.set(side * 1.45, 5.15, 0.2);
        horn.rotation.z = -side * 0.38;
        this.bossGroup.add(horn);
      }

      const crown = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.78, 0.62, 0.68, 6)), crownMat);
      crown.position.set(0, 5.45, 0.15);
      this.bossGroup.add(crown);

      const armGeo = this.track(new THREE.CapsuleGeometry(0.48, 1.35, 6, 10));
      this.bossLeftArm.position.set(-2.75, 3.0, 0.3);
      const la = new THREE.Mesh(armGeo, bodyMat);
      la.rotation.z = 0.7;
      this.bossLeftArm.add(la);
      this.bossGroup.add(this.bossLeftArm);

      this.bossRightArm.position.set(2.75, 3.0, 0.3);
      const ra = new THREE.Mesh(armGeo, bodyMat);
      ra.rotation.z = -0.7;
      this.bossRightArm.add(ra);
      this.bossGroup.add(this.bossRightArm);
    }

    const shield = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(3.8, 20, 16)),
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
    const tileLen = 16;
    const totalLen = this.trackTiles.length * tileLen;

    for (const tile of this.trackTiles) {
      tile.position.z += dz;
      if (tile.position.z > 24) {
        tile.position.z -= totalLen;
      }
    }

    for (const prop of this.scrollingProps) {
      prop.position.z += dz;
      if (prop.position.z > 22) {
        prop.position.z -= TRACK_LENGTH;
      }
    }

    // Animate fluttering watchtower pennants & landmark energy rings (Rainbow glow at x5+ combo!)
    const now = performance.now() * 0.004;
    for (const f of this.archAnim.flags) {
      f.mesh.rotation.y = Math.sin(now * 2.2 + f.phase) * 0.32;
      f.mesh.rotation.z = Math.cos(now * 1.6 + f.phase) * 0.08;
    }
    const rainbowPillars = comboStreak >= 5;
    for (const r of this.archAnim.rings) {
      r.mesh.rotation.y += dt * (rainbowPillars ? 4.2 : 1.9);
      r.mesh.position.y = r.baseY + Math.sin(now + r.phase) * 0.16;
      r.mesh.scale.setScalar(rainbowPillars ? 1.25 + Math.sin(now * 3 + r.phase) * 0.12 : 1.0);
      r.mesh.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial) {
          if (rainbowPillars) {
            mesh.material.emissive.setHSL(((now * 0.22 + r.phase * 0.15) % 1), 0.95, 0.58);
            mesh.material.emissiveIntensity = 2.4;
          } else {
            mesh.material.emissive.setHex(0xe0f7ff);
            mesh.material.emissiveIntensity = 1.85;
          }
        }
      });
    }

    for (const c of this.clouds) {
      c.position.z += dz * 0.18;
      if (c.position.z > 25) {
        c.position.z -= 160;
      }
    }

    const islandTime = performance.now() * 0.0014;
    for (const island of this.floatingIslands) {
      island.group.position.y = island.baseY + Math.sin(islandTime + island.phase) * 1.15;
      island.group.rotation.y += dt * 0.06;
    }

    for (const t of this.treeSlots) {
      t.z += dz;
      if (t.z > 18) {
        t.z -= TRACK_LENGTH;
      }
    }
    this.syncStylizedTreeInstances(this.treeTrunkInst, this.canopyInsts);

    for (const b of this.bushPositions) {
      b.z += dz;
      if (b.z > 18) {
        b.z -= TRACK_LENGTH;
      }
    }
    this.syncBushInstances(this.bushInst);

    for (const r of this.boulderPositions) {
      r.z += dz;
      if (r.z > 22) {
        r.z -= TRACK_LENGTH;
      }
    }
    this.syncBoulderInstances(this.boulderInst);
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
        const pos = new THREE.Vector3(c.x, c.y, c.z);
        this.juice.spawnCoinBurst(pos);
        this.callbacks.onCoinCollected(pos);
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
    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      const c = this.coins[i];
      if (!c.active) {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.coinInst.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      this.dummy.position.set(c.x, c.y + Math.sin(now + c.spinOffset) * 0.14, c.z);
      this.dummy.rotation.set(0, now + c.spinOffset, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.coinInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.coinInst.instanceMatrix.needsUpdate = true;
  }

  private updateActiveGate(
    dt: number,
    worldSpeed: number,
    playerLane: LaneIndex,
    playerPos: THREE.Vector3,
  ): void {
    const gate = this.activeGate;
    if (!gate) return;

    for (const u of gate.curtainUniforms) {
      u.uTime.value += dt;
    }

    gate.z += worldSpeed * 0.86 * dt;
    gate.group.position.z = gate.z;

    if (!gate.resolved && gate.z >= -0.4) {
      gate.resolved = true;
      const question = gate.question;
      const hitPos = new THREE.Vector3(playerPos.x, 1.8, 0);
      this.callbacks.onGateEntered(question, playerLane, hitPos);

      if (question.isBossUltimate && playerLane !== question.correctLane) {
        this.bossUltimateSpawned = false;
      }
    }

    if (gate.z > 10) {
      this.gatePool.release(gate);
      this.activeGate = null;
      this.preQuizCleared = false;
      this.quizCooldownSec = 9.5;
    }
  }

  public launchBossIntoSky(): void {
    if (!this.bossVisible || this.bossFlyingAway) return;
    this.bossFlyingAway = true;
    this.bossFlyVel.set(6.5, 22, -26);
    const pos = this.bossGroup.position.clone().add(new THREE.Vector3(0, 2.5, 0));
    this.juice.triggerBossVictory(pos);
    this.callbacks.onBossDefeated(pos);
  }

  private updateBoss(dt: number, bossCharge: number): void {
    if (this.bossShotActive) {
      this.bossShotZ -= dt * 44;
      this.bossShotMesh.position.z = this.bossShotZ;
      this.bossShotMesh.position.x += (this.bossGroup.position.x - this.bossShotMesh.position.x) * Math.min(1, dt * 8);
      this.bossShotMesh.rotation.z += dt * 10;
      if (this.bossShotZ <= this.bossGroup.position.z) {
        this.bossShotActive = false;
        this.bossShotMesh.visible = false;
        this.juice.spawnGateConfetti(this.bossGroup.position.clone().add(new THREE.Vector3(0, 2.4, 0)));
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
    this.bossGroup.position.x = Math.sin(t * 0.8) * 1.9 + (this.bossRecoilTimer > 0 ? Math.sin(t * 32) * 0.65 : 0);
    this.bossGroup.position.y = Math.abs(Math.sin(t * 1.5)) * 0.65;
    this.bossLeftArm.rotation.z = Math.sin(t * 2.4) * 0.55;
    this.bossRightArm.rotation.z = -Math.sin(t * 2.4) * 0.55;
    this.bossShield.rotation.y += dt * 1.4;
    const shieldMat = this.bossShield.material as THREE.MeshBasicMaterial;
    shieldMat.opacity = Math.max(0.06, 0.28 - (bossCharge / 100) * 0.2);
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private createTrackMonster(): TrackMonsterItem {
    const group = new THREE.Group();
    const bodyMat = this.track(new THREE.MeshStandardMaterial({ color: 0xc026d3, roughness: 0.42 }));
    const bellyMat = this.track(new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.55 }));
    const hornMat = this.track(new THREE.MeshStandardMaterial({ color: 0xff6b35, roughness: 0.35 }));
    const eyeWMat = this.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
    const pupilMat = this.track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }));
    const ringMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.85 }),
    );

    const body = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.76, 14, 12)), bodyMat);
    body.position.y = 0.82;
    body.scale.set(1.08, 0.94, 0.95);
    body.castShadow = true;
    const belly = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.48, 12, 10)), bellyMat);
    belly.position.set(0, 0.72, 0.46);
    group.add(body, belly);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.17, 10, 8)), eyeWMat);
      eye.position.set(side * 0.28, 1.05, 0.62);
      const pupil = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.08, 8, 8)), pupilMat);
      pupil.position.set(side * 0.28, 1.04, 0.75);
      const horn = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.16, 0.48, 7)), hornMat);
      horn.position.set(side * 0.44, 1.56, 0.05);
      horn.rotation.z = -side * 0.35;
      const arm = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.14, 0.36, 4, 8)), bodyMat);
      arm.position.set(side * 0.82, 0.88, 0.12);
      arm.rotation.z = side * 0.65;
      group.add(eye, pupil, horn, arm);
    }

    const targetRing = new THREE.Mesh(this.track(new THREE.TorusGeometry(1.02, 0.07, 8, 22)), ringMat);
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

  private createSpringPad(): SpringPadItem {
    const group = new THREE.Group();
    const baseMat = this.track(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.3 }));
    const padMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      }),
    );
    const glowMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 }),
    );

    const base = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.92, 1.05, 0.2, 16)), baseMat);
    base.position.y = 0.1;
    const topDisc = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.76, 0.76, 0.14, 16)), padMat);
    topDisc.position.y = 0.28;
    const halo = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.98, 0.075, 8, 24)), glowMat);
    halo.rotation.x = Math.PI * 0.5;
    halo.position.y = 0.22;
    group.add(base, topDisc, halo);

    group.visible = false;
    this.scene.add(group);
    return { group, lane: 1, z: 30, active: false, triggered: false };
  }

  private createSkyBonusRing(): SkyRingItem {
    const group = new THREE.Group();
    const ringMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xff9f1c,
        emissiveIntensity: 0.95,
        metalness: 0.55,
        roughness: 0.2,
      }),
    );
    const starMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
    );
    const hoop = new THREE.Mesh(this.track(new THREE.TorusGeometry(1.05, 0.12, 10, 26)), ringMat);
    const star = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.36, 0)), starMat);
    group.add(hoop, star);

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

      // Combat check: Jump-Stomp OR Fast Sprint / Fever smashes the monster!
      if (!m.bumped && m.lane === playerLane && Math.abs(m.z) < 1.15) {
        const isJumpAttack = this.player.isJumping() || this.jumpBufferSec > 0;
        const isSprintBlast = runIntensity >= 0.7 || feverActive;
        if (isJumpAttack || isSprintBlast) {
          m.defeated = true;
          m.flyVel.set((Math.random() - 0.5) * 9, 18, -22);
          const hitPos = m.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
          this.juice.triggerMonsterSmash(hitPos);
          this.callbacks.onMonsterDefeated(isJumpAttack ? 'jump' : 'sprint', hitPos);
          if (isJumpAttack) {
            // Fun Mario/Ring-Fit bounce off monster's head!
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
        this.player.triggerJump(13.8); // Launches runner SUPER HIGH into the sky!
        const pos = s.group.position.clone().add(new THREE.Vector3(0, 0.5, 0));
        this.juice.triggerSpringBounce(pos);
        this.callbacks.onSpringLaunched(pos);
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

  public dispose(): void {
    this.hurdlePool.dispose();
    this.overheadPool.dispose();
    this.monsterPool.dispose();
    this.springPool.dispose();
    this.skyRingPool.dispose();
    this.gatePool.dispose();
    this.player.dispose();
    this.juice.dispose();
    this.textures.dispose();
    for (const d of this.archAnim.disposables) {
      d.dispose();
    }
    this.archAnim.disposables.length = 0;
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
