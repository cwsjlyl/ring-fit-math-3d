import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PostureState } from '../controllers/PoseController';

/**
 * 3D Athlete Player Avatar with optional external GLTF/GLB support
 * and a rich procedural fallback runner featuring:
 * - Glowing golden headband with fluttering twin ribbons
 * - Articulated arm/leg stride cycle scaled by run speed
 * - Mid-air somersault flip on Jump
 * - Low athletic crouch/slide on Squat
 * - Golden aura rings during fast sprint & Fever mode
 */
export class PlayerAvatar {
  public readonly root = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly ribbonLeft: THREE.Mesh;
  private readonly ribbonRight: THREE.Mesh;
  private readonly headbandMat: THREE.MeshStandardMaterial;
  private readonly auraGroup = new THREE.Group();
  private readonly auraRings: THREE.Mesh[] = [];

  private externalModel: THREE.Object3D | null = null;
  private externalMixer: THREE.AnimationMixer | null = null;

  private runPhase = 0;
  private jumpHeight = 0;
  private jumpVelocity = 0;
  private jumpSpin = 0;
  private inAir = false;
  private stumbleTimer = 0;
  private victoryMode = false;
  private currentX = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(gltf?: GLTF) {
    this.root.add(this.bodyGroup);

    const skinMat = this.track(new THREE.MeshStandardMaterial({ color: 0xffd2a6, roughness: 0.55 }));
    const jerseyMat = this.track(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.08 }));
    const stripeMat = this.track(new THREE.MeshStandardMaterial({ color: 0xff6b35, roughness: 0.3, emissive: 0xff6b35, emissiveIntensity: 0.25 }));
    const shortsMat = this.track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }));
    const hairMat = this.track(new THREE.MeshStandardMaterial({ color: 0x2c1b18, roughness: 0.7 }));
    const shoeMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 }));
    const soleMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }));
    const eyeMat = this.track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }));
    this.headbandMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffd166,
        emissive: 0xffaa00,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
    );

    // Ribbon placeholder references even if external GLB is used
    const ribbonGeo = this.track(new THREE.BoxGeometry(0.11, 0.04, 0.58));
    this.ribbonLeft = new THREE.Mesh(ribbonGeo, this.headbandMat);
    this.ribbonRight = new THREE.Mesh(ribbonGeo, this.headbandMat);

    if (gltf) {
      this.externalModel = gltf.scene;
      this.externalModel.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.bodyGroup.add(this.externalModel);
      if (gltf.animations.length > 0) {
        this.externalMixer = new THREE.AnimationMixer(this.externalModel);
        this.externalMixer.clipAction(gltf.animations[0]).play();
      }
    } else {
      // Procedural high-craft athletic hero
      this.torsoGroup.position.set(0, 1.02, 0);
      this.bodyGroup.add(this.torsoGroup);

      // Torso / Athletic Jersey
      const torsoMesh = new THREE.Mesh(this.track(new THREE.CapsuleGeometry(0.28, 0.42, 8, 16)), jerseyMat);
      torsoMesh.castShadow = true;
      torsoMesh.receiveShadow = true;
      this.torsoGroup.add(torsoMesh);

      // Chest Energy Stripe & Glowing Emblem
      const stripeMesh = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.46, 0.12, 0.52)), stripeMat);
      stripeMesh.position.set(0, 0.08, 0);
      this.torsoGroup.add(stripeMesh);

      const coreBadge = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.11, 0.032, 8, 18)), this.headbandMat);
      coreBadge.position.set(0, 0.08, -0.27);
      this.torsoGroup.add(coreBadge);

      // Shorts / Pelvis
      const pelvis = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.26, 0.24, 0.22, 12)), shortsMat);
      pelvis.position.set(0, -0.3, 0);
      pelvis.castShadow = true;
      this.torsoGroup.add(pelvis);

      // Head + Spiky Hair + Glowing Headband + Fluttering Ribbons
      this.headGroup.position.set(0, 0.56, 0);
      this.torsoGroup.add(this.headGroup);

      const head = new THREE.Mesh(this.track(new THREE.SphereGeometry(0.27, 16, 16)), skinMat);
      head.castShadow = true;
      this.headGroup.add(head);

      const hairCap = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(0.285, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58)),
        hairMat,
      );
      hairCap.position.set(0, 0.03, 0.02);
      hairCap.castShadow = true;
      this.headGroup.add(hairCap);

      // Expressive athletic eyes (facing forward -Z)
      const eyeGeo = this.track(new THREE.SphereGeometry(0.036, 8, 8));
      const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
      leftEye.position.set(-0.09, 0.02, -0.245);
      const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
      rightEye.position.set(0.09, 0.02, -0.245);
      this.headGroup.add(leftEye, rightEye);

      // Glowing Athletic Headband
      const band = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.275, 0.042, 8, 22)), this.headbandMat);
      band.rotation.x = Math.PI * 0.5;
      band.position.set(0, 0.09, 0);
      this.headGroup.add(band);

      // Twin fluttering ribbons trailing (+Z)
      this.ribbonLeft.position.set(-0.08, 0.09, 0.45);
      this.ribbonLeft.rotation.y = -0.18;
      this.ribbonRight.position.set(0.08, 0.09, 0.45);
      this.ribbonRight.rotation.y = 0.18;
      this.headGroup.add(this.ribbonLeft, this.ribbonRight);

      // Arms
      const armGeo = this.track(new THREE.CapsuleGeometry(0.085, 0.36, 6, 10));
      const wristbandGeo = this.track(new THREE.CylinderGeometry(0.095, 0.095, 0.09, 10));

      this.leftArmPivot.position.set(-0.36, 0.24, 0);
      const leftArm = new THREE.Mesh(armGeo, skinMat);
      leftArm.position.set(0, -0.22, 0);
      leftArm.castShadow = true;
      const leftWrist = new THREE.Mesh(wristbandGeo, this.headbandMat);
      leftWrist.position.set(0, -0.36, 0);
      this.leftArmPivot.add(leftArm, leftWrist);
      this.torsoGroup.add(this.leftArmPivot);

      this.rightArmPivot.position.set(0.36, 0.24, 0);
      const rightArm = new THREE.Mesh(armGeo, skinMat);
      rightArm.position.set(0, -0.22, 0);
      rightArm.castShadow = true;
      const rightWrist = new THREE.Mesh(wristbandGeo, this.headbandMat);
      rightWrist.position.set(0, -0.36, 0);
      this.rightArmPivot.add(rightArm, rightWrist);
      this.torsoGroup.add(this.rightArmPivot);

      // Legs + Bright Sport Sneakers
      const legGeo = this.track(new THREE.CapsuleGeometry(0.1, 0.42, 6, 10));
      const shoeGeo = this.track(new THREE.BoxGeometry(0.21, 0.14, 0.36));
      const soleGeo = this.track(new THREE.BoxGeometry(0.22, 0.05, 0.38));

      this.leftLegPivot.position.set(-0.15, 0.65, 0);
      const leftLeg = new THREE.Mesh(legGeo, skinMat);
      leftLeg.position.set(0, -0.28, 0);
      leftLeg.castShadow = true;
      const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
      leftShoe.position.set(0, -0.56, -0.06);
      leftShoe.castShadow = true;
      const leftSole = new THREE.Mesh(soleGeo, soleMat);
      leftSole.position.set(0, -0.63, -0.06);
      this.leftLegPivot.add(leftLeg, leftShoe, leftSole);
      this.bodyGroup.add(this.leftLegPivot);

      this.rightLegPivot.position.set(0.15, 0.65, 0);
      const rightLeg = new THREE.Mesh(legGeo, skinMat);
      rightLeg.position.set(0, -0.28, 0);
      rightLeg.castShadow = true;
      const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
      rightShoe.position.set(0, -0.56, -0.06);
      rightShoe.castShadow = true;
      const rightSole = new THREE.Mesh(soleGeo, soleMat);
      rightSole.position.set(0, -0.63, -0.06);
      this.rightLegPivot.add(rightLeg, rightShoe, rightSole);
      this.bodyGroup.add(this.rightLegPivot);
    }

    // Golden Kinetic Aura Rings (visible during fast running & Fever mode)
    const auraMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffc300,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      }),
    );
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(this.track(new THREE.TorusGeometry(0.68 + i * 0.22, 0.035, 8, 28)), auraMat.clone());
      ring.rotation.x = Math.PI * 0.5 + (i === 1 ? 0.35 : -0.25);
      ring.position.y = 0.75 + i * 0.45;
      this.auraRings.push(ring);
      this.auraGroup.add(ring);
      this.disposables.push(ring.material as THREE.Material);
    }
    this.root.add(this.auraGroup);
  }

  public triggerJump(): void {
    if (!this.inAir) {
      this.inAir = true;
      this.jumpVelocity = 9.4;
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
    this.bodyGroup.rotation.set(0, 0, 0);
    this.bodyGroup.scale.set(1, 1, 1);
  }

  public getHeight(): number {
    return this.jumpHeight;
  }

  public isJumping(): boolean {
    return this.inAir || this.jumpHeight > 0.35;
  }

  public update(
    dt: number,
    targetX: number,
    posture: PostureState,
    runIntensity: number,
    feverActive: boolean,
  ): void {
    // Smooth lane lateral glide + sporty banking lean
    const prevX = this.currentX;
    this.currentX += (targetX - this.currentX) * Math.min(1, dt * 13);
    const lateralVel = (this.currentX - prevX) / Math.max(0.001, dt);
    this.root.position.x = this.currentX;

    // Jump arc physics & mid-air somersault flip
    if (this.inAir) {
      this.jumpHeight += this.jumpVelocity * dt;
      this.jumpVelocity -= 24.5 * dt;
      this.jumpSpin += dt * 10.6;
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

    if (this.externalMixer) {
      this.externalMixer.timeScale = 0.6 + runIntensity * 1.4;
      this.externalMixer.update(dt);
    }

    // Procedural joints animation
    const speedFreq = 5 + runIntensity * 11;
    this.runPhase += dt * speedFreq;

    if (this.victoryMode) {
      const hop = Math.abs(Math.sin(performance.now() * 0.008)) * 0.55;
      this.bodyGroup.position.y = hop;
      this.bodyGroup.rotation.set(0, Math.sin(performance.now() * 0.004) * 0.3, 0);
      this.leftArmPivot.rotation.x = -2.6;
      this.rightArmPivot.rotation.x = -2.6;
      this.leftLegPivot.rotation.x = 0.2;
      this.rightLegPivot.rotation.x = -0.2;
    } else if (this.stumbleTimer > 0) {
      const wob = Math.sin(this.stumbleTimer * 14) * 0.25;
      this.bodyGroup.rotation.set(-0.22, wob, wob * 0.6);
      this.leftArmPivot.rotation.x = -0.8 + wob;
      this.rightArmPivot.rotation.x = -0.8 - wob;
      this.torsoGroup.position.y = 0.96;
    } else if (this.inAir) {
      // Mid-air somersault flip!
      this.bodyGroup.rotation.set(-Math.min(Math.PI * 2, this.jumpSpin), 0, -lateralVel * 0.03);
      this.bodyGroup.scale.set(1, 1, 1);
      this.leftArmPivot.rotation.x = -1.3;
      this.rightArmPivot.rotation.x = -1.3;
      this.leftLegPivot.rotation.x = 0.85;
      this.rightLegPivot.rotation.x = 0.85;
    } else if (posture === 'squat') {
      // Deep athletic slide / squat crouch
      this.bodyGroup.rotation.set(0.32, 0, -lateralVel * 0.035);
      this.bodyGroup.scale.lerp(new THREE.Vector3(1.08, 0.58, 1.08), Math.min(1, dt * 16));
      this.torsoGroup.position.y = 0.85;
      this.leftArmPivot.rotation.x = -1.1;
      this.rightArmPivot.rotation.x = -1.1;
      const swing = Math.sin(this.runPhase) * 0.45 * runIntensity;
      this.leftLegPivot.rotation.x = 0.55 + swing;
      this.rightLegPivot.rotation.x = 0.55 - swing;
    } else {
      // Energetic athletic running cycle
      this.bodyGroup.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 14));
      const stride = Math.sin(this.runPhase) * (0.25 + runIntensity * 0.85);
      const bob = Math.abs(Math.cos(this.runPhase)) * 0.11 * runIntensity;
      this.torsoGroup.position.y = 1.02 + bob;
      this.bodyGroup.rotation.set(0.12 + runIntensity * 0.14, 0, -lateralVel * 0.045);

      this.leftArmPivot.rotation.x = stride * 1.15;
      this.rightArmPivot.rotation.x = -stride * 1.15;
      this.leftLegPivot.rotation.x = -stride;
      this.rightLegPivot.rotation.x = stride;
    }

    // Fluttering headband ribbons
    const flutter = Math.sin(performance.now() * 0.022) * (0.15 + runIntensity * 0.35);
    this.ribbonLeft.rotation.x = 0.15 + flutter;
    this.ribbonRight.rotation.x = 0.15 - flutter;

    // Golden Aura Rings & Headband Glow
    const auraStrength = feverActive ? 0.85 : runIntensity > 0.72 ? (runIntensity - 0.72) * 2.2 : 0;
    this.headbandMat.emissiveIntensity = 0.75 + auraStrength * 1.6;
    this.auraGroup.position.y = this.jumpHeight;

    this.auraRings.forEach((ring, idx) => {
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.opacity += (auraStrength * 0.75 - mat.opacity) * Math.min(1, dt * 10);
      mat.color.setHex(feverActive ? (idx === 0 ? 0xff7b00 : 0xffe600) : 0xffd166);
      ring.rotation.z += dt * (idx === 0 ? 5.5 : -4.2);
      const pulse = 1 + Math.sin(performance.now() * 0.014 + idx) * 0.08;
      ring.scale.setScalar(pulse);
    });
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
