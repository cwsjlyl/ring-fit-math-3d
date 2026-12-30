import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PostureState } from '../controllers/PoseController';

export type FlameThemeId = 'classic' | 'lightning' | 'rainbow' | 'galaxy';
export type GearId = 'none' | 'dino' | 'crown' | 'cape';
export type ShoeId = 'classic' | 'goldstar' | 'neon';

export interface AvatarCosmetics {
  flame: FlameThemeId;
  gear: GearId;
  shoe: ShoeId;
}

interface HairEmber {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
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

/**
 * High-Craft Stylized Athletic Runner Avatar:
 * - Mathematically verified forward-running (-Z) hierarchical skeletal kinematics:
 *   * Forward lean: torso.rotation.x < 0
 *   * Thigh forward swing: hip.rotation.x > 0 (right-hand rule around +X on hanging -Y limb!)
 *   * Natural backward knee tuck: knee.rotation.x < 0 peaking during forward recovery swing (cos > 0)
 *   * Natural forward elbow bend: elbow.rotation.x > 0 pumping opposite the legs
 * - Unlockable 3D Cosmetics (Flame colors, Dino Hood, Gold Crown, Rainbow Hero Cape, Neon/Star Shoes)
 * - Mixamo/Sketchfab GLTF auto-normalization + crisp articulated grounding shadow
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

  // Dynamic Hair, Flame Trail, Embers & Unlockable 3D Gear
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
  private readonly emberMat: THREE.MeshBasicMaterial;
  private readonly headbandMat: THREE.MeshStandardMaterial;
  private readonly shoeAccentMat: THREE.MeshStandardMaterial;
  private readonly auraGroup = new THREE.Group();
  private readonly auraRings: THREE.Mesh[] = [];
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

  private runPhase = 0;
  private jumpHeight = 0;
  private jumpVelocity = 0;
  private jumpSpin = 0;
  private inAir = false;
  private stumbleTimer = 0;
  private victoryMode = false;
  private currentX = 0;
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

    // Materials: Sleek Ring Fit Sportswear Palette
    const skinMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf9c89b, roughness: 0.52 }));
    const tankWhiteMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 }));
    const charcoalMat = this.track(new THREE.MeshStandardMaterial({ color: 0x242a34, roughness: 0.54 }));
    const neonOrangeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff6b1a,
        emissive: 0xea580c,
        emissiveIntensity: 0.45,
        roughness: 0.32,
      }),
    );
    this.shoeAccentMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff6b1a,
        emissive: 0xea580c,
        emissiveIntensity: 0.4,
        roughness: 0.3,
      }),
    );
    const hairBaseMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x3b1d14,
        emissive: 0x5c2008,
        emissiveIntensity: 0.25,
        roughness: 0.58,
      }),
    );
    const soleWhiteMat = this.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }));
    const shoeUpperMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2b3442, roughness: 0.4 }));
    const eyeMat = this.track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }));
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

    const flameGeo = this.track(new THREE.ConeGeometry(0.18, 0.95, 12, 8, true));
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
      this.buildProceduralAthlete({
        skinMat,
        tankWhiteMat,
        charcoalMat,
        neonOrangeMat,
        hairBaseMat,
        soleWhiteMat,
        shoeUpperMat,
        eyeMat,
      });
    }

    // Floating AdditiveBlending Hair Ember Particles
    const emberGeo = this.track(new THREE.OctahedronGeometry(0.048, 0));
    this.emberMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffb703,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(emberGeo, this.emberMat);
      mesh.visible = false;
      this.root.add(mesh);
      this.hairEmbers.push({
        mesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: i * 0.07,
        life: 0.45 + (i % 4) * 0.12,
      });
    }

    // Golden Kinetic Aura Rings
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
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(0.68 + i * 0.22, 0.036, 8, 28)),
        auraMat.clone(),
      );
      ring.rotation.x = Math.PI * 0.5 + (i === 1 ? 0.32 : -0.25);
      ring.position.y = 0.8 + i * 0.48;
      this.auraRings.push(ring);
      this.auraGroup.add(ring);
      this.disposables.push(ring.material as THREE.Material);
    }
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
      this.shoeAccentMat.emissiveIntensity = 0.4;
    }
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

  private buildProceduralAthlete(mats: {
    skinMat: THREE.MeshStandardMaterial;
    tankWhiteMat: THREE.MeshStandardMaterial;
    charcoalMat: THREE.MeshStandardMaterial;
    neonOrangeMat: THREE.MeshStandardMaterial;
    hairBaseMat: THREE.MeshStandardMaterial;
    soleWhiteMat: THREE.MeshStandardMaterial;
    shoeUpperMat: THREE.MeshStandardMaterial;
    eyeMat: THREE.MeshStandardMaterial;
  }): void {
    this.pelvisGroup.position.set(0, 0.94, 0);
    this.bodyGroup.add(this.pelvisGroup);

    const pelvisMesh = new THREE.Mesh(
      this.track(new THREE.CapsuleGeometry(0.185, 0.12, 8, 14)),
      mats.charcoalMat,
    );
    pelvisMesh.scale.set(1.12, 0.95, 0.85);
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.pelvisGroup.add(pelvisMesh);

    const waistBand = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.19, 0.025, 8, 20)),
      mats.neonOrangeMat,
    );
    waistBand.rotation.x = Math.PI * 0.5;
    waistBand.scale.set(1.08, 0.84, 1);
    waistBand.position.y = 0.12;
    this.pelvisGroup.add(waistBand);

    this.torsoGroup.position.set(0, 0.14, 0);
    this.pelvisGroup.add(this.torsoGroup);

    const waistProfile = [
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(0.155, 0.08),
      new THREE.Vector2(0.175, 0.14),
    ];
    const midriff = new THREE.Mesh(
      this.track(new THREE.LatheGeometry(waistProfile, 16)),
      mats.skinMat,
    );
    midriff.scale.set(1.08, 1, 0.78);
    midriff.castShadow = true;
    this.torsoGroup.add(midriff);

    const tankProfile = [
      new THREE.Vector2(0.178, 0.11),
      new THREE.Vector2(0.205, 0.24),
      new THREE.Vector2(0.238, 0.39),
      new THREE.Vector2(0.215, 0.49),
      new THREE.Vector2(0.125, 0.53),
    ];
    const tankMesh = new THREE.Mesh(
      this.track(new THREE.LatheGeometry(tankProfile, 18)),
      mats.tankWhiteMat,
    );
    tankMesh.scale.set(1.12, 1, 0.76);
    tankMesh.castShadow = true;
    tankMesh.receiveShadow = true;
    this.torsoGroup.add(tankMesh);

    const backTrim = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.12, 0.31, 0.04)),
      mats.neonOrangeMat,
    );
    backTrim.position.set(0, 0.32, 0.175);
    this.torsoGroup.add(backTrim);

    // Unlockable Hero Cape attached to upper back (+Z)
    this.capeMesh.position.set(0, 0.48, 0.19);
    this.capeMesh.rotation.x = 0.28;
    this.torsoGroup.add(this.capeMesh);

    const chestRing = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.068, 0.018, 8, 18)),
      mats.neonOrangeMat,
    );
    chestRing.position.set(0, 0.33, -0.18);
    this.torsoGroup.add(chestRing);

    const neck = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(0.068, 0.078, 0.12, 10)),
      mats.skinMat,
    );
    neck.position.set(0, 0.55, 0);
    neck.castShadow = true;
    this.torsoGroup.add(neck);

    this.headGroup.position.set(0, 0.73, 0);
    this.torsoGroup.add(this.headGroup);

    const head = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.205, 18, 16)), mats.skinMat);
    head.scale.set(0.95, 1.04, 0.96);
    head.castShadow = true;
    this.headGroup.add(head);

    const eyeGeo = this.track(new THREE.SphereGeometry(0.028, 8, 8));
    const le = new THREE.Mesh(eyeGeo, mats.eyeMat);
    le.position.set(-0.07, 0.01, -0.186);
    const re = new THREE.Mesh(eyeGeo, mats.eyeMat);
    re.position.set(0.07, 0.01, -0.186);
    this.headGroup.add(le, re);

    const hairCap = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.218, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.58)),
      mats.hairBaseMat,
    );
    hairCap.position.set(0, 0.035, 0.02);
    hairCap.castShadow = true;
    this.headGroup.add(hairCap);

    const headband = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.208, 0.032, 8, 22)),
      this.headbandMat,
    );
    headband.rotation.x = Math.PI * 0.5;
    headband.position.set(0, 0.068, 0);
    this.headGroup.add(headband);

    // Cosmetic 1: Cute Emerald Dino Hood (unlockable in shop)
    const dinoGreenMat = this.track(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 }));
    const dinoSpikeMat = this.track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
    const hoodDome = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.24, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      dinoGreenMat,
    );
    hoodDome.position.set(0, 0.05, 0.01);
    this.dinoHoodGroup.add(hoodDome);
    for (let s = 0; s < 3; s++) {
      const spike = new THREE.Mesh(this.track(new THREE.ConeGeometry(0.055, 0.14, 5)), dinoSpikeMat);
      spike.position.set(0, 0.28 - s * 0.05, -0.05 + s * 0.11);
      spike.rotation.x = 0.2 + s * 0.35;
      this.dinoHoodGroup.add(spike);
    }
    this.dinoHoodGroup.visible = false;
    this.headGroup.add(this.dinoHoodGroup);

    // Cosmetic 2: Champion Gold Crown (unlockable in shop)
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

    // Dynamic Articulated Ponytail -> Glowing Flame Hair!
    this.ponytailRoot.position.set(0, 0.09, 0.21);
    this.headGroup.add(this.ponytailRoot);

    const hairTie = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.062, 0.022, 8, 14)),
      this.headbandMat,
    );
    this.ponytailRoot.add(hairTie);

    const ponyCore = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.115, 0.56, 10)),
      this.headbandMat,
    );
    ponyCore.rotation.x = Math.PI * 0.52;
    ponyCore.position.set(0, 0.02, 0.26);
    ponyCore.castShadow = true;
    this.ponytailRoot.add(ponyCore);

    this.flameMesh.position.set(0, 0.03, 0.14);
    this.ponytailRoot.add(this.flameMesh);

    // Hierarchical Arms
    const upperArmGeo = this.track(new THREE.CapsuleGeometry(0.056, 0.21, 6, 10));
    const forearmGeo = this.track(new THREE.CapsuleGeometry(0.046, 0.2, 6, 10));
    const handGeo = this.track(new THREE.SphereGeometry(0.052, 10, 8));
    const wristGeo = this.track(new THREE.CylinderGeometry(0.052, 0.052, 0.06, 10));
    const shoulderCapGeo = this.track(new THREE.SphereGeometry(0.068, 10, 8));

    const buildArm = (side: -1 | 1, shoulderPivot: THREE.Group, elbowPivot: THREE.Group) => {
      shoulderPivot.position.set(side * 0.275, 0.45, 0);
      const cap = new THREE.Mesh(shoulderCapGeo, mats.skinMat);
      cap.castShadow = true;
      const upper = new THREE.Mesh(upperArmGeo, mats.skinMat);
      upper.position.y = -0.14;
      upper.castShadow = true;
      shoulderPivot.add(cap, upper);

      elbowPivot.position.set(0, -0.27, 0);
      const lower = new THREE.Mesh(forearmGeo, mats.skinMat);
      lower.position.y = -0.12;
      lower.castShadow = true;
      const wrist = new THREE.Mesh(wristGeo, this.headbandMat);
      wrist.position.y = -0.21;
      const hand = new THREE.Mesh(handGeo, mats.skinMat);
      hand.position.y = -0.26;
      hand.castShadow = true;
      elbowPivot.add(lower, wrist, hand);

      shoulderPivot.add(elbowPivot);
      this.torsoGroup.add(shoulderPivot);
    };
    buildArm(-1, this.leftShoulder, this.leftElbow);
    buildArm(1, this.rightShoulder, this.rightElbow);

    // Hierarchical Legs + Detailed Athletic Running Sneakers (pointing FORWARD -Z)
    const thighGeo = this.track(new THREE.CapsuleGeometry(0.086, 0.3, 8, 12));
    const stripeGeo = this.track(new THREE.CapsuleGeometry(0.022, 0.28, 4, 8));
    const leggingCalfGeo = this.track(new THREE.CapsuleGeometry(0.068, 0.14, 6, 10));
    const ankleSkinGeo = this.track(new THREE.CapsuleGeometry(0.052, 0.14, 6, 10));

    const buildLeg = (side: -1 | 1, hipPivot: THREE.Group, kneePivot: THREE.Group) => {
      hipPivot.position.set(side * 0.125, -0.05, 0);

      const thigh = new THREE.Mesh(thighGeo, mats.charcoalMat);
      thigh.position.y = -0.2;
      thigh.castShadow = true;
      const stripe = new THREE.Mesh(stripeGeo, mats.neonOrangeMat);
      stripe.position.set(side * 0.082, -0.2, 0);
      hipPivot.add(thigh, stripe);

      kneePivot.position.set(0, -0.41, 0);
      const upperCalf = new THREE.Mesh(leggingCalfGeo, mats.charcoalMat);
      upperCalf.position.y = -0.11;
      upperCalf.castShadow = true;
      const calfStripe = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(0.066, 0.014, 6, 14)),
        mats.neonOrangeMat,
      );
      calfStripe.rotation.x = Math.PI * 0.5;
      calfStripe.position.y = -0.2;
      const lowerShin = new THREE.Mesh(ankleSkinGeo, mats.skinMat);
      lowerShin.position.y = -0.28;
      lowerShin.castShadow = true;

      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.42, -0.045);

      const midsole = new THREE.Mesh(
        this.track(new THREE.CapsuleGeometry(0.068, 0.15, 6, 10)),
        mats.soleWhiteMat,
      );
      midsole.rotation.x = Math.PI * 0.5;
      midsole.scale.set(1.05, 1.0, 0.52);
      midsole.position.y = -0.04;
      midsole.castShadow = true;

      const upperShoe = new THREE.Mesh(
        this.track(new THREE.CapsuleGeometry(0.062, 0.13, 6, 10)),
        mats.shoeUpperMat,
      );
      upperShoe.rotation.x = Math.PI * 0.5;
      upperShoe.scale.set(1.0, 1.0, 0.72);
      upperShoe.position.set(0, 0.0, 0.01);
      upperShoe.castShadow = true;

      const heelAccent = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.062, 8, 8)),
        this.shoeAccentMat,
      );
      heelAccent.position.set(0, 0.01, 0.085);

      const toeCap = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.056, 8, 8)),
        this.shoeAccentMat,
      );
      toeCap.scale.set(1.05, 0.65, 1.1);
      toeCap.position.set(0, -0.01, -0.095);

      shoeGroup.add(midsole, upperShoe, heelAccent, toeCap);
      kneePivot.add(upperCalf, calfStripe, lowerShin, shoeGroup);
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
  ): void {
    const prevX = this.currentX;
    this.currentX += (targetX - this.currentX) * Math.min(1, dt * 13);
    const lateralVel = (this.currentX - prevX) / Math.max(0.001, dt);
    this.root.position.x = this.currentX;

    // Jump arc physics & athletic forward somersault
    if (this.inAir) {
      this.jumpHeight += this.jumpVelocity * dt;
      this.jumpVelocity -= 24.5 * dt;
      this.jumpSpin += dt * 10.4;
      if (this.jumpHeight <= 0) {
        this.jumpHeight = 0;
        this.jumpVelocity = 0;
        this.jumpSpin = 0;
        this.inAir = false;
      }
    }

    if (this.stumbleTimer > 0) {
      this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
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
      this.externalMixer.update(dt);
    }

    const strideFreq = 5.2 + runIntensity * 13.6;
    this.runPhase += dt * strideFreq;
    const squatTarget = !this.inAir && posture === 'squat' ? 1 : 0;
    this.squatBlend += (squatTarget - this.squatBlend) * Math.min(1, dt * 15);
    const joyFactor = Math.max(0, (runIntensity - 0.65) / 0.35);

    if (!this.externalModel) {
      if (this.victoryMode) {
        const hop = Math.abs(Math.sin(performance.now() * 0.008)) * 0.55;
        this.bodyGroup.position.y = hop;
        this.bodyGroup.rotation.set(0, Math.sin(performance.now() * 0.004) * 0.25, 0);
        this.pelvisGroup.position.y = 0.94;
        this.pelvisGroup.rotation.set(0, 0, 0);
        this.torsoGroup.rotation.set(-0.08, 0, 0);
        this.headGroup.rotation.set(0, 0, 0);
        // Raised victory arms overhead (+X rotates hanging limb forward & up!)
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
        // Forward somersault (-X tilts top forward toward -Z!) with tucked knees (-X bends shins back!)
        this.bodyGroup.rotation.set(-Math.min(Math.PI * 2, this.jumpSpin), 0, -lateralVel * 0.03);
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
        // True forward (-Z) running biomechanics with joyful high-speed spring & cadence:
        // * hip.x > 0 swings thigh FORWARD (-Z); hip.x < 0 pushes thigh BACKWARD (+Z)
        // * knee.x < 0 bends shin BACKWARD (+Z), tucking heel high on forward recovery (cos > 0)
        // * torso.x < 0 leans runner athletically FORWARD into the track (-Z)!
        const sq = this.squatBlend;
        const amp = (0.24 + runIntensity * 0.84) * (1 - sq * 0.55);
        const s = Math.sin(this.runPhase);
        const c = Math.cos(this.runPhase);

        // Extra lively joyful bounce when pumping arms & legs fast!
        const bounce = Math.abs(c) * (0.08 + joyFactor * 0.055) * runIntensity * (1 - sq);
        this.pelvisGroup.position.y = THREE.MathUtils.lerp(0.92 + bounce, 0.58, sq);
        this.pelvisGroup.rotation.set(0, -s * (0.14 + joyFactor * 0.06) * (1 - sq), 0);

        // Athletic FORWARD lean (-X rotation tilts +Y torso toward -Z!)
        const forwardLean = -(0.13 + runIntensity * 0.26);
        this.torsoGroup.rotation.set(
          THREE.MathUtils.lerp(forwardLean, -0.46, sq),
          s * (0.22 + joyFactor * 0.08) * (1 - sq),
          0,
        );
        // Subtle cheerful rhythmic head tilt when running fast & joyfully!
        this.headGroup.rotation.set(
          joyFactor * 0.06 * (1 - sq),
          0,
          s * 0.09 * joyFactor * (1 - sq),
        );
        this.bodyGroup.rotation.set(0, 0, -lateralVel * 0.042);

        // Left leg: hipL = +s*amp (forward when s > 0, swinging forward when c > 0)
        const legL = s * amp * 1.05;
        const legR = -s * amp * 1.05;
        this.leftHip.rotation.x = THREE.MathUtils.lerp(legL, 1.18, sq);
        this.rightHip.rotation.x = THREE.MathUtils.lerp(legR, 1.18, sq);

        // Backward knee flexion (negative rotation.x): bends deeply during forward swing
        const kneeRunL = -(0.14 + Math.max(0, c) * (0.45 + runIntensity * 1.02) + Math.max(0, -s) * 0.3);
        const kneeRunR = -(0.14 + Math.max(0, -c) * (0.45 + runIntensity * 1.02) + Math.max(0, s) * 0.3);
        this.leftKnee.rotation.x = THREE.MathUtils.lerp(kneeRunL, -1.78, sq);
        this.rightKnee.rotation.x = THREE.MathUtils.lerp(kneeRunR, -1.78, sq);

        // Opposite-phase arms pumping energetically forward (+X) with natural forward elbow bend (+X)
        const armL = -s * amp * 1.18;
        const armR = s * amp * 1.18;
        this.leftShoulder.rotation.set(THREE.MathUtils.lerp(armL, 0.95, sq), 0, -0.12 - joyFactor * 0.08);
        this.rightShoulder.rotation.set(THREE.MathUtils.lerp(armR, 0.95, sq), 0, 0.12 + joyFactor * 0.08);
        this.leftElbow.rotation.x = THREE.MathUtils.lerp(0.95 + Math.max(0, armL) * 0.58, 0.65, sq);
        this.rightElbow.rotation.x = THREE.MathUtils.lerp(0.95 + Math.max(0, armR) * 0.58, 0.65, sq);
      }

      // Dynamic ponytail & hero cape billowing behind (+Z)
      const hairWave = Math.sin(this.runPhase * 2) * (0.08 + runIntensity * 0.2);
      this.ponytailRoot.rotation.set(0.18 + hairWave, -lateralVel * 0.05, 0);
      if (this.capeMesh.visible) {
        this.capeMesh.rotation.x = 0.28 + runIntensity * 0.52 + Math.sin(this.runPhase * 2) * 0.12;
      }
    }

    // Fiery Hair Flame Trail + Floating Embers (AdditiveBlending)
    const flameIntensity = feverActive ? 1.4 : Math.min(1.25, 0.22 + runIntensity * 0.98);
    this.flameUniforms.uTime.value += dt * (1 + runIntensity * 1.1);
    this.flameUniforms.uIntensity.value = flameIntensity;
    const flameScale = 0.75 + flameIntensity * 0.68;
    this.flameMesh.scale.set(0.95 + flameIntensity * 0.22, 0.95 + flameIntensity * 0.22, flameScale);

    this.updateHairEmbers(dt, flameIntensity, feverActive || joyFactor > 0.35);

    // Headband & Golden Joyful Speed Aura Rings (glows warmly when pumping arms & legs fast!)
    const auraStrength = feverActive ? 0.95 : runIntensity > 0.62 ? (runIntensity - 0.62) * 2.5 : 0;
    this.headbandMat.emissiveIntensity = 0.75 + auraStrength * 1.75;
    this.auraGroup.position.y = this.jumpHeight;

    this.auraRings.forEach((ring, idx) => {
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.opacity += (auraStrength * 0.8 - mat.opacity) * Math.min(1, dt * 10);
      mat.color.setHex(feverActive ? (idx === 0 ? 0xff6b00 : 0xffe600) : 0xffb703);
      ring.rotation.z += dt * (idx === 0 ? 5.5 + joyFactor * 4 : -4.2 - joyFactor * 3);
      const pulse = 1 + Math.sin(performance.now() * 0.015 + idx) * (0.08 + joyFactor * 0.05);
      ring.scale.setScalar(pulse);
    });
  }

  private updateHairEmbers(dt: number, flameIntensity: number, feverActive: boolean): void {
    const headBaseY = 1.68 + this.jumpHeight - this.squatBlend * 0.36;
    for (const ember of this.hairEmbers) {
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
      const t = 1 - ember.age / ember.life;
      const show = flameIntensity > 0.35 || feverActive;
      ember.mesh.visible = show;
      if (show) {
        ember.mesh.position.copy(ember.pos);
        ember.mesh.scale.setScalar(t * (feverActive ? 1.45 : 1.0));
        ember.mesh.rotation.y += dt * 8;
      }
    }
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
