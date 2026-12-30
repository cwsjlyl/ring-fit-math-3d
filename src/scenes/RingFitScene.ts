import * as THREE from 'three';
import type { LoadedAssets } from '../core/Preloader';
import { ObjectPool } from '../core/ObjectPool';
import type { LaneIndex, PostureState } from '../controllers/PoseController';
import type { MathQuestion } from '../logic/MathQuizManager';
import { JuiceManager } from '../effects/JuiceManager';
import { PlayerAvatar } from './PlayerAvatar';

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

export interface SceneCallbacks {
  onCoinCollected: (pos: THREE.Vector3) => void;
  onObstacleHit: (kind: 'hurdle' | 'overhead', pos: THREE.Vector3) => void;
  onGateEntered: (question: MathQuestion, chosenLane: LaneIndex, pos: THREE.Vector3) => void;
  onQuizGateSpawned: (question: MathQuestion) => void;
  onPreQuizClearNotice: () => void;
  onRequestNextQuestion: (isBossUltimate: boolean) => MathQuestion;
  onBossDefeated: (pos: THREE.Vector3) => void;
}

const TREE_COUNT = 84;
const GRASS_COUNT = 160;
const COIN_POOL_SIZE = 72;
const TRACK_LENGTH = 170;

/**
 * Sunlit Switch Ring-Fit-inspired Fantasy Canyon 3D Scene:
 * - Gradient Sky Dome Shader + Drifting Clouds + Floating Sky Islands + Real-time Shadows
 * - Sparkling Canyon River Shader + 3-Lane Athletic Track + Speed Chevrons
 * - THREE.InstancedMesh batching for canyon trees, grass tufts, and spinning coins
 * - ObjectPool for yellow hurdles, blue overhanging arches, and Rainbow Energy Answer Gates
 * - 5-second Pre-Question Obstacle Clear + Cognitive Load Focus Slowdown
 * - 280ms Input Buffering & Forgiving Hitboxes for webcam latency
 * - Original Humorous 3D "Lazy Number Beast" Boss Encounter
 */
export class RingFitScene {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly juice: JuiceManager;
  public readonly player: PlayerAvatar;

  private readonly container: HTMLElement;
  private readonly callbacks: SceneCallbacks;
  private readonly baseCamPos = new THREE.Vector3(0, 4.45, 7.6);
  private readonly camLookAt = new THREE.Vector3(0, 1.45, -14);

  // Scenery scrolling & InstancedMesh handles
  private readonly trackTiles: THREE.Group[] = [];
  private readonly clouds: THREE.Group[] = [];
  private readonly floatingIslands: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  private readonly treeTrunkInst: THREE.InstancedMesh;
  private readonly treeCrownInst: THREE.InstancedMesh;
  private readonly treeTopInst: THREE.InstancedMesh;
  private readonly treePositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  private readonly grassInst: THREE.InstancedMesh;
  private readonly grassPositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  private readonly coinInst: THREE.InstancedMesh;
  private readonly coins: CoinData[] = [];
  private readonly riverUniforms = { uTime: { value: 0 } };

  // Object Pools
  private readonly hurdlePool: ObjectPool<ObstacleItem>;
  private readonly overheadPool: ObjectPool<ObstacleItem>;
  private readonly gatePool: ObjectPool<ActiveQuizGate>;
  private activeGate: ActiveQuizGate | null = null;

  // Forgiving 280ms webcam action input buffers
  private jumpBufferSec = 0;
  private squatBufferSec = 0;

  // Boss ("懶惰數字獸" Lazy Number Beast)
  private readonly bossGroup = new THREE.Group();
  private readonly bossShield: THREE.Mesh;
  private readonly bossLeftArm = new THREE.Group();
  private readonly bossRightArm = new THREE.Group();
  private bossVisible = false;
  private bossFlyingAway = false;
  private bossFlyVel = new THREE.Vector3();
  private bossBaseZ = -26;
  private bossUltimateSpawned = false;

  // Spawning & Quiz timing
  private obstacleSpawnTimer = 1.6;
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

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x9ee2ff, 48, 138);

    this.camera = new THREE.PerspectiveCamera(
      60,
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

    // 1. Lighting & Sky Dome
    this.buildSkyAndLighting();

    // 2. Canyon Terrain, Sparkling River & Repeating 3-Lane Athletic Track
    this.buildCanyonAndTrack();

    // 3. InstancedMesh Scenery (Trees, Grass Tufts, Spinning Coins)
    const trees = this.buildInstancedTrees();
    this.treeTrunkInst = trees.trunks;
    this.treeCrownInst = trees.crowns;
    this.treeTopInst = trees.tops;

    this.grassInst = this.buildInstancedGrass();
    this.coinInst = this.buildInstancedCoins();

    // 4. Pooled Obstacles & Rainbow Answer Gates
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

    // 5. Player Avatar
    this.player = new PlayerAvatar(assets.models.player);
    this.scene.add(this.player.root);

    // 6. Original Humorous 3D Boss ("懶惰數字獸")
    this.bossShield = this.buildLazyNumberBoss();
    this.scene.add(this.bossGroup);
    this.bossGroup.visible = false;

    // Seed initial decorative coins so the sunlit preview looks lively immediately
    this.spawnCoinRibbon(1, -18, 5);
    this.spawnCoinRibbon(0, -38, 4);
    this.spawnCoinRibbon(2, -56, 4);
    this.syncCoinsInstanceBuffer(0);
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
    this.gatePool.releaseAll();
    this.activeGate = null;

    for (const c of this.coins) c.active = false;
    this.spawnCoinRibbon(1, -20, 5);
    this.spawnCoinRibbon(2, -38, 5);
    this.syncCoinsInstanceBuffer(0);

    this.obstacleSpawnTimer = 2.0;
    this.coinSpawnTimer = 1.0;
    this.quizCooldownSec = 9.5;
    this.preQuizCleared = false;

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
  }

  public registerBufferedJump(): void {
    this.jumpBufferSec = 0.30;
  }

  public registerBufferedSquat(): void {
    this.squatBufferSec = 0.30;
  }

  /**
   * Forces an immediate Quiz Answer Gate to spawn ahead (also used by Boss Ultimate & Playwright tests).
   */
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

  /**
   * Idle scenic render while in Menu / Calibration / Pause screens.
   */
  public renderAmbient(dt: number): void {
    this.riverUniforms.uTime.value += dt;
    this.scrollEnvironment(dt, 4.5);
    this.player.update(dt, 0, 'stand', 0.35, false);
    this.syncCoinsInstanceBuffer(dt);
    this.juice.update(dt, this.camera, this.baseCamPos, this.player.root.position, 0.2, false);
    this.camera.lookAt(this.camLookAt);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Main 60FPS gameplay update step.
   */
  public updateGameplay(
    dt: number,
    lane: LaneIndex,
    posture: PostureState,
    runIntensity: number,
    feverActive: boolean,
    isBossActive: boolean,
    bossCharge: number,
    allowProgress: boolean,
  ): { distanceDelta: number } {
    this.riverUniforms.uTime.value += dt;
    this.jumpBufferSec = Math.max(0, this.jumpBufferSec - dt);
    this.squatBufferSec = Math.max(0, this.squatBufferSec - dt);
    if (posture === 'squat') {
      this.squatBufferSec = Math.max(this.squatBufferSec, 0.16);
    }

    // Juice manager handles 0.18s hit-stop, screen shake, FOV stretch, lights, particles, 2D lighting
    const inHitStop = this.juice.update(
      dt,
      this.camera,
      this.baseCamPos,
      this.player.root.position,
      runIntensity,
      feverActive,
    );
    this.camera.lookAt(this.camLookAt);

    if (inHitStop || !allowProgress) {
      // Keep rendering crisp frame during 0.18s impact freeze-frame or teaching pause
      if (!allowProgress) {
        this.player.update(dt, LANE_X[lane], posture, 0, feverActive);
      }
      this.renderer.render(this.scene, this.camera);
      return { distanceDelta: 0 };
    }

    const surgeMul = this.juice.getSprintSurgeMultiplier();
    const feverMul = feverActive ? 1.2 : 1.0;
    // Cognitive Load Control: gently slow approach as math gate enters reading range
    const readingGate =
      this.activeGate && !this.activeGate.resolved && this.activeGate.z > -48 && this.activeGate.z < -4;
    const focusSlowMul = readingGate ? 0.74 : 1.0;
    const worldSpeed = (5.0 + runIntensity * 16.5) * surgeMul * feverMul * focusSlowMul;
    const distanceDelta = worldSpeed * dt;

    // 1. Update player avatar & lane position
    const targetX = LANE_X[lane];
    this.player.update(dt, targetX, posture, runIntensity, feverActive);
    const pPos = this.player.root.position;

    // Emit athletic foot dust, sweat droplets, & Fever flames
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

    // 2. Scroll sunlit canyon track, clouds, instanced trees & grass
    this.scrollEnvironment(dt, worldSpeed);

    // 3. Quiz Sprint Zone & 5-Second Pre-Question Obstacle Clearing!
    if (!this.activeGate) {
      if (isBossActive && !this.bossFlyingAway) {
        if (bossCharge >= 100 && !this.bossUltimateSpawned) {
          this.bossUltimateSpawned = true;
          this.spawnQuizGateNow(true, -52);
        }
      } else {
        this.quizCooldownSec -= dt;
        // 5 seconds before question appears: automatically clear all high & low obstacles!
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

    // 4. Spawn & update obstacles (strictly disabled during 5s pre-quiz clear window & active gate!)
    const canSpawnObstacles = !this.preQuizCleared && !this.activeGate && !isBossActive;
    if (canSpawnObstacles) {
      this.obstacleSpawnTimer -= dt;
      if (this.obstacleSpawnTimer <= 0) {
        this.obstacleSpawnTimer = Math.max(1.25, 2.35 - runIntensity * 0.55);
        this.spawnRandomObstacle();
      }
    }

    this.updateObstacles(dt, worldSpeed, lane, posture);

    // 5. Spawn & update InstancedMesh coins (with Fever magnetic pull!)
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

    // 7. Update Boss ("懶惰數字獸")
    this.updateBoss(dt, bossCharge);

    this.renderer.render(this.scene, this.camera);
    return { distanceDelta };
  }

  private buildSkyAndLighting(): void {
    // Vivid sunlit gradient sky dome shader
    const skyGeo = this.track(new THREE.SphereGeometry(180, 24, 16));
    const skyMat = this.track(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTopColor: { value: new THREE.Color(0x168aad) },
          uMidColor: { value: new THREE.Color(0x66d2ff) },
          uHorizonColor: { value: new THREE.Color(0xfff1c1) },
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

    // Glowing Sun disc
    const sunMesh = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(9, 16, 16)),
      this.track(new THREE.MeshBasicMaterial({ color: 0xfff8cc })),
    );
    sunMesh.position.set(42, 54, -125);
    this.scene.add(sunMesh);

    // Drifting low-poly sunlit clouds
    const cloudMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, emissive: 0xfff6dd, emissiveIntensity: 0.15 }),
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

    // Hemisphere + Real-time Shadow Sunlight
    const hemi = new THREE.HemisphereLight(0xbbeeff, 0x67b849, 0.95);
    this.scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xfff5d6, 2.05);
    sunLight.position.set(22, 34, 18);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 120;
    sunLight.shadow.camera.left = -26;
    sunLight.shadow.camera.right = 26;
    sunLight.shadow.camera.top = 34;
    sunLight.shadow.camera.bottom = -28;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);
  }

  private buildCanyonAndTrack(): void {
    // Ground meadow base
    const meadowMat = this.track(new THREE.MeshStandardMaterial({ color: 0x56b947, roughness: 0.92 }));
    const meadow = new THREE.Mesh(this.track(new THREE.PlaneGeometry(240, 260)), meadowMat);
    meadow.rotation.x = -Math.PI * 0.5;
    meadow.position.set(0, -0.15, -75);
    meadow.receiveShadow = true;
    this.scene.add(meadow);

    // Sparkling Canyon River Shader along right side of valley
    const riverMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: this.riverUniforms.uTime,
          uDeep: { value: new THREE.Color(0x0284c7) },
          uFoam: { value: new THREE.Color(0x7dd3fc) },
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
          uniform vec3 uDeep;
          uniform vec3 uFoam;
          varying vec2 vUv;
          void main() {
            float wave = sin(vUv.y * 55.0 - uTime * 5.0 + sin(vUv.x * 16.0) * 1.4);
            float sparkle = smoothstep(0.68, 0.98, wave);
            vec3 col = mix(uDeep, uFoam, sparkle * 0.65);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    const river = new THREE.Mesh(this.track(new THREE.PlaneGeometry(14, 240)), riverMat);
    river.rotation.x = -Math.PI * 0.5;
    river.position.set(16.5, -0.09, -75);
    this.scene.add(river);

    // Repeating 3-lane Athletic Track Segments + Canyon Cliffs
    const roadMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf4c97d, roughness: 0.78 }));
    const stripeMat = this.track(new THREE.MeshStandardMaterial({ color: 0xfff8e7, roughness: 0.55 }));
    const curbMat = this.track(new THREE.MeshStandardMaterial({ color: 0xc26d38, roughness: 0.85 }));
    const cliffMat = this.track(new THREE.MeshStandardMaterial({ color: 0xd97a41, roughness: 0.92 }));
    const cliffCapMat = this.track(new THREE.MeshStandardMaterial({ color: 0x4ca941, roughness: 0.88 }));
    const chevronMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 }),
    );

    const tileLen = 17;
    const tileCount = Math.ceil(TRACK_LENGTH / tileLen);
    const roadGeo = this.track(new THREE.BoxGeometry(8.6, 0.2, tileLen));
    const stripeGeo = this.track(new THREE.BoxGeometry(0.16, 0.22, tileLen * 0.52));
    const curbGeo = this.track(new THREE.BoxGeometry(0.5, 0.42, tileLen));
    const cliffGeo = this.track(new THREE.DodecahedronGeometry(6.5, 0));
    const cliffCapGeo = this.track(new THREE.CylinderGeometry(4.5, 5.8, 1.4, 7));
    const chevronGeo = this.track(new THREE.PlaneGeometry(1.2, 0.7));

    for (let i = 0; i < tileCount; i++) {
      const tile = new THREE.Group();
      tile.position.set(0, 0, 12 - i * tileLen);

      const road = new THREE.Mesh(roadGeo, roadMat);
      road.position.y = -0.1;
      road.receiveShadow = true;
      tile.add(road);

      // Lane divider dashes
      for (const sx of [-1.25, 1.25]) {
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        stripe.position.set(sx, -0.09, 0);
        stripe.receiveShadow = true;
        tile.add(stripe);
      }

      // Warm canyon wooden/stone curbs
      for (const cx of [-4.55, 4.55]) {
        const curb = new THREE.Mesh(curbGeo, curbMat);
        curb.position.set(cx, 0.05, 0);
        curb.castShadow = true;
        curb.receiveShadow = true;
        tile.add(curb);
      }

      // Speed chevrons on center lane
      const chevron = new THREE.Mesh(chevronGeo, chevronMat);
      chevron.rotation.x = -Math.PI * 0.5;
      chevron.position.set(0, 0.02, 0);
      tile.add(chevron);

      // Left canyon mesa cliffs & right distant mountains
      if (i % 2 === 0) {
        const leftCliff = new THREE.Mesh(cliffGeo, cliffMat);
        leftCliff.position.set(-19 - (i % 3) * 2.5, 4.5, 0);
        leftCliff.scale.set(1.2, 1.5, 1.4);
        leftCliff.receiveShadow = true;
        tile.add(leftCliff);

        const cap = new THREE.Mesh(cliffCapGeo, cliffCapMat);
        cap.position.set(-19 - (i % 3) * 2.5, 11.4, 0);
        tile.add(cap);
      } else {
        const rightCliff = new THREE.Mesh(cliffGeo, cliffMat);
        rightCliff.position.set(30 + (i % 2) * 3, 5.2, 0);
        rightCliff.scale.set(1.3, 1.7, 1.3);
        tile.add(rightCliff);
      }

      this.trackTiles.push(tile);
      this.scene.add(tile);
    }

    // Stylized Floating Fantasy Sky Islands in the sunlit distance
    const islandRockMat = this.track(new THREE.MeshStandardMaterial({ color: 0xc2703d, roughness: 0.9 }));
    const islandTopMat = this.track(new THREE.MeshStandardMaterial({ color: 0x4cc764, roughness: 0.8 }));
    const crystalMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.5,
        roughness: 0.25,
      }),
    );
    const islandSpecs = [
      { x: -34, y: 20, z: -78, s: 1.25 },
      { x: 38, y: 24, z: -96, s: 1.45 },
      { x: -16, y: 28, z: -118, s: 1.05 },
      { x: 20, y: 18, z: -68, s: 0.88 },
    ];
    for (let idx = 0; idx < islandSpecs.length; idx++) {
      const spec = islandSpecs[idx];
      const ig = new THREE.Group();
      const underRock = new THREE.Mesh(this.track(new THREE.ConeGeometry(4.2, 7.2, 7)), islandRockMat);
      underRock.rotation.x = Math.PI;
      underRock.position.y = -3.4;
      const grassCap = new THREE.Mesh(this.track(new THREE.CylinderGeometry(4.5, 4.1, 1.2, 7)), islandTopMat);
      grassCap.position.y = 0.6;
      const miniTree = new THREE.Mesh(this.track(new THREE.ConeGeometry(1.4, 3.2, 7)), cliffCapMat);
      miniTree.position.set(-1.1, 2.7, 0.4);
      const crystal = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.95, 0)), crystalMat);
      crystal.position.set(1.4, 2.0, -0.5);
      ig.add(underRock, grassCap, miniTree, crystal);
      ig.position.set(spec.x, spec.y, spec.z);
      ig.scale.setScalar(spec.s);
      this.scene.add(ig);
      this.floatingIslands.push({ group: ig, baseY: spec.y, phase: idx * 1.4 });
    }
  }

  private buildInstancedTrees(): {
    trunks: THREE.InstancedMesh;
    crowns: THREE.InstancedMesh;
    tops: THREE.InstancedMesh;
  } {
    const trunkGeo = this.track(new THREE.CylinderGeometry(0.22, 0.34, 1.8, 7));
    const trunkMat = this.track(new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.9 }));
    const crownGeo = this.track(new THREE.ConeGeometry(1.55, 2.9, 8));
    const crownMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2a9d4f, roughness: 0.8 }));
    const topGeo = this.track(new THREE.ConeGeometry(1.12, 2.2, 8));
    const topMat = this.track(new THREE.MeshStandardMaterial({ color: 0x4cc764, roughness: 0.78 }));

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, TREE_COUNT);
    const tops = new THREE.InstancedMesh(topGeo, topMat, TREE_COUNT);
    trunks.castShadow = true;
    crowns.castShadow = true;
    tops.castShadow = true;

    for (let i = 0; i < TREE_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side < 0 ? -6.8 - Math.random() * 7.5 : 6.8 + Math.random() * 4.2;
      const z = 14 - Math.random() * TRACK_LENGTH;
      const scale = 0.75 + Math.random() * 0.65;
      const rot = Math.random() * Math.PI * 2;
      this.treePositions.push({ x, z, scale, rot });
    }

    this.scene.add(trunks, crowns, tops);
    this.syncTreeInstances(trunks, crowns, tops);
    return { trunks, crowns, tops };
  }

  private syncTreeInstances(
    trunks: THREE.InstancedMesh,
    crowns: THREE.InstancedMesh,
    tops: THREE.InstancedMesh,
  ): void {
    for (let i = 0; i < TREE_COUNT; i++) {
      const t = this.treePositions[i];
      this.dummy.position.set(t.x, 0.9 * t.scale, t.z);
      this.dummy.rotation.set(0, t.rot, 0);
      this.dummy.scale.setScalar(t.scale);
      this.dummy.updateMatrix();
      trunks.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(t.x, 2.55 * t.scale, t.z);
      this.dummy.updateMatrix();
      crowns.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(t.x, 4.15 * t.scale, t.z);
      this.dummy.updateMatrix();
      tops.setMatrixAt(i, this.dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    tops.instanceMatrix.needsUpdate = true;
  }

  private buildInstancedGrass(): THREE.InstancedMesh {
    const geo = this.track(new THREE.ConeGeometry(0.38, 0.85, 5));
    const mat = this.track(new THREE.MeshStandardMaterial({ color: 0x76d654, roughness: 0.85 }));
    const inst = new THREE.InstancedMesh(geo, mat, GRASS_COUNT);

    for (let i = 0; i < GRASS_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (5.2 + Math.random() * 5.2);
      const z = 14 - Math.random() * TRACK_LENGTH;
      const scale = 0.6 + Math.random() * 0.9;
      const rot = Math.random() * Math.PI * 2;
      this.grassPositions.push({ x, z, scale, rot });
    }
    this.scene.add(inst);
    this.syncGrassInstances(inst);
    return inst;
  }

  private syncGrassInstances(inst: THREE.InstancedMesh): void {
    for (let i = 0; i < GRASS_COUNT; i++) {
      const g = this.grassPositions[i];
      this.dummy.position.set(g.x, 0.32 * g.scale, g.z);
      this.dummy.rotation.set(0, g.rot, 0);
      this.dummy.scale.setScalar(g.scale);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  private buildInstancedCoins(): THREE.InstancedMesh {
    const coinGeo = this.track(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 16));
    coinGeo.rotateX(Math.PI * 0.5);
    const coinMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xd97706,
        emissiveIntensity: 0.4,
        metalness: 0.65,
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
    const woodMat = this.track(new THREE.MeshStandardMaterial({ color: 0xa45a28, roughness: 0.85 }));
    const stripeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: kind === 'hurdle' ? 0xfacc15 : 0x0284c7,
        emissive: kind === 'hurdle' ? 0xb45309 : 0x0369a1,
        emissiveIntensity: 0.35,
        roughness: 0.35,
      }),
    );

    if (kind === 'hurdle') {
      // Ground low wooden hurdle (Jump over!)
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
      // Overhead timber beam (Squat under!)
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

      // Floating "↓" accent stripe on beam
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

      // Glowing Rainbow Energy Curtain Shader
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

      // High-contrast Answer Number Panel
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

      // Rounded card pill
      ctx.fillStyle = fills[idx];
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(10, 10, canvas.width - 20, canvas.height - 20, 28);
      ctx.fill();
      ctx.stroke();

      // Shape badge + giant number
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

  private buildLazyNumberBoss(): THREE.Mesh {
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

    // Chubby round lazy monster body
    const body = new THREE.Mesh(this.track(new THREE.SphereGeometry(2.6, 20, 18)), bodyMat);
    body.position.y = 2.8;
    body.scale.set(1.1, 0.96, 0.92);
    body.castShadow = true;
    this.bossGroup.add(body);

    const belly = new THREE.Mesh(this.track(new THREE.SphereGeometry(1.75, 16, 14)), bellyMat);
    belly.position.set(0, 2.35, 1.45);
    this.bossGroup.add(belly);

    // Sleepy goofy eyes + eyelids
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.46, 12, 12)), eyeWhite);
      eye.position.set(side * 0.88, 3.65, 2.02);
      const pupil = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.2, 10, 10)), pupilMat);
      pupil.position.set(side * 0.88, 3.55, 2.42);
      const eyelid = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.95, 0.26, 0.5)), bodyMat);
      eyelid.position.set(side * 0.88, 3.92, 2.15);
      eyelid.rotation.z = side * 0.22;
      this.bossGroup.add(eye, pupil, eyelid);

      // Cute horns
      const horn = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.36, 1.1, 8)), hornMat);
      horn.position.set(side * 1.45, 5.15, 0.2);
      horn.rotation.z = -side * 0.38;
      this.bossGroup.add(horn);
    }

    // Golden Crown on head
    const crown = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.78, 0.62, 0.68, 6)), crownMat);
    crown.position.set(0, 5.45, 0.15);
    this.bossGroup.add(crown);

    // Chubby waving arms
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

    // Translucent Boss Energy Shield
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

  private scrollEnvironment(dt: number, worldSpeed: number): void {
    const dz = worldSpeed * dt;
    const tileLen = 17;
    const totalLen = this.trackTiles.length * tileLen;

    for (const tile of this.trackTiles) {
      tile.position.z += dz;
      if (tile.position.z > 24) {
        tile.position.z -= totalLen;
      }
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

    for (const t of this.treePositions) {
      t.z += dz;
      if (t.z > 18) {
        t.z -= TRACK_LENGTH;
      }
    }
    this.syncTreeInstances(this.treeTrunkInst, this.treeCrownInst, this.treeTopInst);

    for (const g of this.grassPositions) {
      g.z += dz;
      if (g.z > 18) {
        g.z -= TRACK_LENGTH;
      }
    }
    this.syncGrassInstances(this.grassInst);
  }

  private spawnRandomObstacle(): void {
    const lane = Math.floor(Math.random() * 3) as LaneIndex;
    const kind = Math.random() < 0.54 ? 'hurdle' : 'overhead';
    const pool = kind === 'hurdle' ? this.hurdlePool : this.overheadPool;
    const item = pool.acquire();
    item.lane = lane;
    item.z = -72;
    item.group.position.set(LANE_X[lane], 0, item.z);

    // Reward aerial coins over hurdles!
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

        // Forgiving hitbox + 280ms webcam action input buffering around player Z = 0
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

      // Fever Golden Magnet pulls nearby coins smoothly into the player!
      if (feverActive && c.z > -12 && c.z < 2.5) {
        c.x += (playerPos.x - c.x) * Math.min(1, dt * 11);
        c.y += (pY - c.y) * Math.min(1, dt * 11);
      }

      const distSq =
        (c.x - playerPos.x) ** 2 + (c.y - pY) ** 2 + (c.z - playerPos.z) ** 2;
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

    // Animate glowing energy curtains
    for (const u of gate.curtainUniforms) {
      u.uTime.value += dt;
    }

    // Slightly calmer approach speed so students have comfortable reading time
    gate.z += worldSpeed * 0.86 * dt;
    gate.group.position.z = gate.z;

    if (!gate.resolved && gate.z >= -0.4) {
      gate.resolved = true;
      const question = gate.question;
      const hitPos = new THREE.Vector3(playerPos.x, 1.8, 0);
      this.callbacks.onGateEntered(question, playerLane, hitPos);

      // If this was the Boss Ultimate gate and answered correctly, send Boss flying!
      if (question.isBossUltimate && playerLane === question.correctLane && this.bossVisible) {
        this.launchBossIntoSky();
      } else if (question.isBossUltimate && playerLane !== question.correctLane) {
        // Let student retry ultimate gate after 2.5s visual array lesson!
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

    const t = performance.now() * 0.004;
    this.bossGroup.position.z += (this.bossBaseZ - this.bossGroup.position.z) * Math.min(1, dt * 2.5);
    this.bossGroup.position.x = Math.sin(t * 0.8) * 1.9;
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

  public dispose(): void {
    this.hurdlePool.dispose();
    this.overheadPool.dispose();
    this.gatePool.dispose();
    this.player.dispose();
    this.juice.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
