import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ArmPoseSnapshot, PostureState } from '../controllers/PoseController';

export type FlameThemeId = 'classic' | 'lightning' | 'rainbow' | 'galaxy';
export type GearId = 'none' | 'dino' | 'crown' | 'cape';
export type ShoeId = 'classic' | 'goldstar' | 'neon';

export interface AvatarCosmetics {
  flame: FlameThemeId;
  gear: GearId;
  shoe: ShoeId;
}

interface HairEmber {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  rotY: number;
}

interface ColoredPartSpec {
  geo: THREE.BufferGeometry;
  color: number;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

const FLAME_THEMES: Record<
  FlameThemeId,
  { core: THREE.Color; mid: THREE.Color; tip: THREE.Color; headband: number; ember: number }
> = {
  classic: {
    core: new THREE.Color(0xfff07a),
    mid: new THREE.Color(0xff8414),
    tip: new THREE.Color(0xf22e0d),
    headband: 0xff7315,
    ember: 0xffb703,
  },
  lightning: {
    core: new THREE.Color(0xecfeff),
    mid: new THREE.Color(0x38bdf8),
    tip: new THREE.Color(0x2563eb),
    headband: 0x0ea5e9,
    ember: 0x7dd3fc,
  },
  rainbow: {
    core: new THREE.Color(0xfef08a),
    mid: new THREE.Color(0x34d399),
    tip: new THREE.Color(0xec4899),
    headband: 0xf43f5e,
    ember: 0xfde047,
  },
  galaxy: {
    core: new THREE.Color(0xf5d0fe),
    mid: new THREE.Color(0xa855f7),
    tip: new THREE.Color(0x3b82f6),
    headband: 0xa855f7,
    ember: 0xe879f9,
  },
};

function mergeColoredParts(parts: ColoredPartSpec[]): THREE.BufferGeometry {
  const ready: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    part.geo.dispose();

    // Strip uv/tangent so all primitives share identical attributes (position + normal + color)
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.tangent) g.deleteAttribute('tangent');
    if (!g.attributes.normal) g.computeVertexNormals();

    pos.set(...(part.pos ?? [0, 0, 0]));
    euler.set(...(part.rot ?? [0, 0, 0]));
    quat.setFromEuler(euler);
    scl.set(...(part.scale ?? [1, 1, 1]));
    mat4.compose(pos, quat, scl);
    g.applyMatrix4(mat4);

    col.setHex(part.color);
    const vCount = g.attributes.position.count;
    const colors = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ready.push(g);
  }

  const merged = mergeGeometries(ready, false);
  for (const r of ready) r.dispose();
  if (!merged) {
    throw new Error('Failed to merge avatar segment geometry');
  }
  return merged;
}

function createRadialHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 250, 210, 0.95)');
  grad.addColorStop(0.32, 'rgba(255, 178, 36, 0.58)');
  grad.addColorStop(0.7, 'rgba(255, 102, 20, 0.16)');
  grad.addColorStop(1, 'rgba(255, 80, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-Craft Stylized Athletic Runner Avatar (Draw-Call Optimized & Critically-Damped Smooth):
 * - Rigid sub-parts inside each articulated bone are merged into single vertex-colored meshes
 *   (slashing draw calls from ~60 down to ~15 while keeping crisp charcoal/white/neon-orange contrast!)
 * - Critically-damped spring lateral movement for silky-smooth lane switching + natural banking
 * - Real-time 1:1 Arm Pose Mirroring from webcam / fallback hand-punch input
 * - InstancedMesh floating flame embers + lightweight AdditiveBlending radial halo sprite
 */
export class PlayerAvatar {
  public readonly root = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly pelvisGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();

  // Hierarchical Limb Pivots
  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();

  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  // Dynamic Hair, Flame Trail, Instanced Embers & Unlockable 3D Gear
  private readonly ponytailRoot = new THREE.Group();
  private readonly flameUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0.45 },
    uCore: { value: FLAME_THEMES.classic.core.clone() },
    uMid: { value: FLAME_THEMES.classic.mid.clone() },
    uTip: { value: FLAME_THEMES.classic.tip.clone() },
  };
  private readonly flameMesh: THREE.Mesh;
  private readonly hairEmbers: HairEmber[] = [];
  private readonly emberInst: THREE.InstancedMesh;
  private readonly emberMat: THREE.MeshBasicMaterial;
  private readonly emberDummy = new THREE.Object3D();

  private readonly headbandMat: THREE.MeshStandardMaterial;
  private readonly shoeAccentMat: THREE.MeshStandardMaterial;
  private readonly auraGroup = new THREE.Group();
  private readonly auraRing: THREE.Mesh;
  private readonly auraHaloSprite: THREE.Sprite;
  private readonly contactShadow: THREE.Mesh;

  // Cosmetic 3D Attachments
  private readonly dinoHoodGroup = new THREE.Group();
  private readonly crownGroup = new THREE.Group();
  private readonly capeMesh: THREE.Mesh;

  // External GLTF / Mixamo support
  private externalModel: THREE.Object3D | null = null;
  private externalMixer: THREE.AnimationMixer | null = null;
  private externalActions: Partial<Record<'run' | 'jump' | 'squat' | 'idle', THREE.AnimationAction>> = {};
  private activeExternalKey: 'run' | 'jump' | 'squat' | 'idle' = 'run';

  // Smooth Critically-Damped Spring Lateral Kinematics
  private currentX = 0;
  private lateralVelX = 0;
  private smoothBankZ = 0;

  // Smoothed 1:1 Arm Pose Mirroring State
  private smoothLeftPitch = 0;
  private smoothLeftRoll = -0.14;
  private smoothLeftElbow = 0.92;
  private smoothRightPitch = 0;
  private smoothRightRoll = 0.14;
  private smoothRightElbow = 0.92;

  private runPhase = 0;
  private jumpHeight = 0;
  private jumpVelocity = 0;
  private jumpSpin = 0;
  private inAir = false;
  private stumbleTimer = 0;
  private victoryMode = false;
  private squatBlend = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(gltf?: GLTF) {
    this.root.add(this.bodyGroup);

    // Grounding soft contact shadow directly beneath runner on sunlit dirt path
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 64;
    shadowCanvas.height = 64;
    const sctx = shadowCanvas.getContext('2d')!;
    const sgrad = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    sgrad.addColorStop(0, 'rgba(15, 23, 42, 0.44)');
    sgrad.addColorStop(0.65, 'rgba(15, 23, 42, 0.18)');
    sgrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    sctx.fillStyle = sgrad;
    sctx.fillRect(0, 0, 64, 64);
    const shadowTex = this.track(new THREE.CanvasTexture(shadowCanvas));
    this.contactShadow = new THREE.Mesh(
      this.track(new THREE.PlaneGeometry(1.35, 1.35)),
      this.track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    this.contactShadow.rotation.x = -Math.PI * 0.5;
    this.contactShadow.position.y = 0.025;
    this.root.add(this.contactShadow);

    // Shared High-Contrast Vertex-Colored Sportswear Material (1 material across all body segments!)
    const bodyVertexMat = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.48,
        metalness: 0.04,
      }),
    );

    this.shoeAccentMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff6b1a,
        emissive: 0xea580c,
        emissiveIntensity: 0.42,
        roughness: 0.3,
      }),
    );

    this.headbandMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff7315,
        emissive: 0xff6a00,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
    );

    // Animated Fiery Hair Flame Trail Shader (AdditiveBlending)
    const flameMat = this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: this.flameUniforms,
        vertexShader: `
          uniform float uTime;
          uniform float uIntensity;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            float tip = 1.0 - uv.y;
            p.x += sin(uv.y * 9.0 - uTime * 11.0) * 0.08 * tip * (0.6 + uIntensity);
            p.y += cos(uv.y * 7.0 - uTime * 9.0) * 0.05 * tip * (0.6 + uIntensity);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uIntensity;
          uniform vec3 uCore;
          uniform vec3 uMid;
          uniform vec3 uTip;
          varying vec2 vUv;
          void main() {
            float flame = 1.0 - vUv.y;
            float flicker = 0.78 + 0.22 * sin(vUv.y * 16.0 - uTime * 15.0 + vUv.x * 6.0);
            vec3 col = mix(uCore, uMid, smoothstep(0.0, 0.55, flame));
            col = mix(col, uTip, smoothstep(0.5, 1.0, flame));
            float alpha = smoothstep(1.0, 0.12, flame) * flicker * clamp(0.45 + uIntensity * 0.75, 0.0, 1.0);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );

    const flameGeo = this.track(new THREE.ConeGeometry(0.18, 0.96, 12, 8, true));
    flameGeo.rotateX(Math.PI * 0.5);
    flameGeo.translate(0, 0, 0.48);
    this.flameMesh = new THREE.Mesh(flameGeo, flameMat);

    // Unlockable Hero Rainbow Cape mesh (attached to upper back of torso)
    const capeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xec4899,
        emissiveIntensity: 0.28,
        roughness: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    const capeGeo = this.track(new THREE.PlaneGeometry(0.56, 0.88, 2, 4));
    capeGeo.translate(0, -0.44, 0);
    this.capeMesh = new THREE.Mesh(capeGeo, capeMat);
    this.capeMesh.visible = false;

    if (gltf) {
      this.setupExternalGltf(gltf);
    } else {
      this.buildProceduralAthlete(bodyVertexMat);
    }

    // InstancedMesh Floating AdditiveBlending Hair Ember Particles (14 embers = 1 draw call!)
    const emberCount = 14;
    const emberGeo = this.track(new THREE.OctahedronGeometry(0.052, 0));
    this.emberMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffb703,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.emberInst = new THREE.InstancedMesh(emberGeo, this.emberMat, emberCount);
    this.emberInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.emberInst.frustumCulled = false;
    this.root.add(this.emberInst);

    for (let i = 0; i < emberCount; i++) {
      this.hairEmbers.push({
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        age: i * 0.07,
        life: 0.45 + (i % 4) * 0.12,
        rotY: i * 0.6,
      });
      this.emberDummy.scale.setScalar(0);
      this.emberDummy.updateMatrix();
      this.emberInst.setMatrixAt(i, this.emberDummy.matrix);
    }
    this.emberInst.instanceMatrix.needsUpdate = true;

    // Lightweight Kinetic Golden Aura Ring + Additive Radial Glow Halo Sprite (zero post-processing cost!)
    const auraMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffb703,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.auraRing = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.76, 0.038, 8, 28)), auraMat);
    this.auraRing.rotation.x = Math.PI * 0.5 - 0.22;
    this.auraRing.position.y = 0.96;
    this.auraGroup.add(this.auraRing);

    const haloTex = this.track(createRadialHaloTexture());
    const haloMat = this.track(
      new THREE.SpriteMaterial({
        map: haloTex,
        color: 0xffc83d,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.auraHaloSprite = new THREE.Sprite(haloMat);
    this.auraHaloSprite.position.set(0, 1.48, 0.16);
    this.auraHaloSprite.scale.set(1.65, 1.65, 1);
    this.auraGroup.add(this.auraHaloSprite);

    this.root.add(this.auraGroup);
  }

  public applyCosmetics(cosmetics: AvatarCosmetics): void {
    const theme = FLAME_THEMES[cosmetics.flame] ?? FLAME_THEMES.classic;
    this.flameUniforms.uCore.value.copy(theme.core);
    this.flameUniforms.uMid.value.copy(theme.mid);
    this.flameUniforms.uTip.value.copy(theme.tip);
    this.headbandMat.color.setHex(theme.headband);
    this.headbandMat.emissive.setHex(theme.headband);
    this.emberMat.color.setHex(theme.ember);
    (this.auraHaloSprite.material as THREE.SpriteMaterial).color.setHex(theme.ember);

    this.dinoHoodGroup.visible = cosmetics.gear === 'dino';
    this.crownGroup.visible = cosmetics.gear === 'crown';
    this.capeMesh.visible = cosmetics.gear === 'cape';

    if (cosmetics.shoe === 'goldstar') {
      this.shoeAccentMat.color.setHex(0xfacc15);
      this.shoeAccentMat.emissive.setHex(0xd97706);
      this.shoeAccentMat.emissiveIntensity = 0.75;
    } else if (cosmetics.shoe === 'neon') {
      this.shoeAccentMat.color.setHex(0x38bdf8);
      this.shoeAccentMat.emissive.setHex(0x0ea5e9);
      this.shoeAccentMat.emissiveIntensity = 0.85;
    } else {
      this.shoeAccentMat.color.setHex(0xff6b1a);
      this.shoeAccentMat.emissive.setHex(0xea580c);
      this.shoeAccentMat.emissiveIntensity = 0.42;
    }
  }

  public setGlowHaloVisible(visible: boolean): void {
    this.auraHaloSprite.visible = visible;
  }

  private setupExternalGltf(gltf: GLTF): void {
    const model = gltf.scene;
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (size.y > 0.01) {
      const scale = 1.75 / size.y;
      model.scale.setScalar(scale);
      const scaledBox = new THREE.Box3().setFromObject(model);
      model.position.y = -scaledBox.min.y;
    }
    model.rotation.y = Math.PI;

    this.externalModel = model;
    this.bodyGroup.add(model);

    this.flameMesh.position.set(0, 1.56, 0.14);
    this.bodyGroup.add(this.flameMesh);

    if (gltf.animations.length > 0) {
      this.externalMixer = new THREE.AnimationMixer(model);
      const findClip = (re: RegExp) => gltf.animations.find((c) => re.test(c.name));
      const runClip = findClip(/run|sprint|jog/i) ?? gltf.animations[0];
      const jumpClip = findClip(/jump|flip|leap/i);
      const squatClip = findClip(/squat|crouch|slide|duck/i);
      const idleClip = findClip(/idle|stand/i);

      this.externalActions.run = this.externalMixer.clipAction(runClip);
      if (jumpClip) this.externalActions.jump = this.externalMixer.clipAction(jumpClip);
      if (squatClip) this.externalActions.squat = this.externalMixer.clipAction(squatClip);
      if (idleClip) this.externalActions.idle = this.externalMixer.clipAction(idleClip);
      this.externalActions.run.play();
    }
  }

  private buildProceduralAthlete(bodyMat: THREE.MeshStandardMaterial): void {
    // High-contrast Ring Fit athletic color palette
    const SKIN = 0xf9c89b;
    const TANK_WHITE = 0xf8fafc;
    const CHARCOAL = 0x222831;
    const NEON_ORANGE = 0xff6b1a;
    const HAIR_DARK = 0x3b1d14;
    const EYE_DARK = 0x0f172a;
    const SOLE_WHITE = 0xffffff;
    const SHOE_UPPER = 0x2b3442;

    // 1. Pelvis Segment (1 merged draw call: charcoal hips + neon-orange waistband)
    this.pelvisGroup.position.set(0, 0.94, 0);
    this.bodyGroup.add(this.pelvisGroup);
    const pelvisGeo = this.track(
      mergeColoredParts([
        {
          geo: new THREE.CapsuleGeometry(0.185, 0.12, 8, 14),
          color: CHARCOAL,
          scale: [1.12, 0.95, 0.85],
        },
        {
          geo: new THREE.TorusGeometry(0.19, 0.025, 8, 20),
          color: NEON_ORANGE,
          pos: [0, 0.12, 0],
          rot: [Math.PI * 0.5, 0, 0],
          scale: [1.08, 0.84, 1],
        },
      ]),
    );
    const pelvisMesh = new THREE.Mesh(pelvisGeo, bodyMat);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.pelvisGroup.add(pelvisMesh);

    // 2. Torso Segment (1 merged draw call: sculpted midriff + white athletic tank + neon back trim + chest ring + neck)
    this.torsoGroup.position.set(0, 0.14, 0);
    this.pelvisGroup.add(this.torsoGroup);
    const waistProfile = [
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(0.155, 0.08),
      new THREE.Vector2(0.175, 0.14),
    ];
    const tankProfile = [
      new THREE.Vector2(0.178, 0.11),
      new THREE.Vector2(0.206, 0.24),
      new THREE.Vector2(0.242, 0.39),
      new THREE.Vector2(0.218, 0.49),
      new THREE.Vector2(0.126, 0.53),
    ];
    const torsoGeo = this.track(
      mergeColoredParts([
        { geo: new THREE.LatheGeometry(waistProfile, 16), color: SKIN, scale: [1.08, 1, 0.78] },
        { geo: new THREE.LatheGeometry(tankProfile, 18), color: TANK_WHITE, scale: [1.12, 1, 0.76] },
        { geo: new THREE.BoxGeometry(0.12, 0.32, 0.04), color: NEON_ORANGE, pos: [0, 0.32, 0.178] },
        { geo: new THREE.TorusGeometry(0.068, 0.018, 8, 18), color: NEON_ORANGE, pos: [0, 0.33, -0.18] },
        { geo: new THREE.CylinderGeometry(0.068, 0.078, 0.12, 10), color: SKIN, pos: [0, 0.55, 0] },
      ]),
    );
    const torsoMesh = new THREE.Mesh(torsoGeo, bodyMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.torsoGroup.add(torsoMesh);

    // Unlockable Hero Cape attached to upper back (+Z)
    this.capeMesh.position.set(0, 0.48, 0.19);
    this.capeMesh.rotation.x = 0.28;
    this.torsoGroup.add(this.capeMesh);

    // 3. Head Segment (1 merged draw call: head + eyes + hair cap; plus dynamic glowing headband)
    this.headGroup.position.set(0, 0.73, 0);
    this.torsoGroup.add(this.headGroup);
    const headGeo = this.track(
      mergeColoredParts([
        { geo: new THREE.SphereGeometry(0.205, 16, 14), color: SKIN, scale: [0.95, 1.04, 0.96] },
        { geo: new THREE.SphereGeometry(0.028, 8, 8), color: EYE_DARK, pos: [-0.07, 0.01, -0.186] },
        { geo: new THREE.SphereGeometry(0.028, 8, 8), color: EYE_DARK, pos: [0.07, 0.01, -0.186] },
        {
          geo: new THREE.SphereGeometry(0.218, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
          color: HAIR_DARK,
          pos: [0, 0.035, 0.02],
        },
      ]),
    );
    const headMesh = new THREE.Mesh(headGeo, bodyMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    const headband = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.208, 0.032, 8, 22)),
      this.headbandMat,
    );
    headband.rotation.x = Math.PI * 0.5;
    headband.position.set(0, 0.068, 0);
    this.headGroup.add(headband);

    // Cosmetic 1: Cute Emerald Dino Hood (merged into 1 draw call!)
    const dinoGeo = this.track(
      mergeColoredParts([
        {
          geo: new THREE.SphereGeometry(0.24, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
          color: 0x22c55e,
          pos: [0, 0.05, 0.01],
        },
        { geo: new THREE.ConeGeometry(0.055, 0.14, 5), color: 0xfacc15, pos: [0, 0.28, -0.05], rot: [0.2, 0, 0] },
        { geo: new THREE.ConeGeometry(0.055, 0.14, 5), color: 0xfacc15, pos: [0, 0.23, 0.06], rot: [0.55, 0, 0] },
        { geo: new THREE.ConeGeometry(0.055, 0.14, 5), color: 0xfacc15, pos: [0, 0.18, 0.17], rot: [0.9, 0, 0] },
      ]),
    );
    this.dinoHoodGroup.add(new THREE.Mesh(dinoGeo, bodyMat));
    this.dinoHoodGroup.visible = false;
    this.headGroup.add(this.dinoHoodGroup);

    // Cosmetic 2: Champion Gold Crown (1 draw call)
    const crownMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        metalness: 0.65,
        roughness: 0.22,
      }),
    );
    const crownMesh = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.15, 0.12, 0.16, 6)), crownMat);
    crownMesh.position.set(0, 0.27, 0);
    this.crownGroup.add(crownMesh);
    this.crownGroup.visible = false;
    this.headGroup.add(this.crownGroup);

    // Dynamic Articulated Ponytail -> Glowing Flame Hair (1 solid core + 1 additive flame shader)
    this.ponytailRoot.position.set(0, 0.09, 0.21);
    this.headGroup.add(this.ponytailRoot);

    const ponyCoreGeo = this.track(
      mergeColoredParts([
        { geo: new THREE.TorusGeometry(0.062, 0.022, 8, 14), color: 0xffffff },
        { geo: new THREE.ConeGeometry(0.115, 0.56, 10), color: 0xffffff, pos: [0, 0.02, 0.26], rot: [Math.PI * 0.52, 0, 0] },
      ]),
    );
    const ponyCore = new THREE.Mesh(ponyCoreGeo, this.headbandMat);
    this.ponytailRoot.add(ponyCore);

    this.flameMesh.position.set(0, 0.03, 0.14);
    this.ponytailRoot.add(this.flameMesh);

    // 4. Hierarchical Arms (Each upper arm = 1 draw call; each forearm + glowing wristband + hand = 1 draw call!)
    const upperArmMergedGeo = this.track(
      mergeColoredParts([
        { geo: new THREE.SphereGeometry(0.068, 10, 8), color: SKIN },
        { geo: new THREE.CapsuleGeometry(0.056, 0.21, 6, 10), color: SKIN, pos: [0, -0.14, 0] },
      ]),
    );
    const forearmMergedGeo = this.track(
      mergeColoredParts([
        { geo: new THREE.CapsuleGeometry(0.046, 0.2, 6, 10), color: SKIN, pos: [0, -0.12, 0] },
        { geo: new THREE.CylinderGeometry(0.053, 0.053, 0.062, 10), color: NEON_ORANGE, pos: [0, -0.21, 0] },
        { geo: new THREE.SphereGeometry(0.054, 10, 8), color: SKIN, pos: [0, -0.265, 0] },
      ]),
    );

    const buildArm = (side: -1 | 1, shoulderPivot: THREE.Group, elbowPivot: THREE.Group) => {
      shoulderPivot.position.set(side * 0.275, 0.45, 0);
      const upper = new THREE.Mesh(upperArmMergedGeo, bodyMat);
      shoulderPivot.add(upper);

      elbowPivot.position.set(0, -0.27, 0);
      const lower = new THREE.Mesh(forearmMergedGeo, bodyMat);
      elbowPivot.add(lower);

      shoulderPivot.add(elbowPivot);
      this.torsoGroup.add(shoulderPivot);
    };
    buildArm(-1, this.leftShoulder, this.leftElbow);
    buildArm(1, this.rightShoulder, this.rightElbow);

    // 5. Hierarchical Legs + Detailed Athletic Running Sneakers (1 draw call per thigh, 1 per lower leg+sneaker!)
    const buildLeg = (side: -1 | 1, hipPivot: THREE.Group, kneePivot: THREE.Group) => {
      hipPivot.position.set(side * 0.125, -0.05, 0);

      const thighMergedGeo = this.track(
        mergeColoredParts([
          { geo: new THREE.CapsuleGeometry(0.086, 0.3, 8, 12), color: CHARCOAL, pos: [0, -0.2, 0] },
          { geo: new THREE.CapsuleGeometry(0.022, 0.28, 4, 8), color: NEON_ORANGE, pos: [side * 0.082, -0.2, 0] },
        ]),
      );
      const thighMesh = new THREE.Mesh(thighMergedGeo, bodyMat);
      thighMesh.castShadow = true;
      hipPivot.add(thighMesh);

      kneePivot.position.set(0, -0.41, 0);
      const lowerLegMergedGeo = this.track(
        mergeColoredParts([
          { geo: new THREE.CapsuleGeometry(0.068, 0.14, 6, 10), color: CHARCOAL, pos: [0, -0.11, 0] },
          { geo: new THREE.TorusGeometry(0.066, 0.014, 6, 14), color: NEON_ORANGE, pos: [0, -0.2, 0], rot: [Math.PI * 0.5, 0, 0] },
          { geo: new THREE.CapsuleGeometry(0.052, 0.14, 6, 10), color: SKIN, pos: [0, -0.28, 0] },
          {
            geo: new THREE.CapsuleGeometry(0.068, 0.15, 6, 10),
            color: SOLE_WHITE,
            pos: [0, -0.46, -0.045],
            rot: [Math.PI * 0.5, 0, 0],
            scale: [1.05, 1.0, 0.52],
          },
          {
            geo: new THREE.CapsuleGeometry(0.062, 0.13, 6, 10),
            color: SHOE_UPPER,
            pos: [0, -0.42, -0.035],
            rot: [Math.PI * 0.5, 0, 0],
            scale: [1.0, 1.0, 0.72],
          },
          { geo: new THREE.SphereGeometry(0.062, 8, 8), color: NEON_ORANGE, pos: [0, -0.41, 0.04] },
          { geo: new THREE.SphereGeometry(0.056, 8, 8), color: NEON_ORANGE, pos: [0, -0.43, -0.14], scale: [1.05, 0.65, 1.1] },
        ]),
      );
      const lowerLegMesh = new THREE.Mesh(lowerLegMergedGeo, bodyMat);
      kneePivot.add(lowerLegMesh);

      hipPivot.add(kneePivot);
      this.pelvisGroup.add(hipPivot);
    };
    buildLeg(-1, this.leftHip, this.leftKnee);
    buildLeg(1, this.rightHip, this.rightKnee);
  }

  public triggerJump(boostVelocity = 9.5): void {
    if (!this.inAir || boostVelocity > this.jumpVelocity + 1.5) {
      this.inAir = true;
      this.jumpVelocity = boostVelocity;
      this.jumpSpin = 0;
    }
  }

  public triggerStumble(): void {
    this.stumbleTimer = 2.5;
  }

  public setVictoryMode(active: boolean): void {
    this.victoryMode = active;
  }

  public reset(): void {
    this.currentX = 0;
    this.lateralVelX = 0;
    this.smoothBankZ = 0;
    this.root.position.set(0, 0, 0);
    this.jumpHeight = 0;
    this.jumpVelocity = 0;
    this.jumpSpin = 0;
    this.inAir = false;
    this.stumbleTimer = 0;
    this.victoryMode = false;
    this.squatBlend = 0;
    this.bodyGroup.rotation.set(0, 0, 0);
    this.bodyGroup.scale.set(1, 1, 1);
  }

  public getHeight(): number {
    return this.jumpHeight;
  }

  public isJumping(): boolean {
    return this.inAir || this.jumpHeight > 0.32;
  }

  public update(
    dt: number,
    targetX: number,
    posture: PostureState,
    runIntensity: number,
    feverActive: boolean,
    armPose?: ArmPoseSnapshot,
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    // Silky-smooth critically-damped spring lateral lane transition (stiffness=96, damping=19.6)
    const stiffness = 96;
    const damping = 19.6;
    const displacement = targetX - this.currentX;
    const accel = displacement * stiffness - this.lateralVelX * damping;
    this.lateralVelX += accel * safeDt;
    this.currentX += this.lateralVelX * safeDt;
    if (Math.abs(displacement) < 0.002 && Math.abs(this.lateralVelX) < 0.01) {
      this.currentX = targetX;
      this.lateralVelX = 0;
    }
    this.root.position.x = this.currentX;

    // Smooth bank roll & subtle yaw turn while gliding across lanes
    const targetBank = THREE.MathUtils.clamp(-this.lateralVelX * 0.038, -0.28, 0.28);
    this.smoothBankZ += (targetBank - this.smoothBankZ) * Math.min(1, safeDt * 14);
    const laneYaw = THREE.MathUtils.clamp(-this.lateralVelX * 0.022, -0.18, 0.18);

    // Jump arc physics & athletic forward somersault
    if (this.inAir) {
      this.jumpHeight += this.jumpVelocity * safeDt;
      this.jumpVelocity -= 24.5 * safeDt;
      this.jumpSpin += safeDt * 10.4;
      if (this.jumpHeight <= 0) {
        this.jumpHeight = 0;
        this.jumpVelocity = 0;
        this.jumpSpin = 0;
        this.inAir = false;
      }
    }

    if (this.stumbleTimer > 0) {
      this.stumbleTimer = Math.max(0, this.stumbleTimer - safeDt);
    }

    this.bodyGroup.position.y = this.jumpHeight;

    // Grounding shadow scales smoothly with jump height
    const shadowScale = Math.max(0.42, 1 - this.jumpHeight * 0.2);
    this.contactShadow.scale.setScalar(shadowScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.2,
      1 - this.jumpHeight * 0.3,
    );

    if (this.externalMixer) {
      const wanted: 'run' | 'jump' | 'squat' | 'idle' = this.inAir
        ? 'jump'
        : posture === 'squat'
          ? 'squat'
          : runIntensity < 0.08
            ? 'idle'
            : 'run';
      const nextAction = this.externalActions[wanted] ?? this.externalActions.run;
      if (nextAction && wanted !== this.activeExternalKey) {
        const prevAction = this.externalActions[this.activeExternalKey];
        if (prevAction && prevAction !== nextAction) {
          prevAction.fadeOut(0.16);
        }
        nextAction.reset().fadeIn(0.16).play();
        this.activeExternalKey = wanted;
      }
      this.externalMixer.timeScale = wanted === 'run' ? 0.65 + runIntensity * 1.15 : 1.0;
      this.externalMixer.update(safeDt);
    }

    const strideFreq = 4.8 + runIntensity * 12.2;
    this.runPhase += safeDt * strideFreq;
    const squatTarget = !this.inAir && posture === 'squat' ? 1 : 0;
    this.squatBlend += (squatTarget - this.squatBlend) * Math.min(1, safeDt * 15);
    const joyFactor = Math.max(0, (runIntensity - 0.62) / 0.38);

    if (!this.externalModel) {
      if (this.victoryMode) {
        const hop = Math.abs(Math.sin(performance.now() * 0.008)) * 0.55;
        this.bodyGroup.position.y = hop;
        this.bodyGroup.rotation.set(0, Math.sin(performance.now() * 0.004) * 0.25, 0);
        this.pelvisGroup.position.y = 0.94;
        this.pelvisGroup.rotation.set(0, 0, 0);
        this.torsoGroup.rotation.set(-0.08, 0, 0);
        this.headGroup.rotation.set(0, 0, 0);
        this.leftShoulder.rotation.set(2.7, 0, -0.35);
        this.rightShoulder.rotation.set(2.7, 0, 0.35);
        this.leftElbow.rotation.x = 0.3;
        this.rightElbow.rotation.x = 0.3;
        this.leftHip.rotation.x = 0.15;
        this.rightHip.rotation.x = -0.15;
        this.leftKnee.rotation.x = -0.22;
        this.rightKnee.rotation.x = -0.22;
      } else if (this.stumbleTimer > 0) {
        const wob = Math.sin(this.stumbleTimer * 14) * 0.22;
        this.bodyGroup.rotation.set(0.14, wob, wob * 0.45);
        this.pelvisGroup.position.y = 0.88;
        this.torsoGroup.rotation.set(-0.18, -wob, 0);
        this.headGroup.rotation.set(0, 0, 0);
        this.leftShoulder.rotation.set(0.85 + wob, 0, -0.35);
        this.rightShoulder.rotation.set(0.85 - wob, 0, 0.35);
        this.leftElbow.rotation.x = 0.7;
        this.rightElbow.rotation.x = 0.7;
      } else if (this.inAir) {
        this.bodyGroup.rotation.set(-Math.min(Math.PI * 2, this.jumpSpin), laneYaw, this.smoothBankZ);
        this.pelvisGroup.position.y = 0.92;
        this.torsoGroup.rotation.set(-0.32, 0, 0);
        this.headGroup.rotation.set(0, 0, 0);
        this.leftShoulder.rotation.set(1.85, 0, -0.22);
        this.rightShoulder.rotation.set(1.85, 0, 0.22);
        this.leftElbow.rotation.x = 1.25;
        this.rightElbow.rotation.x = 1.25;
        this.leftHip.rotation.x = 1.15;
        this.rightHip.rotation.x = 0.72;
        this.leftKnee.rotation.x = -1.72;
        this.rightKnee.rotation.x = -1.35;
      } else {
        // True forward (-Z) running biomechanics
        const sq = this.squatBlend;
        const amp = (0.24 + runIntensity * 0.84) * (1 - sq * 0.55);
        const s = Math.sin(this.runPhase);
        const c = Math.cos(this.runPhase);

        const bounce = Math.abs(c) * (0.08 + joyFactor * 0.055) * runIntensity * (1 - sq);
        this.pelvisGroup.position.y = THREE.MathUtils.lerp(0.92 + bounce, 0.58, sq);
        this.pelvisGroup.rotation.set(0, -s * (0.14 + joyFactor * 0.06) * (1 - sq), 0);

        const forwardLean = -(0.13 + runIntensity * 0.26);
        this.torsoGroup.rotation.set(
          THREE.MathUtils.lerp(forwardLean, -0.46, sq),
          s * (0.22 + joyFactor * 0.08) * (1 - sq),
          0,
        );
        this.headGroup.rotation.set(
          joyFactor * 0.06 * (1 - sq),
          0,
          s * 0.09 * joyFactor * (1 - sq),
        );
        this.bodyGroup.rotation.set(0, laneYaw, this.smoothBankZ);

        // Legs
        const legL = s * amp * 1.05;
        const legR = -s * amp * 1.05;
        this.leftHip.rotation.x = THREE.MathUtils.lerp(legL, 1.18, sq);
        this.rightHip.rotation.x = THREE.MathUtils.lerp(legR, 1.18, sq);

        const kneeRunL = -(0.14 + Math.max(0, c) * (0.45 + runIntensity * 1.02) + Math.max(0, -s) * 0.3);
        const kneeRunR = -(0.14 + Math.max(0, -c) * (0.45 + runIntensity * 1.02) + Math.max(0, s) * 0.3);
        this.leftKnee.rotation.x = THREE.MathUtils.lerp(kneeRunL, -1.78, sq);
        this.rightKnee.rotation.x = THREE.MathUtils.lerp(kneeRunR, -1.78, sq);

        // Arms: 1:1 Mirror Player's Live Arms when armPose.active is true, else procedural stride pump
        const armAlpha = Math.min(1, safeDt * 18);
        if (armPose?.active) {
          this.smoothLeftPitch += (armPose.leftPitch - this.smoothLeftPitch) * armAlpha;
          this.smoothLeftRoll += (armPose.leftRoll - this.smoothLeftRoll) * armAlpha;
          this.smoothLeftElbow += (armPose.leftElbow - this.smoothLeftElbow) * armAlpha;
          this.smoothRightPitch += (armPose.rightPitch - this.smoothRightPitch) * armAlpha;
          this.smoothRightRoll += (armPose.rightRoll - this.smoothRightRoll) * armAlpha;
          this.smoothRightElbow += (armPose.rightElbow - this.smoothRightElbow) * armAlpha;

          this.leftShoulder.rotation.set(this.smoothLeftPitch, 0, this.smoothLeftRoll);
          this.rightShoulder.rotation.set(this.smoothRightPitch, 0, this.smoothRightRoll);
          this.leftElbow.rotation.x = this.smoothLeftElbow;
          this.rightElbow.rotation.x = this.smoothRightElbow;
        } else {
          const armL = THREE.MathUtils.lerp(-s * amp * 1.18, 0.95, sq);
          const armR = THREE.MathUtils.lerp(s * amp * 1.18, 0.95, sq);
          const targetLRoll = -0.12 - joyFactor * 0.08;
          const targetRRoll = 0.12 + joyFactor * 0.08;
          const targetLElbow = THREE.MathUtils.lerp(0.95 + Math.max(0, armL) * 0.58, 0.65, sq);
          const targetRElbow = THREE.MathUtils.lerp(0.95 + Math.max(0, armR) * 0.58, 0.65, sq);

          this.smoothLeftPitch += (armL - this.smoothLeftPitch) * armAlpha;
          this.smoothLeftRoll += (targetLRoll - this.smoothLeftRoll) * armAlpha;
          this.smoothLeftElbow += (targetLElbow - this.smoothLeftElbow) * armAlpha;
          this.smoothRightPitch += (armR - this.smoothRightPitch) * armAlpha;
          this.smoothRightRoll += (targetRRoll - this.smoothRightRoll) * armAlpha;
          this.smoothRightElbow += (targetRElbow - this.smoothRightElbow) * armAlpha;

          this.leftShoulder.rotation.set(this.smoothLeftPitch, 0, this.smoothLeftRoll);
          this.rightShoulder.rotation.set(this.smoothRightPitch, 0, this.smoothRightRoll);
          this.leftElbow.rotation.x = this.smoothLeftElbow;
          this.rightElbow.rotation.x = this.smoothRightElbow;
        }
      }

      const hairWave = Math.sin(this.runPhase * 2) * (0.08 + runIntensity * 0.2);
      this.ponytailRoot.rotation.set(0.18 + hairWave, this.smoothBankZ * 0.6, 0);
      if (this.capeMesh.visible) {
        this.capeMesh.rotation.x = 0.28 + runIntensity * 0.52 + Math.sin(this.runPhase * 2) * 0.12;
      }
    }

    // Fiery Hair Flame Trail + Instanced Floating Embers (AdditiveBlending)
    const flameIntensity = feverActive ? 1.4 : Math.min(1.25, 0.22 + runIntensity * 0.98);
    this.flameUniforms.uTime.value += safeDt * (1 + runIntensity * 1.1);
    this.flameUniforms.uIntensity.value = flameIntensity;
    const flameScale = 0.75 + flameIntensity * 0.68;
    this.flameMesh.scale.set(0.95 + flameIntensity * 0.22, 0.95 + flameIntensity * 0.22, flameScale);

    this.updateHairEmbers(safeDt, flameIntensity, feverActive || joyFactor > 0.35);

    // Headband, Golden Speed Aura Ring & Zero-Lag Radial Glow Halo Sprite
    const auraStrength = feverActive ? 0.95 : runIntensity > 0.6 ? (runIntensity - 0.6) * 2.5 : 0;
    this.headbandMat.emissiveIntensity = 0.75 + auraStrength * 1.75;
    this.auraGroup.position.y = this.jumpHeight;

    const ringMat = this.auraRing.material as THREE.MeshBasicMaterial;
    ringMat.opacity += (auraStrength * 0.8 - ringMat.opacity) * Math.min(1, safeDt * 10);
    this.auraRing.visible = ringMat.opacity > 0.02;
    ringMat.color.setHex(feverActive ? 0xff6b00 : 0xffb703);
    this.auraRing.rotation.z += safeDt * (5.2 + joyFactor * 4);
    const pulse = 1 + Math.sin(performance.now() * 0.015) * (0.08 + joyFactor * 0.05);
    this.auraRing.scale.setScalar(pulse);

    const haloMat = this.auraHaloSprite.material as THREE.SpriteMaterial;
    const targetHaloOpacity = feverActive ? 0.68 : 0.16 + runIntensity * 0.36;
    haloMat.opacity += (targetHaloOpacity - haloMat.opacity) * Math.min(1, safeDt * 8);
    const haloScale = (feverActive ? 2.45 : 1.45 + runIntensity * 0.72) * (1 + Math.sin(performance.now() * 0.01) * 0.05);
    this.auraHaloSprite.scale.set(haloScale, haloScale, 1);
  }

  private updateHairEmbers(dt: number, flameIntensity: number, activeGlow: boolean): void {
    const headBaseY = 1.68 + this.jumpHeight - this.squatBlend * 0.36;
    const show = flameIntensity > 0.35 || activeGlow;
    this.emberInst.visible = show;
    if (!show) return;
    for (let i = 0; i < this.hairEmbers.length; i++) {
      const ember = this.hairEmbers[i];
      ember.age += dt;
      if (ember.age >= ember.life) {
        ember.age = 0;
        ember.life = 0.35 + Math.random() * 0.32;
        ember.pos.set(
          (Math.random() - 0.5) * 0.26,
          headBaseY + (Math.random() - 0.5) * 0.16,
          0.32 + Math.random() * 0.25,
        );
        ember.vel.set(
          (Math.random() - 0.5) * 0.65,
          0.55 + Math.random() * 1.15,
          1.2 + flameIntensity * 1.6,
        );
      }
      ember.pos.addScaledVector(ember.vel, dt);
      ember.rotY += dt * 8;
      const t = Math.max(0, 1 - ember.age / ember.life);
      if (show) {
        this.emberDummy.position.copy(ember.pos);
        this.emberDummy.rotation.set(0, ember.rotY, 0);
        this.emberDummy.scale.setScalar(t * (activeGlow ? 1.42 : 1.0));
      } else {
        this.emberDummy.scale.setScalar(0);
      }
      this.emberDummy.updateMatrix();
      this.emberInst.setMatrixAt(i, this.emberDummy.matrix);
    }
    this.emberInst.instanceMatrix.needsUpdate = true;
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
